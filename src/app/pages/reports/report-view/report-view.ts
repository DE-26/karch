import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  ReportingService,
  ReportQueueItem,
  ReportDataRow,
} from '../../../../service/ReportingService/reporting-service';
import { PanelItem, StatCard, exportTableToCsv, exportPdf, REPORT_TEMPLATES, computeStats, ReportPanel, computePanels } from './report-template-engine';
import { LucideAngularModule, Download ,Pin ,PinOff} from 'lucide-angular';
import { PinnedReportsService, PinnedReport, PinnedReportPanel} from '../../../../service/PinnedReportsService/pinned-reports-service';
import { ToastService } from '../../../../service/ToastService/toast-service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { LanguageService } from '../../../core/language.service';

type PanelPalette = 'sequential' | 'categorical';

interface PanelItemView extends PanelItem {
  percent: number;
  colorClass: string;
}

interface ReportPanelView {
  title: string;
  items: PanelItemView[];
}

const SEQUENTIAL_COLOR_COUNT = 4;
const CATEGORICAL_COLOR_COUNT = 4;
const REPORT_THEME_PROPERTIES = [
  '--color-primary',
  '--color-on-primary',
  '--color-text-primary',
  '--color-text-secondary',
  '--color-sidepanel-main-bg-new',
  '--color-card-bg',
  '--color-border',
  '--color-general-table-title',
  '--color-general-table-header-bg',
  '--color-general-table-header-text',
  '--color-general-table-cell-text',
  '--color-general-table-muted-text',
  '--color-general-table-row-border',
  '--color-general-table-row-hover',
];

@Component({
  selector: 'app-report-view',
  standalone: true,
  imports: [CommonModule,LucideAngularModule, TranslateModule],
  templateUrl: './report-view.html',
  styleUrl: './report-view.scss',
})
export class ReportView implements OnInit, OnDestroy {
  @ViewChild('reportFrame') private reportFrame?: ElementRef<HTMLIFrameElement>;

  readonly Download = Download;
  readonly Pin = Pin;
  readonly PinOff = PinOff;
  isPinned = false;
  isFrameLoaded = false;

