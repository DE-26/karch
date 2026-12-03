import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin, Subject, takeUntil } from 'rxjs';
import {
  LucideAngularModule,
  ArrowLeft,
  Download,
  Printer
} from 'lucide-angular';
import { CoreApiService, DocumentType } from '../../../../service/CoreApiService/core-api-service';
import { ToastService } from '../../../../service/ToastService/toast-service';
import { ParsedFilter, FilterState, FilterControl } from '../../../interfaces/report-filter.interface';
import { ReportingService } from '../../../../service/ReportingService/reporting-service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

interface SummaryCard {
  title: string;
  value: string;
  bg: string;
  border: string;
}

interface FilingRecord {
  docTitle: string;
  type: string;
  filer: string;
  age: string;
  fields: string;
  status: string;
}

interface ReportConfig {
  id: string;
  title: string;
  description: string;
  icon: string;
}

@Component({
  selector: 'app-base-report',
  imports: [ CommonModule,
    FormsModule,
    LucideAngularModule,
    TranslateModule],
  templateUrl: './base-report.html',
  styleUrl: './base-report.scss',
})
export class BaseReport implements OnInit, OnDestroy {
  readonly ArrowLeft = ArrowLeft;
  readonly Download = Download;
  readonly Printer = Printer;

  private destroy$ = new Subject<void>();

  // Report metadata
  reportConfig: ReportConfig | null = null;
  reportId: string = '';

  // Filters
  parsedFilters: ParsedFilter[] = [];
  filterValues: FilterState = {};
  isLoading = false;

