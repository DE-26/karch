import {
  Component, OnInit, AfterViewInit, OnDestroy, ViewChild, ElementRef,
  signal, inject, computed, HostListener, DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import {
  DragDropModule,
  CdkDragDrop,
  moveItemInArray
} from '@angular/cdk/drag-drop';
import { LucideAngularModule, GripVertical, MoreVertical, Database, Zap, HardDrive, Search, FileText, Users, Pin, ArrowRight, PinOff, RotateCcw, ChartColumn } from 'lucide-angular';
import { Chart, registerables } from 'chart.js';
import { Router } from '@angular/router';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import {
  PinnedReportsService,
  PinnedReport,
  PinnedReportPanel
} from '../../../service/PinnedReportsService/pinned-reports-service';
import { catchError, finalize, forkJoin, map, of, switchMap, take } from 'rxjs';
import { NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';
import { ReportingService } from '../../../service/ReportingService/reporting-service';
import { ToastService } from '../../../service/ToastService/toast-service';
import { LanguageService } from '../../core/language.service';
import { AppDatePipe } from '../../shared/app-date.pipe';

Chart.register(...registerables);
export interface DocTypeInfo {
  id: number;
  name: string;
  permissions: string;
}

export interface DashboardCard {
  id: string;
  type: 'stat' | 'chart-bar' | 'chart-concurrent' | 'chart-donut' | 'table' | 'pinned-report';
  title: string;
  titleKey?: string;
  subtitle?: string;
  subtitleKey?: string;
  icon?: any;
  report?: PinnedReport;
}

export interface ActivityRow {
  id: number;
  document: string;
  statusKey: string;
  created: number;
  mimeType: string;
}

interface StatEntry {
  value: string;
  deltaKey: string;
  deltaParams?: Record<string, unknown>;
}

interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface DocSizeEntry {
  docType: string;
  docSize: string;
}

interface RecentFileEntry {
  id: number;
  filename: string;
  created: number;
  pages?: number;
  mimeType: string;
}

interface DayCount {
  day: string;
  count: number;
}

interface MonthlyCount {
  month: string;
  count: number;
}

interface DashboardStatsResponse {
  availableStorageGB: number;
  documentCount: { document: number };
  documentSizeMB: DocSizeEntry[];
  documentTypes: { docType: string; docTypeCount: number }[];
  recentFiles: RecentFileEntry[];
  trans: { daysCount: DayCount[]; per: number };
  docsAdded: { daysCount: DayCount[]; per: number };
  usersAdded: { daysCount: DayCount[]; per: number };
  concurrentUsers: { daysCount: DayCount[] };
  injestionTrends: { daysCount: MonthlyCount[] };
}

const DEFAULT_LAYOUT: DashboardCard[] = [
  { id: 'accuracy', type: 'chart-concurrent', title: 'Concurrent Users', titleKey: 'DASHBOARD.CARDS.ACCURACY.TITLE' },
  { id: 'documents', type: 'stat', title: 'Total Documents', titleKey: 'DASHBOARD.CARDS.DOCUMENTS.TITLE' },
  { id: 'storage', type: 'stat', title: 'Storage Used', titleKey: 'DASHBOARD.CARDS.STORAGE.TITLE' },
  { id: 'actions', type: 'stat', title: 'Actions', titleKey: 'DASHBOARD.CARDS.ACTIONS.TITLE' },
  {
    id: 'ingestion', type: 'chart-bar',
    title: 'Document Ingestion Trends (Monthly)', titleKey: 'DASHBOARD.CARDS.INGESTION.TITLE',
    subtitle: 'Documents ingested per month across connected pools', subtitleKey: 'DASHBOARD.CARDS.INGESTION.SUBTITLE'
  },
  {
    id: 'classification', type: 'chart-donut',
    title: 'Document Classification Breakdown', titleKey: 'DASHBOARD.CARDS.CLASSIFICATION.TITLE',
    subtitle: 'AI labels across the active corpus', subtitleKey: 'DASHBOARD.CARDS.CLASSIFICATION.SUBTITLE'
  },
  { id: 'activity', type: 'table', title: 'Recent Activity', titleKey: 'DASHBOARD.CARDS.ACTIVITY.TITLE' },
];

// Palette cycled across however many documentTypes the API returns
const SLICE_COLORS = ['#2f5ce0', '#ff8c42', '#22c55e', '#8b5cf6', '#cbd5e1', '#ec4899', '#14b8a6', '#f59e0b'];

const STORAGE_KEY = 'everstore_dashboard_layout';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [TranslateModule, CommonModule, DragDropModule, LucideAngularModule, NgxExtendedPdfViewerModule, AppDatePipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit, AfterViewInit, OnDestroy {
  readonly GripVertical = GripVertical;
  readonly MoreVertical = MoreVertical;
  readonly FileText = FileText;
  readonly Pin = Pin;
  readonly PinOff = PinOff;
  readonly ArrowRight = ArrowRight;
  readonly RotateCcw = RotateCcw;
  readonly ChartColumn = ChartColumn;
  private router = inject(Router);
  private api = inject(CoreApiService);
  private pinnedReportsService = inject(PinnedReportsService);
  private reportingService = inject(ReportingService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);
  private lang = inject(LanguageService);
  private destroyRef = inject(DestroyRef);
  private refreshTimer?: ReturnType<typeof setInterval>;
  private isRefreshingPinnedReports = false;
  private isCheckingPinnedUpdates = false;

  readonly MAX_PREVIEW_SIZE_MB = 25;
  selectedFileId: number | null = null;
  currentMimeType = '';
  previewUrl: string | null = null;
  private previewBlobUrl: string | null = null;

  readonly pinnedReports = this.pinnedReportsService.pinnedReports;

  @ViewChild('barCanvas') barCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('concurrentCanvas') concurrentCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('donutCanvas') donutCanvas?: ElementRef<HTMLCanvasElement>;

  private barChart?: Chart;
  private concurrentChart?: Chart;
  private donutChart?: Chart;

  private readonly order = signal<string[]>(this.loadOrder());

  // pinned reports + the default cards, in the user's saved order
  readonly cards = computed<DashboardCard[]>(() => {
    const pinned = this.pinnedReports().map((r): DashboardCard => ({
      id: `pin:${r.id}`,
      type: 'pinned-report',
      title: r.title,
      report: r,
    }));

    const all = [...pinned, ...DEFAULT_LAYOUT];
    const byId = new Map(all.map(c => [c.id, c] as const));
    const saved = this.order();

    const restored = saved.map(id => byId.get(id)).filter((c): c is DashboardCard => !!c);
    const missing = all.filter(c => !saved.includes(c.id));
    const newPins = missing.filter(c => c.type === 'pinned-report');
    const others = missing.filter(c => c.type !== 'pinned-report');

    // a freshly pinned report appears first; unpinned ones simply drop out
    return [...newPins, ...restored, ...others];
  });

  activity = signal<ActivityRow[]>([]);
  private readonly completedDates = signal<Record<number, number>>({});
  donutSlices: DonutSlice[] = [];
  ingestionTrendLabels: string[] = [];
  ingestionTrendValues: number[] = [];
  concurrentUserLabels: string[] = [];
  concurrentUserValues: number[] = [];

  private readonly STAT_ICONS: Record<string, any> = {
    accuracy: Users,
    documents: FileText,
    storage: HardDrive,
    actions: Search
  };

  getStatIcon(id: string) {
    return this.STAT_ICONS[id] ?? FileText;
  }

  stats: Record<string, StatEntry> = {
    accuracy: { value: '--', deltaKey: '' },
    documents: { value: '--', deltaKey: '' },
    storage: { value: '--', deltaKey: '' },
    actions: { value: '--', deltaKey: '' }
  };

  constructor() {
    // charts are drawn on a canvas, so they must be re-rendered when the language changes
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.renderAllCharts());
  }

  ngOnInit(): void {
    this.loadDashboardData();
    this.checkPinnedReportUpdates();

    this.refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.checkPinnedReportUpdates();
      }
    }, 30 * 60 * 1000);
  }

  completedDate(queueId: number): number | null {
    return this.completedDates()[queueId] ?? null;
  }

  ngAfterViewInit(): void {
    // get() waits until the translation file is loaded, so instant() won't return raw keys
    this.translate.get('DASHBOARD.TITLE').pipe(take(1)).subscribe(() => this.renderAllCharts());
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }

    this.barChart?.destroy();
    this.concurrentChart?.destroy();
    this.donutChart?.destroy();
  }

  private renderAllCharts(): void {
    this.renderBarChart();
    this.renderConcurrentChart();
    this.renderDonutChart();
  }

  private loadDashboardData(): void {
    forkJoin({
      stats: this.api.getDashboardStats(),
      docTypes: this.api.getDocumentTypes()
    }).subscribe({
      next: ({ stats, docTypes }) => this.applyDashboardData(stats, docTypes),
      error: () => {
        // fall back to whatever hardcoded defaults are already set
      }
    });
  }

  //"unpin all" button popup
  confirmUnpinAllOpen = signal(false);

  openUnpinAll(): void {
    if (this.pinnedReports().length) this.confirmUnpinAllOpen.set(true);
  }

  cancelUnpinAll(): void {
    this.confirmUnpinAllOpen.set(false);
  }

  confirmUnpinAll(): void {
    this.unpinAll();
    this.confirmUnpinAllOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cancelUnpinAll();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      this.checkPinnedReportUpdates();
    }
  }

  private checkPinnedReportUpdates(): void {
    if (this.isCheckingPinnedUpdates) return;

    this.isCheckingPinnedUpdates = true;

    this.reportingService.listReportQueue().pipe(
      switchMap(items => {
        this.completedDates.set(Object.fromEntries(
          items
            .filter(item => item.completed)
            .map(item => [item.id, item.completed])
        ));

        const queueById = new Map(items.map(item => [item.id, item]));
        const changedReports = this.pinnedReports().flatMap(report => {
          const queueItem = queueById.get(report.queueId);

          if (!queueItem?.completed || report.sourceCompletedAt === queueItem.completed) {
            return [];
          }

          return [{ report, completedAt: queueItem.completed }];
        });

        if (!changedReports.length) {
          return of([]);
        }

        return forkJoin(changedReports.map(({ report, completedAt }) =>
          this.reportingService.getReportDataContent(report.queueId).pipe(
            map(content => this.parseRefreshedPinnedReport(report, content, completedAt)),
            catchError(error => {
              console.error(`Failed to refresh pinned report ${report.queueId}`, error);
              return of(null);
            })
          )
        ));
      }),
      finalize(() => {
        this.isCheckingPinnedUpdates = false;
      })
    ).subscribe({
      next: refreshedReports => {
        this.pinnedReportsService.updateRefreshedReports(
          refreshedReports.filter(
            (report): report is PinnedReport => report !== null
          )
        );
      },
      error: error => console.error('Failed to check pinned report updates', error),
    });
  }

  private parseRefreshedPinnedReport(
    report: PinnedReport,
    content: string,
    completedAt: number
  ): PinnedReport | null {
    const trimmedContent = content.trim();

    if (!/^(<!doctype html|<html[\s>])/i.test(trimmedContent)) {
      console.warn(`Pinned report ${report.queueId} did not return HTML; keeping the saved card.`);
      return null;
    }

    const doc = new DOMParser().parseFromString(trimmedContent, 'text/html');
    const text = (element: Element | null | undefined): string =>
      (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

    const title = text(doc.querySelector('.title'));
    if (!title) {
      console.warn(`Pinned report ${report.queueId} has no report title; keeping the saved card.`);
      return null;
    }

    const metrics = Array.from(doc.querySelectorAll('.cards .card')).map((card, index) => {
      const previous = report.metrics[index];
      const element = card as HTMLElement;

      return {
        title: text(card.querySelector('.card-label')),
        value: text(card.querySelector('.card-value')),
        subtext: text(card.querySelector('.card-subtext, .card-description')),
        bg: element.style.backgroundColor || previous?.bg || '',
        border: element.style.borderTopColor || previous?.border || '',
      };
    });

    const panels = new Map<Element, PinnedReportPanel>();

    doc.querySelectorAll('[class*="track"]').forEach(track => {
      if (track.closest('.detail')) return;

      const container = track.closest('[class*="panel"]');
      const row = track.previousElementSibling;
      const fill = track.firstElementChild as HTMLElement | null;

      if (!container || !row || !fill) return;

      if (!panels.has(container)) {
        panels.set(container, {
          title: text(container.querySelector('[class*="title"]')),
          bars: [],
        });
      }

      const panel = panels.get(container)!;
      const previousPanel = report.panels[panels.size - 1];
      const previousBar = previousPanel?.bars[panel.bars.length];
      const spans = row.querySelectorAll('span');

      panel.bars.push({
        label: text(spans[0]),
        value: text(spans[1]),
        widthPct: parseFloat(fill.style.width) || previousBar?.widthPct || 0,
        color: fill.style.backgroundColor || previousBar?.color || '',
      });
    });

    const refreshedMetrics = Array.from(metrics);
    const refreshedPanels = Array.from(panels.values());

    return {
      ...report,
      reportName: text(doc.querySelector('.brand')) || report.reportName,
      title,
      subtitle: text(doc.querySelector('.subtitle')) || report.subtitle,
      generatedAt: text(doc.querySelector('.generated')) || report.generatedAt,
      sourceCompletedAt: completedAt,
      metrics: refreshedMetrics.length ? refreshedMetrics : report.metrics,
      panels: refreshedPanels.length ? refreshedPanels : report.panels,
    };
  }

  private applyDashboardData(res: DashboardStatsResponse, docTypes: DocTypeInfo[]): void {
    const totalSizeMB = res.documentSizeMB.reduce(
      (sum, d) => sum + parseFloat(d.docSize || '0'), 0
    );
    const usedGB = totalSizeMB / 1024;
    const totalCapacityGB = res.availableStorageGB;
    const percentUsed = totalCapacityGB > 0
      ? Math.round((usedGB / totalCapacityGB) * 100)
      : 0;

    const actionsTotal = res.trans.daysCount.reduce((sum, d) => sum + d.count, 0);
    const concurrentUserCounts = res.concurrentUsers?.daysCount ?? [];

    this.stats = {
      ...this.stats,
      accuracy: { value: '', deltaKey: '' },
      documents: {
        value: res.documentCount.document.toLocaleString(),
        deltaKey: 'DASHBOARD.STATS.DOCUMENT_TYPES',
        deltaParams: { count: res.documentTypes.length }
      },
      storage: {
        value: this.formatSize(totalSizeMB),
        deltaKey: 'DASHBOARD.STATS.STORAGE_CAPACITY',
        deltaParams: { percent: percentUsed, capacity: totalCapacityGB }
      },
      actions: {
        value: actionsTotal.toLocaleString(),
        deltaKey: 'DASHBOARD.STATS.SEARCHES_MONTH'
      }
    };

    this.activity.set(this.mapRecentFiles(res.recentFiles));
    // the server sends English month/day names (e.g. "Jan26"), so swap them for the selected language
    this.ingestionTrendLabels = res.injestionTrends?.daysCount.map(item => this.lang.translateDateWords(item.month)) ?? [];
    this.ingestionTrendValues = res.injestionTrends?.daysCount.map(item => item.count) ?? [];
    this.concurrentUserLabels = concurrentUserCounts.map(item => this.lang.translateDateWords(item.day));
    this.concurrentUserValues = concurrentUserCounts.map(item => item.count);
    this.renderBarChart();
    this.renderConcurrentChart();
    this.donutSlices = this.mapDocumentTypes(res.documentTypes);
    this.renderDonutChart();

    // docTypes now available here if you need names/permissions
    // e.g. this.docTypes = docTypes;
  }

  private mapDocumentTypes(types: { docType: string; docTypeCount: number }[]): DonutSlice[] {
    const total = types.reduce((sum, t) => sum + t.docTypeCount, 0);
    return types.map((t, i) => ({
      label: this.formatDocType(t.docType),
      value: total > 0 ? Math.round((t.docTypeCount / total) * 100) : 0,
      color: SLICE_COLORS[i % SLICE_COLORS.length]
    }));
  }

  private formatDocType(docType: string): string {
    return docType.replace(/_/g, ' ');
  }

  private mapRecentFiles(files: RecentFileEntry[]): ActivityRow[] {
    return files.map(f => ({
      id: f.id,
      document: f.filename,
      statusKey: 'DASHBOARD.STATUS.AI_INDEXED',
      created: f.created,
      mimeType: f.mimeType
    }));
  }

  // public: called from the template so it re-evaluates with the current language
  formatRelativeDate(timestamp: number): string {
    const diffHrs = Math.floor((Date.now() - timestamp) / 3_600_000);
    if (diffHrs < 1) return this.translate.instant('DASHBOARD.RELATIVE.JUST_NOW');
    if (diffHrs < 24) return this.translate.instant('DASHBOARD.RELATIVE.HOURS_AGO', { count: diffHrs });
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays === 1) return this.translate.instant('DASHBOARD.RELATIVE.YESTERDAY');
    if (diffDays < 7) return this.translate.instant('DASHBOARD.RELATIVE.DAYS_AGO', { count: diffDays });
    // e.g. "Nov 3" / "නොවැ 3" (Chrome has no Sinhala date rules, so this falls back to Angular's)
    return this.lang.formatDateIntl(timestamp, { month: 'short', day: 'numeric' }, 'MMM d');
  }

  private formatSize(sizeMB: number): string {
    return sizeMB >= 1024 ? `${(sizeMB / 1024).toFixed(2)} GB` : `${sizeMB.toFixed(2)} MB`;
  }

  /** Resolves a CSS variable (including var() chains) to a concrete rgb() colour for canvas use. */
  private cssColor(name: string, fallback: string): string {
    const probe = document.createElement('span');
    probe.style.color = `var(${name}, ${fallback})`;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color || fallback;
  }

  private renderBarChart(): void {
    if (!this.barCanvas) return;
    const ctx = this.barCanvas.nativeElement.getContext('2d')!;
    this.barChart?.destroy();
    const primaryColor = this.cssColor('--color-primary', '#2f5ce0');
    const chartAxisColor = this.cssColor('--color-dashboard-chart-axis', '#6b7280');

    const gradient = ctx.createLinearGradient(0, 0, 0, 220);

    // Light version of your primary color
    gradient.addColorStop(0, primaryColor);
    gradient.addColorStop(1, primaryColor.replace(/^rgb\(/, 'rgba(').replace(/\)$/, ', 0.4)'));

    this.barChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: this.ingestionTrendLabels,
        datasets: [{
          data: this.ingestionTrendValues,
          backgroundColor: gradient,
          borderRadius: 6,
          maxBarThickness: 28
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: true } },
        scales: {
          x: { grid: { display: false }, ticks: { color: chartAxisColor, font: { size: 11 } } },
          y: { display: false, grid: { display: false } }
        }
      }
    });
  }

  private renderConcurrentChart(): void {
    if (!this.concurrentCanvas) return;
    const ctx = this.concurrentCanvas.nativeElement.getContext('2d')!;
    this.concurrentChart?.destroy();

    const primaryColor = this.cssColor('--color-primary', '#2f5ce0');
    const chartAxisColor = this.cssColor('--color-dashboard-chart-axis', '#6b7280');
    const chartGridColor = this.cssColor('--color-dashboard-chart-grid', '#e5e7eb');

    this.concurrentChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: this.concurrentUserLabels,
        datasets: [{
          data: this.concurrentUserValues,
          borderColor: primaryColor,
          backgroundColor: 'transparent',
          fill: false,
          tension: 0.25,
          pointRadius: 0,
          pointHoverRadius: 3,
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 0, right: 0, bottom: 0, left: 0 } },
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: true,
            callbacks: {
              label: (context) =>
                ' ' + this.translate.instant('DASHBOARD.CHART.USERS_TOOLTIP', { count: context.parsed.y ?? 0 })
            }
          }
        },
        scales: {
          x: {
            display: true,
            title: {
              display: true,
              text: this.translate.instant('DASHBOARD.CHART.DATE'),
              color: chartAxisColor,
              font: { size: 11, weight: 'bold' }
            },
            grid: { display: false },
            ticks: {
              color: chartAxisColor,
              maxTicksLimit: 6,
              font: { size: 11 }
            }
          },
          y: {
            display: true,
            beginAtZero: true,
            title: {
              display: true,
              text: this.translate.instant('DASHBOARD.CHART.USERS'),
              color: chartAxisColor,
              font: { size: 11, weight: 'bold' }
            },
            grid: { color: chartGridColor },
            ticks: { color: chartAxisColor, precision: 0, maxTicksLimit: 4, font: { size: 11 } }
          }
        }
      }
    });
  }

  private renderDonutChart(): void {
    if (!this.donutCanvas || this.donutSlices.length === 0) return;
    const ctx = this.donutCanvas.nativeElement.getContext('2d')!;

    this.donutChart?.destroy();
    this.donutChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: this.donutSlices.map(s => s.label),
        datasets: [{
          data: this.donutSlices.map(s => s.value),
          backgroundColor: this.donutSlices.map(s => s.color),
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '75%',
        plugins: { legend: { display: false }, tooltip: { enabled: true } }
      }
    });
  }

  drop(event: CdkDragDrop<DashboardCard[]>) {
    const current = [...this.cards()];
    moveItemInArray(current, event.previousIndex, event.currentIndex);
    this.order.set(current.map(c => c.id));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.order()));
  }

  // phone/tablet: per-card menu replaces drag-to-reorder
  readonly menuCardId = signal<string | null>(null);

  private readonly CARD_ICONS: Record<string, any> = {
    accuracy: Users,
    documents: FileText,
    storage: Database,
    actions: Zap
  };

  getCardIcon(id: string) {
    return this.CARD_ICONS[id] ?? FileText;
  }

  toggleCardMenu(id: string) {
    this.menuCardId.update(cur => (cur === id ? null : id));
  }

  closeCardMenu() {
    this.menuCardId.set(null);
  }

  moveCard(id: string, delta: number) {
    const current = [...this.cards()];
    const from = current.findIndex(c => c.id === id);
    const to = from + delta;
    this.closeCardMenu();
    if (from < 0 || to < 0 || to >= current.length) return;
    moveItemInArray(current, from, to);
    this.order.set(current.map(c => c.id));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.order()));
  }

  resetLayout() {
    this.order.set([]);
    localStorage.removeItem(STORAGE_KEY);
  }

  getStat(id: string): StatEntry {
    return this.stats[id] ?? { value: '--', deltaKey: '' };
  }

  private loadOrder(): string[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  goToRecords(): void {
    this.router.navigate(['/records']);
  }

  goToReports(): void {
    this.router.navigate(['/my-reports']);
  }

  unpinReport(id: string): void {
    const report = this.pinnedReports().find(item => item.id === id);
    if (!report) return;
    this.reportingService.unpinReport(report.queueId).subscribe({
      next: () => this.pinnedReportsService.unpin(id),
      error: () => this.toast.error(this.translate.instant('DASHBOARD.MESSAGES.UNPIN_FAILED')),
    });
  }

  unpinAll(): void {
    const reports = this.pinnedReports();
    if (!reports.length) return;
    forkJoin(reports.map(report => this.reportingService.unpinReport(report.queueId))).subscribe({
      next: () => reports.forEach(report => this.pinnedReportsService.unpin(report.id)),
      error: () => this.toast.error(this.translate.instant('DASHBOARD.MESSAGES.UNPIN_ALL_FAILED')),
    });
  }

  openReport(route: string): void {
    localStorage.setItem('routefrom', 'dashboard');
    this.router.navigate([route]);
  }

  openFromRecent(file: ActivityRow): void {
    localStorage.setItem('routefrom', 'dashboard');

    this.router.navigate(['/document-review'], {
      queryParams: { docId: file.id }
    });
  }

}