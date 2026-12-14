import { CoreApiService, DocumentType, MetaDataType } from '../../../service/CoreApiService/core-api-service';
import { Component, OnInit, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, SlidersHorizontal, ChevronDown, ChevronLeft, ChevronRight, Download } from 'lucide-angular';

import { formatToYMD, formatDocTypeLabel, formatToDDMMYYYY } from '../../shared/utils';
import { LanguageService } from '../../core/language.service';
import { SearchService } from '../../../service/SearchService/search-service';
import { Router } from '@angular/router';
import { BulkSelectionService, SelectedRecord } from '../../../service/BulkSelectionService/bulk-selection-service';
import { DynamicField } from '../../../models/document.model';
import { DynamicFieldsService } from '../../../service/DynamicFieldsService/dynamic-fields.service';
import { BrowseComponent } from '../../layout/browse/browse.component';
import { ToastService } from '../../../service/ToastService/toast-service';

export interface RecordRow {
  id: string;
  title: string;
  timeAgo: string;
  type: string;
  // internal value ('AI Indexed' | 'Manual Index'), NOT shown directly: the template translates it
  status: string ; 
  filedByInitials: string;
  filedByName: string;
  filedByColor: string;
  filingDate: string;
  confidence: number; 
  metadata: Record<string, any>; // full raw record — used for bulk action / review page
}

type SortKey = 'title' | 'type' | 'status' | 'filedByName' | 'filingDate' | 'confidence';
type SortDirection = 'asc' | 'desc';


@Component({
  selector: 'app-search',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule,BrowseComponent, TranslateModule],
  templateUrl: './search.html',
  styleUrl: './search.scss'
})


export class Search implements OnInit {
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly ChevronDown = ChevronDown;
  readonly ChevronLeft = ChevronLeft;
  readonly ChevronRight = ChevronRight;
  readonly Download = Download;