  queueId!: number;
  reportMeta: ReportQueueItem | null = null;
  reportData: ReportDataRow[] = [];
  reportColumns: string[] = [];
  reportSubtitle = '';
  generatedAt: number | null = null;
  statCards: StatCard[] = [];
  panels: ReportPanelView[] = [];
  isLoadingData = true;
  reportEndpointUrl: SafeResourceUrl | null = null;
  private reportBlobUrl: string | null = null;
  private themeObserver?: MutationObserver;
  private langSub?: Subscription;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly reportingService: ReportingService,
    private readonly sanitizer: DomSanitizer,
    private readonly pinnedReports: PinnedReportsService,
    private readonly toast: ToastService,
    private readonly cdr: ChangeDetectorRef,
    private readonly translate: TranslateService,
    private readonly lang: LanguageService
  ) {}

  /** Shortcut for translate.instant — used for toasts and text built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }

  ngOnInit(): void {
    this.queueId = Number(this.route.snapshot.paramMap.get('id'));
    this.themeObserver = new MutationObserver(() => this.syncReportTheme());
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });
    // the Completed/Refreshed date is written inside the report frame, so update it when the language changes
    this.langSub = this.translate.onLangChange.subscribe(() => this.updateCompletedTimestamp());
    this.loadReportFrame();
    this.loadQueueMeta();
  }

  ngOnDestroy(): void {
    this.themeObserver?.disconnect();
    this.langSub?.unsubscribe();
    if (this.reportBlobUrl) {
      URL.revokeObjectURL(this.reportBlobUrl);
    }
  }

  get backLabel(): string {
    const from = localStorage.getItem('routefrom');
    return from === 'dashboard' ? 'REPORTS.VIEW.BACK_TO_DASHBOARD' : 'REPORTS.ALL_REPORTS';
  }

  goBack(): void {
    const from = localStorage.getItem('routefrom');
    this.router.navigate(['/' + (from || 'my-report-queue')]);
  }

onFrameLoad(): void {
  Promise.resolve().then(() => {
    this.isFrameLoaded = true;
    this.cdr.markForCheck();
  });

  const doc = this.reportFrame?.nativeElement.contentDocument;
  if (!doc) return;
 
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
  doc.head.appendChild(link);
 
  this.syncReportTheme(doc);

  const styleId = 'report-theme-style';
  let style = doc.getElementById(styleId) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = styleId;
    doc.head.appendChild(style);
  }
  style.textContent = `
    body {
      background-color: var(--color-sidepanel-main-bg-new, #f4f6fa) !important;
      color: var(--color-text-primary, #0f172a) !important;
    }
    h1, h2, h3, h4, h5, h6, .title, .brand, .report-title {
      color: var(--color-text-primary, #0f172a) !important;
    }
    .brand, .eyebrow, .accent, a {
      color: var(--color-primary, #2f5ce0) !important;
    }
    .subtitle, .subheading, .generated, .description {
      color: var(--color-text-secondary, #6b7280) !important;
    }
    .panel, .panel-card, .detail {
      background-color: var(--color-card-bg, #ffffff) !important;
      border-color: var(--color-border, #e5e7eb) !important;
    }
    table, th, td, .detail table, .detail th, .detail td {
      border-color: var(--color-general-table-row-border, var(--color-border, #e5e7eb)) !important;
    }
    table thead th, table th, .detail table thead th, .detail table th {
      background-color: var(--color-general-table-header-bg, #f0f1f5) !important;
      color: var(--color-general-table-header-text, #6b7280) !important;
    }
    table tbody td, .detail table tbody td {
      color: var(--color-general-table-cell-text, var(--color-text-primary, #0f172a)) !important;
    }
    table tbody td a, .detail table tbody td a {
      color: var(--color-general-table-cell-text, var(--color-text-primary, #0f172a)) !important;
    }
    table tbody td .muted, table tbody td small,
    .detail table tbody td .muted, .detail table tbody td small {
      color: var(--color-general-table-muted-text, var(--color-text-secondary, #6b7280)) !important;
    }
    table tbody td .muted a, table tbody td small a,
    .detail table tbody td .muted a, .detail table tbody td small a {
      color: var(--color-general-table-muted-text, var(--color-text-secondary, #6b7280)) !important;
    }
    table tbody tr:hover, table tbody tr:hover td,
    .detail table tbody tr:hover, .detail table tbody tr:hover td {
      background-color: var(--color-general-table-row-hover, #eef2ff) !important;
    }
    .table-title, caption, .detail h1, .detail h2, .detail h3,
    .detail h4, .detail h5, .detail h6 {
      color: var(--color-general-table-title, var(--color-text-primary, #0f172a)) !important;
    }
    button, input[type="button"], input[type="submit"] {
      background-color: var(--color-primary, #2f5ce0) !important;
      border-color: var(--color-primary, #2f5ce0) !important;
      color: var(--color-on-primary, #ffffff) !important;
    }
    body, table, button, input {
      font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif !important;
    }
  `;
  this.applyDetailTableTitleColor(doc);
  this.updateCompletedTimestamp(doc);
  }

  private applyDetailTableTitleColor(doc: Document): void {
    const detail = doc.querySelector('.detail');
    if (!detail || !doc.body) return;

    const matchingElements = Array.from(doc.body.querySelectorAll<HTMLElement>('*'))
      .filter(element => element.textContent?.trim().toLowerCase() === 'detail');
    const inDetail = matchingElements.filter(element => detail.contains(element));
    const beforeDetail = matchingElements.filter(
      element => element.compareDocumentPosition(detail) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    const titleCandidates = inDetail.length ? inDetail : beforeDetail;
    const title = titleCandidates[titleCandidates.length - 1];
    title?.style.setProperty(
      'color',
      'var(--color-general-table-title, var(--color-text-primary, #0f172a))',
      'important'
    );
  }

  private syncReportTheme(doc = this.reportFrame?.nativeElement.contentDocument): void {
    if (!doc) return;
    const appTheme = getComputedStyle(document.documentElement);
    for (const property of REPORT_THEME_PROPERTIES) {
      const value = appTheme.getPropertyValue(property).trim();
      if (value) {
        doc.documentElement.style.setProperty(property, value);
      } else {
        doc.documentElement.style.removeProperty(property);
      }
    }
  }

  private updateCompletedTimestamp(doc?: Document): void {
    const generated = (doc ?? this.reportFrame?.nativeElement.contentDocument)
      ?.querySelector<HTMLElement>('.generated');
    if (!generated) return;
    if (!this.reportMeta?.completed) {
      generated.style.visibility = 'visible';
      return;
    }

    const completedDate = new Date(this.reportMeta.completed);
    // English keeps the en-GB style ("14 Dec 2026, 13:05"). Chrome has no Sinhala date rules, so Sinhala uses Angular's.
    const formattedDate = this.lang.formatDateIntl(completedDate, {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }, 'dd MMM y, HH:mm', { en: 'en-GB' });
    // generated.textContent = `Refreshed ${formattedDate}`;
    generated.textContent = this.t(this.isPinned ? 'REPORTS.VIEW.REFRESHED_AT' : 'REPORTS.VIEW.COMPLETED_AT', { date: formattedDate });
    generated.style.visibility = 'visible';
  }
  printReport(): void {
    this.reportFrame?.nativeElement.contentWindow?.print();
  }

  pinToDashboardButton(): void {
  if (!this.reportMeta) return;
  const id = String(this.queueId);

  if (this.pinnedReports.isPinned(id)) {
    this.reportingService.unpinReport(this.queueId).subscribe({
      next: () => {
        this.pinnedReports.unpin(id);
        this.isPinned = false;
      },
      error: () => this.toast.error(this.t('REPORTS.VIEW.MESSAGES.UNPIN_FAILED')),
    });
    return;
  }

  const doc = this.reportFrame?.nativeElement.contentDocument;
  if (!doc) return;

  this.reportingService.pinReport(this.queueId).subscribe({
    next: () => {
      this.pinnedReports.pin(this.buildPinnedReport(doc));
      this.isPinned = true;
      this.toast.info(this.t('REPORTS.VIEW.MESSAGES.PINNED_INFO'));
    },
    error: () => this.toast.error(this.t('REPORTS.VIEW.MESSAGES.PIN_FAILED')),
  });
}

private buildPinnedReport(doc: Document): PinnedReport {
  const win = doc.defaultView!;
  const text = (el: Element | null | undefined) =>
    (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const css = (el: Element, prop: 'backgroundColor' | 'borderTopColor') =>
    win.getComputedStyle(el)[prop];

  // 4 summary cards
  const metrics = Array.from(doc.querySelectorAll('.cards .card')).map(card => ({
    title: text(card.querySelector('.card-label')),
    value: text(card.querySelector('.card-value')),
    subtext: text(card.querySelector('.card-subtext, .card-description')),
    bg: css(card, 'backgroundColor'),
    border: css(card, 'borderTopColor'),
  }));

  //the panels after summary cards :find every bar track outside the detail section,then group the bars by the panel they sit in
  const panels = new Map<Element, PinnedReportPanel>();
  doc.querySelectorAll('[class*="track"]').forEach(track => {
    if (track.closest('.detail')) return;
    const container = track.closest('[class*="panel"]');
    const row = track.previousElementSibling;   // the label + count row
    const fill = track.firstElementChild as HTMLElement | null;
    if (!container || !row || !fill) return;

    if (!panels.has(container)) {
      panels.set(container, {
        title: text(container.querySelector('[class*="title"]')),
        bars: [],
      });
    }
    const spans = row.querySelectorAll('span');
    panels.get(container)!.bars.push({
      label: text(spans[0]),
      value: text(spans[1]),
      widthPct: parseFloat(fill.style.width) || 0,
      color: css(fill, 'backgroundColor'),
    });
  });

  return {
    id: String(this.queueId), 
    queueId: this.queueId,
    reportName: text(doc.querySelector('.brand')),
    title: text(doc.querySelector('.title')),
    subtitle: text(doc.querySelector('.subtitle')),
    generatedAt: text(doc.querySelector('.generated')),
    route: `/report-view/${this.queueId}`,
    metrics,
    panels: Array.from(panels.values()),
    sourceCompletedAt: this.reportMeta?.completed
  };
}

  exportAsCsv(): void {
    const frameDoc = this.reportFrame?.nativeElement.contentDocument;
    const table = frameDoc?.querySelector<HTMLTableElement>('.detail table');

    if (!table) {
      console.warn('Report is still loading... try again in a moment.');
      return;
    }

    exportTableToCsv(table, this.fileBaseName());
  }

  async exportAsPdf(): Promise<void> {
    await exportPdf(
      this.reportData,
      this.reportColumns,
      this.reportMeta?.reportName ?? 'Report',
      this.fileBaseName()
    );
  }

  private fileBaseName(): string {
    return (this.reportMeta?.reportName ?? 'report').replace(/\s+/g, '_');
  }

  private loadQueueMeta(): void {
    this.reportingService.listReportQueue().subscribe({
      next: (items: ReportQueueItem[]) => {
        this.reportMeta = items.find(i => i.id === this.queueId) ?? null;
        this.isPinned = this.pinnedReports.isPinned(String(this.queueId));
        this.generatedAt = this.reportMeta?.completed ?? null;
        this.reportSubtitle = this.buildSubtitle(this.reportMeta?.reportFilter);
        this.updateCompletedTimestamp();
      },
      error: (err) => {
        console.error('Failed to load report metadata', err);
      },
    });
  }

  private loadReportFrame(): void {
    this.reportingService.getReportDataContent(this.queueId).subscribe({
      next: (content: string) => {
        const trimmedContent = content.trim();
        const isHtml = /^(<!doctype html|<html[\s>])/i.test(trimmedContent);
        const frameContent = isHtml
          ? trimmedContent.replace(
              /<head([^>]*)>/i,
              '<head$1><style>.generated{visibility:hidden}</style>'
            )
          : `<pre style="white-space:pre-wrap;font:13px monospace;padding:16px;margin:0">${this.escapeHtml(trimmedContent)}</pre>`;
        const blob = new Blob([frameContent], { type: 'text/html' });

        if (this.reportBlobUrl) {
          URL.revokeObjectURL(this.reportBlobUrl);
        }

        this.reportBlobUrl = URL.createObjectURL(blob);
        this.reportEndpointUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.reportBlobUrl);
      },
      error: (err) => {
        console.error('Failed to load report content', err);
      },
    });
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  private loadReportDataFromApi(): void {
    this.isLoadingData = true;
    this.reportingService.getReportData(this.queueId).subscribe({
      next: (data: ReportDataRow[]) => {
        this.reportData = data ?? [];
        this.reportColumns = this.reportData.length > 0 ? Object.keys(this.reportData[0]) : [];

        const template = REPORT_TEMPLATES[this.reportMeta?.reportId ?? ''];
        if (template && this.reportData.length > 0) {
          this.statCards = computeStats(this.reportData, template.stats);
          const rawPanels: ReportPanel[] = computePanels(this.reportData, template.panels);
          this.panels = rawPanels.map(panel => this.toPanelView(panel));
        } else {
          this.statCards = [];
          this.panels = [];
        }

        this.isLoadingData = false;
      },
      error: (err) => {
        console.error('Failed to load report data', err);
        this.isLoadingData = false;
      },
    });
  }

  private buildSubtitle(rawFilter?: string): string {
    if (!rawFilter) {
      return '';
    }
    try {
      const parsed: Record<string, string> = JSON.parse(rawFilter);
      return Object.values(parsed).join(' · ');
    } catch (err) {
      console.error('Failed to parse report filters', err);
      return '';
    }
  }

  private toPanelView(panel: ReportPanel): ReportPanelView {
    const maxValue = Math.max(...panel.items.map((item: PanelItem) => item.value), 1);

    const items = panel.items.map((item: PanelItem, index: number) => ({
      ...item,
      percent: Math.round((item.value / maxValue) * 100),
      colorClass: this.colorClassFor(panel.palette, index),
    }));

    return { title: panel.title, items };
  }

  private colorClassFor(palette: PanelPalette, index: number): string {
    const colorCount = palette === 'categorical' ? CATEGORICAL_COLOR_COUNT : SEQUENTIAL_COLOR_COUNT;
    const paletteClass = palette === 'categorical' ? 'categorical' : 'sequential';
    return `bar-${paletteClass}-${index % colorCount}`;
  }
}