  // Report data
  summaryCards: SummaryCard[] = [];
  records: FilingRecord[] = [];
  agingBuckets: Array<{ label: string; value: number; color: string }> = [];

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private coreApi: CoreApiService,
    private repoSer: ReportingService,
    private toast: ToastService,
    private translate: TranslateService
  ) {}

  /** Shortcut for translate.instant — used for toasts built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }

  ngOnInit(): void {
    this.route.params.pipe(takeUntil(this.destroy$)).subscribe(params => {
      this.reportId = params['reportId'];
      this.loadReportConfig();
      this.loadReportFilters();
      this.loadMockData();
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadReportConfig(): void {
    this.coreApi.getReports().pipe(takeUntil(this.destroy$)).subscribe({
      next: (reports: any[]) => {
        const report = reports.find(r => r.id === this.reportId);
        if (report) {
          this.reportConfig = {
            id: report.id,
            title: report.reportName,
            description: report.reportDesc,
            icon: report.reportIcon
          };
        }
      },
      error: (err) => {
        console.error('Failed to load report config', err);
        this.toast.error(this.t('REPORTS.BASE.MESSAGES.LOAD_CONFIG_FAILED'));
      }
    });
  }

  private loadReportFilters(): void {
    // Load the report definition and current document types together. This ensures
    // that every report opened by the user has the latest document-type options.
    forkJoin({
      reports: this.coreApi.getReports(),
      documentTypes: this.coreApi.getDocumentTypes(),
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: ({ reports, documentTypes }) => {
        const report = reports.find(r => r.id === this.reportId);
        if (!report?.reportFilter) {
          return;
        }

        try {
          const filters: FilterControl[] = JSON.parse(report.reportFilter);
          //REP3,REP4 only supports "scan on demand " doc type

          const restrictedDocTypesByReport: Record<string, string[]> = {
            REP3: ['Scan On Demand'],
            REP4: ['Scan On Demand'],
          };
          const allowedDocTypeNames = restrictedDocTypesByReport[this.reportId];
          
          const filteredDocumentTypes = documentTypes.filter((documentType: DocumentType) =>
            !!documentType.id &&
            !!documentType.name?.trim() &&
            String(documentType.id) !== 'All' &&
            (!allowedDocTypeNames ||
              allowedDocTypeNames.some(name => name.toLowerCase() === documentType.name.trim().toLowerCase()))
          );
          const documentTypeOptions = [
            ...(allowedDocTypeNames ? [] : [{ label: 'Any', labelKey: 'REPORTS.BASE.ANY', value: 'All' }]),
            ...filteredDocumentTypes.map((documentType: DocumentType) => ({
              label: documentType.name.trim(),
              value: String(documentType.id),
            })),
          ];

          this.parsedFilters = filters.map(filter => {
            const fieldType = filter.fieldType as string;
            if (fieldType === '*doctype' || fieldType === 'doctype') {
              return {
                fieldName: filter.fieldName,
                fieldLabel: filter.fieldLabel,
                fieldType: filter.fieldType,
                options: documentTypeOptions,
              };
            }

            return {
              fieldName: filter.fieldName,
              fieldLabel: filter.fieldLabel,
              fieldType: filter.fieldType,
              options: (filter.fieldValues || '')
                .split('|')
                .map(v => v.trim())
                .filter(v => v.length > 0)
                .map(value => ({ label: value, value })),
            };
          });

          // "Any" is the initial document-type selection and is deliberately
          // retained in filterValues so submitReport sends it in the payload.
          this.filterValues = {};
          this.parsedFilters.forEach(filter => {
            if (filter.options.length > 0) {
              this.filterValues[filter.fieldName] = filter.options[0].value;
            }
          });
        } catch (e) {
          console.error('Failed to parse filters', e);
        }
      },
      error: (err) => console.error('Failed to load report filters', err),
    });
  }

  private loadMockData(): void {
    // Mock data - in real app, fetch from API based on reportId
    this.summaryCards = [
      { title: 'In queue', value: '6', bg: '#ffffff', border: '#e5e7eb' },
      { title: 'Ready to file', value: '6', bg: '#ECFDF5', border: '#A7F3D0' },
      { title: 'Avg age (days)', value: '841', bg: '#FEFCE8', border: '#FACC15' },
      { title: 'Oldest (days)', value: '915', bg: '#FEF2F2', border: '#FCA5A5' }
    ];

    this.records = Array(5).fill(null).map(() => ({
      docTitle: 'Vendor Invoice - INV-1045',
      type: 'Finance',
      filer: 'John Smith',
      age: 'Ready',
      fields: '2 Days',
      status: 'Pending Filing'
    }));

    this.agingBuckets = [
      { label: '0–7d', value: 3, color: '#22C55E' },
      { label: '8–30d', value: 5, color: '#F59E0B' },
      { label: '31–90d', value: 2, color: '#F97316' },
      { label: '90d+', value: 6, color: '#E11D48' }
    ];
  }

  agingBarWidth(bucket: { value: number }): number {
    const max = Math.max(...this.agingBuckets.map(b => b.value), 1);
    return (bucket.value / max) * 100;
  }

runReport(): void {
  if (this.isLoading) {
    return; // prevent double-submit
  }

  this.isLoading = true;

  const filterSummary = this.parsedFilters
    .map(f => this.filterValues[f.fieldName])
    .filter(value => value !== null && value !== undefined && value !== '')
    .join(' · ');

  this.repoSer.submitReport(this.reportId, this.filterValues)
    .pipe(
      finalize(() => this.isLoading = false)
    )
    .subscribe({
      next: () => {
        this.toast.success(this.t('REPORTS.BASE.MESSAGES.QUEUED', { filters: filterSummary }));
      },
      error: (err) => {
        console.error('Failed to submit report', err);
        this.toast.error(this.t('REPORTS.BASE.MESSAGES.QUEUE_FAILED'));
      }
    });
}
  exportCSV(): void {
    const headers = ['Title', 'Type', 'Filer', 'Age (days)', 'Fields', 'Status'];
    const rows = this.records.map(record => [
      record.docTitle,
      record.type,
      record.filer,
      record.age,
      record.fields,
      record.status
    ]);

    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => this.escapeCsvCell(cell)).join(','))
      .join('\r\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.reportConfig?.title || 'report'}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  }

  private escapeCsvCell(value: string): string {
    const stringValue = value ?? '';
    if (/[",\n\r]/.test(stringValue)) {
      return `"${stringValue.replace(/"/g, '""')}"`;
    }
    return stringValue;
  }

  exportPDF(): void {
    window.print();
  }

  goBack(): void {
    const from = localStorage.getItem('routefrom');
    this.router.navigate(['/' + (from || 'my-reports')]);
  }
}