  private readonly api = inject(CoreApiService);
  private readonly searchService = inject(SearchService);
  private readonly router = inject(Router);
  private readonly bulkSelection = inject(BulkSelectionService);
  private readonly dynamicFieldsSvc = inject(DynamicFieldsService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly lang = inject(LanguageService);

  records = signal<RecordRow[]>([]);
  totalRecords = signal(0);
  loading = signal(false);
  loadingFields = signal(false);

  advancedOpen = signal(false);
  searchText = signal('');
  hasSearched = signal(false);

  docNameFilter = signal('');
  filedByFilter = signal('');
  dateFrom = signal('');
  dateTo = signal('');
  documentContents = signal('');
  selectedDocType = signal<string>('');

  documentTypes = signal<DocumentType[]>([]);
  activeFields = signal<DynamicField[]>([]);
  dynamicFieldValues: Record<string, string> = {};

  metaDataByType = signal<Record<string, MetaDataType[]>>({});
  loadingAllMetaData = signal(false);

  // ✅ per-field search text for searchable select dropdowns
  fieldSearchText: Record<string, string> = {};

  currentPage = signal(1);
  readonly pageSize = 10;
  readonly logoUrl = this.api.brandingLogo;

  /*==================================================
  BULK SELECTION — backed by BulkSelectionService, so the
  selected rows (and their full metadata) survive paging,
  filtering, and navigation to the review page.
  ==================================================*/

  readonly selectedCount = this.bulkSelection.selectedCount;

  allSelected = computed(() => {
    const ids = this.records().map(r => r.id);
    return ids.length > 0 && ids.every(id => this.bulkSelection.isSelected(id));
  });

  get totalPages(): number {
    return Math.ceil(this.totalRecords() / this.pageSize) || 1;
  }
  smartQuery = signal<string | null>(null);
  smartSort = signal<string>('Y_FILED_DATE desc');
  sortKey = signal<SortKey | null>(null);
  sortDirection = signal<SortDirection>('asc');

  ngOnInit(): void {

    this.api.getDocumentTypes().pipe(
      tap(types => this.documentTypes.set(types ?? [])),
      switchMap(types => this.preloadAllMetaDataTypes(types ?? []))
    ).subscribe({
      next: () => this.restoreStateIfAny(),
      error: () => {
        this.documentTypes.set([]);
        this.restoreStateIfAny();
      }
    });

  }
private restoreStateIfAny(): void {
  const saved = this.searchService.getState();
  if (!saved) return;

  this.searchText.set(saved.searchText);
  this.hasSearched.set(saved.hasSearched);
  this.advancedOpen.set(saved.advancedOpen);
  this.docNameFilter.set(saved.docNameFilter);
  this.filedByFilter.set(saved.filedByFilter);
  this.dateFrom.set(saved.dateFrom);
  this.dateTo.set(saved.dateTo);
  this.documentContents.set(saved.documentContents);
  this.selectedDocType.set(saved.selectedDocType);
  this.dynamicFieldValues = { ...saved.dynamicFieldValues };
  this.activeFields.set(saved.activeFields);
  this.smartQuery.set(saved.smartQuery);
  this.smartSort.set(saved.smartSort);
  this.currentPage.set(saved.currentPage);
  this.records.set(saved.records);
  this.totalRecords.set(saved.totalRecords);

  // ✅ once restored, clear cache so a fresh manual visit later shows blank hero
  this.searchService.clearState();
}
  private preloadAllMetaDataTypes(types: DocumentType[]) {
    if (!types.length) return of(null);
 
    this.loadingAllMetaData.set(true);
 
    const requests: Record<string, any> = {};
    types.forEach(dt => {
      requests[String(dt.id)] = this.api.getMetaDataTypes(String(dt.id));
    });
 
    return forkJoin(requests).pipe(
      tap({
        next: (results) => {
          const map: Record<string, MetaDataType[]> = {};
          Object.entries(results).forEach(([id, meta]) => {
            map[id] = (meta as MetaDataType[]) ?? [];
          });
          this.metaDataByType.set(map);
          this.loadingAllMetaData.set(false);
        },
        error: () => {
          this.metaDataByType.set({});
          this.loadingAllMetaData.set(false);
        }
      })
    );
  }


  // ✅ Format doc type name for display: "Scan_On_Demand" → "Scan On Demand"
  formatTypeLabel(name: string): string {
    return formatDocTypeLabel(name);
  }

onDocTypeChange(value: string): void {
    this.selectedDocType.set(value);
    this.dynamicFieldValues = {};
    this.fieldSearchText = {};
    this.activeFields.set([]);
 
    if (!value) return;
 
    const typeName = value;
    this.loadingFields.set(true);
 
    const meta = this.metaDataByType()[String(value)] ?? [];
 
    this.api.evaluateRule({ rule: 'IMMetadata', data: { Document_Type: typeName, User: '' } }).subscribe({
      next: (rule) => {
        const labelMap = new Map<string, string>(meta.map(m => [m.fieldName, m.fieldLabel]));

        let ruleFields: any[] = [];
        if (rule?.root) {
          try { ruleFields = JSON.parse(rule.root); } catch { ruleFields = []; }
        }

        const fields = this.dynamicFieldsSvc.mapRuleToFields(ruleFields, labelMap);

        this.activeFields.set(fields);
        this.loadingFields.set(false);
      },
      error: () => {
        this.activeFields.set([]);
        this.loadingFields.set(false);
      }
    });
}
 getDynamicFieldValue(fieldName: string): string {
  return this.dynamicFieldValues[fieldName] ?? '';
}

onDynamicPopupValueChange(field: DynamicField, value: string): void {
  this.dynamicFieldValues[field.fieldName] = value;

  if (!value) {
    const clears = this.dynamicFieldsSvc.computeDependentClears(this.activeFields(), field.fieldName);
    Object.entries(clears).forEach(([name, val]) => this.dynamicFieldValues[name] = val as string);
  }
}

onDynamicPopupSelected(field: DynamicField, item: Record<string, any>): void {
  const updates = this.dynamicFieldsSvc.computeDependentUpdates(this.activeFields(), field.fieldName, item);
  Object.entries(updates).forEach(([name, val]) => this.dynamicFieldValues[name] = val as string);
}

  // ✅ Filter options inside a select field as user types
  onFieldSearch(fieldName: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.fieldSearchText[fieldName] = value.toLowerCase();
  }

  toggleAdvanced(): void {
    this.advancedOpen.update(v => !v);
  }

  applyFilters(): void {
    this.hasSearched.set(true);
    this.smartQuery.set(null);
    this.loadRecords(1);
  }

  resetAdvanced(): void {
    this.docNameFilter.set('');
    this.filedByFilter.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.documentContents.set('');
    this.selectedDocType.set('');
    this.activeFields.set([]);
    this.dynamicFieldValues = {};
    this.fieldSearchText = {};
    this.smartQuery.set(null);
    this.searchText.set('');
    this.hasSearched.set(false);
    this.loadRecords(1);
  }

  clearAll(): void {
    this.resetAdvanced();
  }

    runSmartSearch(): void {
        const query = this.searchText().trim();

        if (!query) {
          return;
        }

        this.searchService.setTopbarText(query); 

        this.hasSearched.set(true);
        this.advancedOpen.set(false);
        this.loading.set(true);

         this.api.getSmartSearchQuery(query).subscribe({
        next: (res) => {

          try {
            const generatedQuery = res?.generatedQuery;
            const smartQuery = generatedQuery?.q?.trim();

            if (!smartQuery) {
              this.loading.set(false);
              return;
            }

            this.smartQuery.set(smartQuery);
            this.smartNlQuery.set(query);   
            this.smartSort.set(generatedQuery.sort?.trim() || 'Y_FILED_DATE desc');

            this.loadRecords(1);

          } catch (error) {

            console.error('SMART SEARCH PARSE ERROR:', error);
            this.loading.set(false);

          }

        },

        error: (error) => {

          console.error('SMART SEARCH ERROR:', error);
          this.loading.set(false);

        }

      });
  }

  private buildMetaFilterString(): string {
    const parts = Object.entries(this.dynamicFieldValues)
      .filter(([, val]) => val?.trim())
      .map(([key, val]) => {
        const formatted = val.includes(' ') ? `"${val}"` : val;
        return `${key}:${formatted}`;
      });
    return parts.join(' AND ');
  }


  // ✅ tracks which field's dropdown is currently open
  openFieldDropdown: string | null = null;

  onFieldInput(fieldName: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.dynamicFieldValues[fieldName] = value;
    this.fieldSearchText[fieldName] = value.toLowerCase();
    this.openFieldDropdown = fieldName;
  }

  onFieldFocus(fieldName: string): void {
    this.openFieldDropdown = fieldName;
  }

  selectFieldOption(fieldName: string, option: string): void {
    this.dynamicFieldValues[fieldName] = option;
    this.fieldSearchText[fieldName] = '';
    this.openFieldDropdown = null;
  }

  closeFieldDropdown(): void {
    // slight delay so click on option registers before blur closes it
    setTimeout(() => this.openFieldDropdown = null, 150);
  }

  getFilteredOptions(field: DynamicField): string[] {
    const q = this.fieldSearchText[field.fieldName] ?? '';
    if (!q) return field.options ?? [];
    return (field.options ?? []).filter(o => o.toLowerCase().includes(q));
  }


  smartNlQuery = signal<string | null>(null);
  loadRecords(page: number): void {
    this.currentPage.set(page);
    this.loading.set(true);
    

    // ── SMART SEARCH PATH (AI-generated query, supports pagination) ──
    const smartQ = this.smartQuery();
    console.log("-----------------smartQ-------------------",smartQ);
    if (smartQ) {
      const start = (page - 1) * this.pageSize;
      console.log("smartQ");
      this.api.searchByAiQuery(smartQ, start, this.pageSize, this.smartSort(),this.smartNlQuery()?? undefined).subscribe({
        next: (res) => this.applySearchResult(res),
        error: () => this.loading.set(false)
      });
      return;
    }

    // ── EXISTING FILTER PATHS (unchanged) ──
    const docTypeId = this.selectedDocType();
    const metaFilter = this.buildMetaFilterString();

    if (docTypeId) {
      let filterString = metaFilter;
      if (this.filedByFilter().trim()) {
        const fb = `Y_FILED_BY:*${this.filedByFilter().trim()}*`;
        filterString = filterString ? `${filterString} AND ${fb}` : fb;
      }

      this.api.getArchiveSearch(
        docTypeId,
        filterString,
        this.documentContents(),
        page,
        this.pageSize,
        formatToYMD(this.dateFrom()),
        formatToYMD(this.dateTo()),
        this.docNameFilter()
      ).subscribe({
        next: (res) => this.applySearchResult(res),
        error: () => this.loading.set(false)
      });
    } else {
      this.api.getFullSearch(
        this.documentContents(),
        page,
        this.pageSize,
        this.dateFrom(),
        this.dateTo(),
        this.docNameFilter(),
        this.filedByFilter(),
        metaFilter,
        []
      ).subscribe({
        next: (res) => this.applySearchResult(res),
        error: () => this.loading.set(false)
      });
    }
  }

  private applySearchResult(res: any): void {
    // Handle both standard search response (getArchiveSearch/getFullSearch) and AI search response (searchByAiQuery)
    let docs: any[] = [];
    let totalCount = 0;

    if (res?.response?.docs !== undefined) {
      // Standard Solr response format: { response: { docs: [], numFound: N } }
      docs = res.response.docs ?? [];
      totalCount = res.response.numFound ?? res.response.total ?? 0;
    } else if (Array.isArray(res?.docs)) {
      // Flat structure: { docs: [], total: N } or { docs: [], numFound: N }
      docs = res.docs;
      totalCount = res.total ?? res.numFound ?? res.count ?? docs.length;
    } else if (Array.isArray(res)) {
      // Direct array response
      docs = res;
      totalCount = docs.length;
    }

    this.totalRecords.set(totalCount);

    const rows = docs.map((doc: any, i: number) => ({
      id: doc.id ?? doc.Y_DOCUMENT_ID ?? String(i),
      title: doc.Y_FILENAME ?? this.translate.instant('CLASSIFICATION.UNTITLED'),
      timeAgo: doc.Y_FILED_DATE ? this.lang.timeAgo(doc.Y_FILED_DATE) : '',
      type: formatDocTypeLabel(doc.Y_METADATA_FORM ?? ''),
      // internal value; the template shows the translated label
      status: doc.Y_AIINDEX === true ? 'AI Indexed' : 'Manual Index',
      filedByInitials: this.initialsFrom(doc.Y_FILED_BY),
      filedByName: doc.Y_FILED_BY ?? this.translate.instant('MY_BOOKMARK.HISTORY.UNKNOWN_USER'),
      filedByColor: this.colorFor(doc.Y_FILED_BY),
      filingDate: doc.Y_FILED_DATE ? formatToDDMMYYYY(doc.Y_FILED_DATE) : '',
      confidence: this.calculateConfidence(doc),
      metadata: doc
    }));

    this.records.set(this.sortRows(rows));

    this.loading.set(false);

    // ✅ Clear signal only AFTER results are displayed
    this.searchService.clearSmartSearch();
  }

  downloadRecord(row: RecordRow): void {
    const documentId = Number(row.id);

    if (!row.id || Number.isNaN(documentId)) {
      this.toast.show(this.translate.instant('RECORDS.MESSAGES.CANNOT_DOWNLOAD'), 'error');
      return;
    }

    this.api.getDocumentStream(documentId, 'downloadDoc').subscribe({
      next: (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = row.title || `record-${documentId}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        this.toast.success(this.translate.instant('RECORDS.MESSAGES.DOWNLOAD_STARTED'));
      },
      error: () => {
        this.toast.error(this.translate.instant('RECORDS.MESSAGES.DOWNLOAD_FAILED'));
      }
    });
  }

  toggleSort(key: SortKey): void {
    if (this.sortKey() === key) {
      this.sortDirection.update(direction => direction === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(key);
      this.sortDirection.set('asc');
    }

    this.records.update(rows => this.sortRows(rows));
  }

  sortIndicator(key: SortKey): string {
    return this.sortKey() === key
      ? (this.sortDirection() === 'asc' ? '↑' : '↓')
      : '↕';
  }

  private sortRows(rows: RecordRow[]): RecordRow[] {
    const key = this.sortKey();
    if (!key) {
      return rows;
    }

    const direction = this.sortDirection() === 'asc' ? 1 : -1;
    return [...rows].sort((left, right) => {
      const leftValue = key === 'confidence' ? left.confidence : left[key];
      const rightValue = key === 'confidence' ? right.confidence : right[key];
      const comparison = typeof leftValue === 'number' && typeof rightValue === 'number'
        ? leftValue - rightValue
        : String(leftValue ?? '').localeCompare(String(rightValue ?? ''), undefined, {
            numeric: true,
            sensitivity: 'base'
          });

      return comparison * direction;
    });
  }

  private initialsFrom(name: string | undefined): string {
    if (!name) return '--';
    return name.trim().split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase();
  }

  private colorFor(seed: string | undefined): string {
    const palette = ['#2f5ce0', '#b45309', '#0f766e', '#7c3aed', '#dc2626'];
    if (!seed) return palette[0];
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = seed.charCodeAt(i) + ((hash << 5) - hash);
    return palette[Math.abs(hash) % palette.length];
  }

  confidenceColor(value: number): string {
    if (value >= 85) return '#16a34a';
    if (value >= 60) return '#d97706';
    return '#dc2626';
  }

  /*==================================================
  CHECKBOX HANDLERS
  Every toggle writes/removes the full row (id, filename,
  doc type, metadata) into BulkSelectionService — that's
  what the Document Review page will read from later.
  ==================================================*/

  private toSelectedRecord(row: RecordRow): SelectedRecord {
    return {
      id: row.id,
      fileName: row.title,
      docType: row.type,
      metadata: row.metadata
    };
  }

  toggleSelectAll(): void {
    if (this.allSelected()) {
      this.bulkSelection.deselectMany(this.records().map(r => r.id));
    } else {
      this.bulkSelection.selectMany(this.records().map(r => this.toSelectedRecord(r)));
    }
  }

  toggleSelectRow(row: RecordRow): void {
    this.bulkSelection.toggle(this.toSelectedRecord(row));
  }

  isSelected(id: string): boolean {
    return this.bulkSelection.isSelected(id);
  }

  prevPage(): void {
    if (this.currentPage() > 1) this.loadRecords(this.currentPage() - 1);
  }

  nextPage(): void {
    if (this.currentPage() < this.totalPages) this.loadRecords(this.currentPage() + 1);
  }

  goToDocumentReview(docId: string): void {
    if (!docId) {
      return;
    }

    this.searchService.saveState({
      searchText: this.searchText(),
      hasSearched: this.hasSearched(),
      advancedOpen: this.advancedOpen(),
      docNameFilter: this.docNameFilter(),
      filedByFilter: this.filedByFilter(),
      dateFrom: this.dateFrom(),
      dateTo: this.dateTo(),
      documentContents: this.documentContents(),
      selectedDocType: this.selectedDocType(),
      dynamicFieldValues: { ...this.dynamicFieldValues },
      activeFields: this.activeFields(),
      smartQuery: this.smartQuery(),
      smartSort: this.smartSort(),
      currentPage: this.currentPage(),
      records: this.records(),
      totalRecords: this.totalRecords()
    });

    this.router.navigate(['/document-review'], {
      queryParams: { docId: docId }
    });

    localStorage.setItem('routefrom','search');
  }

  private calculateConfidence(doc: any): number {
    const docTypeId = this.getDocTypeIdByName(doc.Y_METADATA_FORM ?? '');
 
    if (!docTypeId) {
      console.warn('[confidence] No matching document type found for name:', doc.Y_METADATA_FORM);
      return 0;
    }
 
    const fields = this.metaDataByType()[docTypeId] ?? [];
 
    const totalFields = fields.length;
    if (totalFields === 0) {
      console.warn('[confidence] metaDataByType has 0 fields for docTypeId:', docTypeId, '| full map:', this.metaDataByType());
      return 0;
    }
 
    const filledFields = fields.filter(f => {
      const value = doc[f.fieldName];
      return value !== undefined && value !== null && String(value).trim() !== '';
    });
 
 
    return Math.round((filledFields.length / totalFields) * 100);
  }
  private getDocTypeIdByName(typeName: string): string | null {
    const types = this.documentTypes();
    const normalized = typeName.trim().toLowerCase();
 
    // Try matching against `name` first, then fall back to `id` itself
    let match = types.find(dt => (dt.name ?? '').trim().toLowerCase() === normalized);
 
    if (!match) {
      match = types.find(dt => String(dt.id).trim().toLowerCase() === normalized);
    }
 
    if (!match) {
      console.warn('[confidence] STILL no match. typeName:', JSON.stringify(typeName));
      console.warn('[confidence] available types:', types.map(dt => ({ id: dt.id, name: dt.name })));
      return null;
    }
 
    return String(match.id);
  }

  goBack(): void {
    this.router.navigate(['/search']);
    this.hasSearched.set(false);
  }
}