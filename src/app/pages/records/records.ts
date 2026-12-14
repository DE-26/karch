import { CoreApiService, DocumentType, MetaDataType } from '../../../service/CoreApiService/core-api-service';
import { Component, OnInit, signal, computed, inject, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  LucideAngularModule,
  SlidersHorizontal,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Route,
  Folder,
  FileText,
  Clock,
  User,
  KeyRound,
  Tag,
  Save,
  Trash2  
} from 'lucide-angular';

import { formatToYMD, formatDocTypeLabel, formatToDDMMYYYY } from '../../shared/utils';
import { LanguageService } from '../../core/language.service';
import { SearchService } from '../../../service/SearchService/search-service';
import { Router } from '@angular/router';
import { BulkSelectionService, SelectedRecord } from '../../../service/BulkSelectionService/bulk-selection-service';
import { ToastService } from '../../../service/ToastService/toast-service';
import { WorkflowDiagramComponent } from '../../shared/workflow-diagram/workflow-diagram.component';
import { BookmarkButton } from '../../shared/bookmark-button/bookmark-button';

export interface RecordRow {
  id: string;
  title: string;
  timeAgo: string;
  type: string;
  status: string;
  filedByInitials: string;
  filedByName: string;
  filedByColor: string;
  filingDate: string;
  confidence: number;
  metadata: Record<string, any>;

  // Workflow information
  hasWorkflow: boolean;
  workflowCount: number;
  workflowId: string | null;
  workflowStatus: string | null;
}

interface DynamicField {
  fieldName: string;
  label: string;
  fieldType: 'text' | 'select' | 'date' | 'number';
  options: string[];
}
interface WorkflowTask {
  id: string;
  nodeName: string;
  sequenceNo: number;
  assignedTo: string | null;
  status: string;
  decision: string | null;
  comments: string | null;
  createdAt: string;
  completedAt: string | null;
}

interface WorkflowInstance {
  workflowId: string;
  workflowName: string;
  workflowDesc?: string;
  businessKey: string;
  status: string;
  currentNode: string | null;
  version: number;
  definitionVersion?: number;
  createdAt: string;
  updatedAt: string;
  tasks?: WorkflowTask[];
}

interface WorkflowNode {
  id: string;
  type: string;
  position: {
    x: number;
    y: number;
  };
  data: {
    label?: string;
    status?: string;
    assignment?: {
      type: string;
      value: string;
    };
  };
}

interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  data?: {
    decision?: string;
  };
}

interface WorkflowDefinition {
  id?: string;
  workflowName: string;
  description?: string;
  version: number;
  active?: boolean;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  createdAt?: string;
}
//*
export interface SavedSearch {
  id: string;
  name: string;
  createdAt: string;
  filters: {
    docNameFilter: string;
    filedByFilter: string;
    dateFrom: string;
    dateTo: string;
    documentContents: string;
    selectedDocType: string;
    dynamicFieldValues: Record<string, string>;
    // Advanced search "Search by" mode. Older saved searches don't have these.
    searchMode?: SearchMode;
    selectedFieldNames?: string[];
  };
}

export type SearchMode = 'docType' | 'fields';

/** One row in the "By Fields" checklist: a field name + every document type that carries it. */
export interface FieldListItem {
  fieldName: string;
  label: string;
  docTypeIds: string[];
  docTypeNames: string[];
}

/** A ticked field + the input type it should render (text / select / date / number). */
export interface SelectedFieldItem extends FieldListItem {
  fieldType: 'text' | 'select' | 'date' | 'number';
  options: string[];
}

type SortKey = 'title' | 'type' | 'status' | 'filedByName' | 'filingDate' | 'confidence';
type SortDirection = 'asc' | 'desc';

@Component({
  selector: 'app-records',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, LucideAngularModule, WorkflowDiagramComponent, BookmarkButton],
  templateUrl: './records.html',
  styleUrl: './records.scss'
})
export class Records implements OnInit {
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly Save  = Save;
  readonly Trash2 = Trash2;
  readonly ChevronDown = ChevronDown;
  readonly XIcon = X;
  readonly ChevronLeft = ChevronLeft;
  readonly ChevronRight = ChevronRight;
  readonly Download = Download;
  readonly Route = Route;
  readonly Folder = Folder;
  readonly FileText = FileText;
  readonly Clock = Clock;
  readonly User = User;
  readonly KeyRound = KeyRound;
  readonly Tag = Tag;

  private api = inject(CoreApiService);
  private searchService = inject(SearchService);
  private router = inject(Router);
  private bulkSelection = inject(BulkSelectionService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);
  private lang = inject(LanguageService);
  private destroyRef = inject(DestroyRef);
  WORKFLOW = false;

  /** Shortcut for translate.instant — used for toasts and error messages built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }

  records = signal<RecordRow[]>([]);
  // ============================================================
  // Workflow VIEWER
  // ============================================================

  workflowPopupOpen = signal(false);

  selectedWorkflow = signal<WorkflowInstance | null>(null);

  selectedDefinition = signal<WorkflowDefinition | null>(null);

  workflowLoading = signal(false);

  workflowError = signal<string | null>(null);

  selectedWorkflowDocumentId = signal<string | null>(null);

  // All Workflow instances for the selected document
  workflowList = signal<WorkflowInstance[]>([]);
  totalRecords = signal(0);
  // Start in the loading state so the empty-state message is never shown before the first request.
  loading = signal(true);
  loadingFields = signal(false);
  hasReadAccess = signal(true);

  advancedOpen = signal(false);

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

  // ═══════════════════════════════════════════════════════════════
  // ADVANCED SEARCH — "Search by": By Document Type | By Fields
  // ═══════════════════════════════════════════════════════════════
  // 'docType' (default) = pick a document type, then fill its fields.
  // 'fields'            = tick any fields across all document types, then fill them.
  searchMode = signal<SearchMode>('docType');

  // text typed in the "Search fields..." box of the By Fields list
  fieldListQuery = signal('');

  // fieldNames the user has ticked in By Fields (values live in dynamicFieldValues)
  selectedFieldNames = signal<string[]>([]);

  // is the "Fields" checkbox dropdown open?
  fieldsDropdownOpen = signal(false);

  // Flat, de-duplicated list of every field across every readable document type.
  // Built from metaDataByType (already preloaded) — no extra API call.
  allFieldList = computed<FieldListItem[]>(() => {
    const byType = this.metaDataByType();
    const map = new Map<string, FieldListItem>();

    this.documentTypes().forEach(dt => {
      const id = String(dt.id);
      const typeName = formatDocTypeLabel(dt.name);

      (byType[id] ?? []).forEach(m => {
        if (!m?.fieldName) return;

        const existing = map.get(m.fieldName);
        if (existing) {
          if (!existing.docTypeIds.includes(id)) {
            existing.docTypeIds.push(id);
            existing.docTypeNames.push(typeName);
          }
        } else {
          map.set(m.fieldName, {
            fieldName: m.fieldName,
            label: m.fieldLabel || m.fieldName,
            docTypeIds: [id],
            docTypeNames: [typeName]
          });
        }
      });
    });

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  });

  // allFieldList narrowed by the "Search fields..." box (matches label or document type)
  filteredFieldList = computed<FieldListItem[]>(() => {
    const q = this.fieldListQuery().trim().toLowerCase();
    const all = this.allFieldList();
    if (!q) return all;

    return all.filter(f =>
      f.label.toLowerCase().includes(q) ||
      f.fieldName.toLowerCase().includes(q) ||
      f.docTypeNames.some(n => n.toLowerCase().includes(q))
    );
  });

  // fieldName → input type (+ options for selects), read from the IMMetadata rule
  fieldTypeMap = signal<Record<string, { fieldType: SelectedFieldItem['fieldType']; options: string[] }>>({});
  private fieldTypesLoaded = false;

  // The ticked fields, in the order the user ticked them — one input is rendered for each
  selectedFieldItems = computed<SelectedFieldItem[]>(() => {
    const byName = new Map(this.allFieldList().map(f => [f.fieldName, f]));
    const types = this.fieldTypeMap();

    return this.selectedFieldNames()
      .map(name => byName.get(name))
      .filter((f): f is FieldListItem => !!f)
      .map(f => ({
        ...f,
        fieldType: types[f.fieldName]?.fieldType ?? 'text',
        options: types[f.fieldName]?.options ?? []
      }));
  });

  currentPage = signal(1);
  readonly pageSize = 10;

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
  smartNoResults = signal(false);

  private hasReadPermission(type: DocumentType): boolean {
  const permissions = String((type as any).permissions ?? '')
    .split(/\s+/)
    .filter(Boolean);

  return permissions.includes('READ_DOC');
}

private getReadableDocumentTypeIds(): string[] {
  return this.documentTypes()
    .filter(type => this.hasReadPermission(type))
    .map(type => String(type.id));
}

private canReadDocument(doc: any): boolean {
  const documentType = doc.Y_METADATA_FORM;

  if (!documentType) {
    return false;
  }

  const types = this.documentTypes();

  const type = types.find(dt =>
    String(dt.id).trim().toLowerCase() ===
    String(documentType).trim().toLowerCase()
    ||
    String(dt.name).trim().toLowerCase() ===
    String(documentType).trim().toLowerCase()
  );

  return !!type && this.hasReadPermission(type);
}
  
ngOnInit(): void {
          this.loadSavedSearches();
          this.api.getFeature().subscribe({
            next: (res) => {
              this.WORKFLOW =
                typeof res?.WORKFLOW === 'boolean'
                  ? res.WORKFLOW
                  : String(res?.WORKFLOW).toLowerCase() === 'true';

              console.log('[Records] WORKFLOW:', this.WORKFLOW);
            },
            error: (err) => {
              console.error('[Records] Failed to load feature configuration:', err);
              this.WORKFLOW = false;
            }
          });
          
      this.api.getDocumentTypes().pipe(
        switchMap(types => {

          const allTypes = types ?? [];

          const readableTypes = allTypes.filter(type =>
            this.hasReadPermission(type)
          );

          this.documentTypes.set(readableTypes);

          // User has no READ_DOC permission for any document type.
          if (readableTypes.length === 0) {
            this.hasReadAccess.set(false);
            this.totalRecords.set(0);
            this.records.set([]);
            this.loading.set(false);

            return of(null);
          }

          this.hasReadAccess.set(true);

          return this.preloadAllMetaDataTypes(readableTypes);
        })
      ).subscribe({
        next: () => {

          // If the user has no readable document types,
          // do NOT call any search API.
          if (!this.hasReadAccess()) {
            return;
          }

          const cameFromReview =
            localStorage.getItem('routefrom') === 'records';

          const restored =
            cameFromReview ? this.restoreSearchState() : false;

          localStorage.removeItem('routefrom');

          if (!restored) {

            const smart = this.searchService.smartSearch();

            if (smart) {
              this.applySmartSearch(smart);
            } else {
              this.loadRecords(1);
            }
          }
        },

        error: (error) => {

          console.error(
            '[Records] Failed to load document types:',
            error
          );

          this.hasReadAccess.set(false);
          this.documentTypes.set([]);
          this.records.set([]);
          this.totalRecords.set(0);
          this.loading.set(false);
        }
      });

    // this.searchService.search$
    //   .pipe(
    //     debounceTime(400),
    //     distinctUntilChanged()
    //   )
    //   .subscribe(value => {
    //     this.smartQuery.set(null);
    //     this.smartNlQuery.set(null);
    //     this.docNameFilter.set(value);
    //     this.loadRecords(1);
    //   });

    this.searchService.smartSearchTrigger$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const smart = this.searchService.smartSearch();

        console.log('[Records] Smart search trigger received:', smart);

        if (smart) {
          this.applySmartSearch(smart);
        } else {
          console.warn('[Records] Smart search state is NULL');
        }
      });

    this.searchService.resetTrigger$
    .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.resetAdvanced();
    });

    this.searchService.openAdvancedTrigger$
    .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.savedSearchesOpen.set(false);
      this.advancedOpen.set(true);
    });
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

  private loadDocumentTypes(): void {
    this.api.getDocumentTypes().subscribe({
      next: (types) => this.documentTypes.set(types ?? []),
      error: () => this.documentTypes.set([])
    });
  }

  // ✅ Format doc type name for display: "Scan_On_Demand" → "Scan On Demand"
  formatTypeLabel(name: string): string {
    return formatDocTypeLabel(name);
  }

  // ── "Search by" toggle ──────────────────────────────────────────
  onSearchModeChange(mode: SearchMode): void {
    if (this.searchMode() === mode) return;

    this.searchMode.set(mode);

    // Start the new mode clean so a stale filter from the other mode
    // can never leak into the next search.
    this.selectedDocType.set('');
    this.activeFields.set([]);
    this.dynamicFieldValues = {};
    this.fieldSearchText = {};
    this.openFieldDropdown = null;
    this.selectedFieldNames.set([]);
    this.fieldListQuery.set('');
    this.fieldsDropdownOpen.set(false);

    if (mode === 'fields') this.ensureFieldTypesLoaded();
  }

  // Loads the IMMetadata rule of every readable document type once (the same rule
  // "By Document Type" uses), so a ticked field gets the right input:
  // date → date picker, select → searchable dropdown, otherwise text.
  private ensureFieldTypesLoaded(): void {
    if (this.fieldTypesLoaded) return;

    const types = this.documentTypes();
    if (!types.length) return;
    this.fieldTypesLoaded = true;

    const requests = types.map(dt =>
      this.api.evaluateRule({ rule: 'IMMetadata', data: { Document_Type: String(dt.id), User: '' } }).pipe(
        map(rule => {
          let ruleFields: any[] = [];
          if (rule?.root) {
            try { ruleFields = JSON.parse(rule.root); } catch { ruleFields = []; }
          }
          return ruleFields;
        }),
        catchError(() => of([] as any[]))
      )
    );

    forkJoin(requests).subscribe(results => {
      const merged: Record<string, { fieldType: SelectedFieldItem['fieldType']; options: string[] }> = {};

      results.forEach(ruleFields => ruleFields.forEach(r => {
        if (!r?.field) return;

        const fieldType: SelectedFieldItem['fieldType'] =
          r.type === 'select' ? 'select' : r.type === 'date' ? 'date' : r.type === 'number' ? 'number' : 'text';
        const options: string[] = Array.isArray(r.options) ? r.options : [];

        const existing = merged[r.field];
        if (!existing) {
          merged[r.field] = { fieldType, options: [...options] };
        } else {
          // same field in several document types: keep the most specific type, merge options
          if (existing.fieldType === 'text' && fieldType !== 'text') existing.fieldType = fieldType;
          options.forEach(o => { if (!existing.options.includes(o)) existing.options.push(o); });
        }
      }
      
    ));

    
      // fields that exist only in Settings (no rule): take the type from Settings
      Object.values(this.metaDataByType()).forEach(list =>
        list.forEach(m => {
          if (m.fieldName && !merged[m.fieldName]) {
            merged[m.fieldName] = { fieldType: this.metaFieldType(m.fieldType), options: [] };
          }
        })
      );

      this.fieldTypeMap.set(merged);
      this.fieldTypesLoaded = Object.keys(merged).length > 0;   // allow a retry if every call failed
    });
  }

  toggleFieldsDropdown(): void {
    if (this.fieldsDropdownOpen()) {
      this.closeFieldsDropdown();
    } else {
      this.fieldsDropdownOpen.set(true);
      this.ensureFieldTypesLoaded();
    }
  }

  closeFieldsDropdown(): void {
    this.fieldsDropdownOpen.set(false);
    this.fieldListQuery.set('');
  }

  isFieldSelected(fieldName: string): boolean {
    return this.selectedFieldNames().includes(fieldName);
  }

  // Tick / untick a field in the By Fields list
  toggleFieldSelection(fieldName: string): void {
    if (this.isFieldSelected(fieldName)) {
      this.removeSelectedField(fieldName);
    } else {
      this.selectedFieldNames.update(list => [...list, fieldName]);
      this.ensureFieldTypesLoaded();
    }
  }

  // Untick (or click ×): remove the input and clear whatever was typed in it
  removeSelectedField(fieldName: string): void {
    this.selectedFieldNames.update(list => list.filter(n => n !== fieldName));
    delete this.dynamicFieldValues[fieldName];
    delete this.fieldSearchText[fieldName];
  }

  // Document types that actually carry the typed-in fields.
  // Falls back to every readable type when nothing is typed yet.
  private getFieldScopedDocTypeIds(): string[] {
    const readable = new Set(this.getReadableDocumentTypeIds());
    const items = new Map(this.allFieldList().map(f => [f.fieldName, f]));

    const scoped = new Set<string>();
    Object.entries(this.dynamicFieldValues)
      .filter(([, val]) => val?.trim())
      .forEach(([name]) => {
        (items.get(name)?.docTypeIds ?? []).forEach(id => {
          if (readable.has(id)) scoped.add(id);
        });
      });

    return scoped.size ? Array.from(scoped) : Array.from(readable);
  }

  private metaFieldType(t?: string): DynamicField['fieldType'] {
  const v = String(t ?? '').trim().toLowerCase();
  return v === 'date' ? 'date' : v === 'number' ? 'number' : 'text';
}

// rule fields first (as today), then any Settings field the rule doesn't define
private buildSearchFields(meta: MetaDataType[], ruleFields: any[]): DynamicField[] {
  const labelMap = new Map(meta.map(m => [m.fieldName, m.fieldLabel]));

  const fromRule: DynamicField[] = ruleFields
    .filter(r => r?.field)
    .map(r => ({
      fieldName: r.field,
      label: labelMap.get(r.field) ?? r.field,
      fieldType: r.type === 'select' ? 'select' : r.type === 'date' ? 'date'
               : r.type === 'number' ? 'number' : 'text',
      options: Array.isArray(r.options) ? r.options : []
    }));

  const inRule = new Set(fromRule.map(f => f.fieldName));

  const fromSettings: DynamicField[] = [...meta]
    .sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999))
    .filter(m => m.fieldName && !inRule.has(m.fieldName))
    .map(m => ({
      fieldName: m.fieldName,
      label: m.fieldLabel ?? m.fieldName,
      fieldType: this.metaFieldType(m.fieldType),
      options: []
    }));

  return [...fromRule, ...fromSettings];
}

 onDocTypeChange(value: string): void {
    this.selectedDocType.set(value);
    this.dynamicFieldValues = {};
    this.fieldSearchText = {};
    this.activeFields.set([]);
 
    if (!value) return;
 
    const selectedType = this.documentTypes().find(dt => String(dt.id) === String(value));
    const typeName = value;
 
    this.loadingFields.set(true);
 
    const meta = this.metaDataByType()[String(value)] ?? [];
 
    this.api.evaluateRule({ rule: 'IMMetadata', data: { Document_Type: typeName, User: '' } }).subscribe({
      next: (rule) => {
        let ruleFields: any[] = [];
        if (rule?.root) {
          try { ruleFields = JSON.parse(rule.root); } catch { ruleFields = []; }
        }

        this.activeFields.set(this.buildSearchFields(meta, ruleFields));
        this.loadingFields.set(false);
      },
      error: () => {
        // no rule for this type: fall back to the Settings fields
        this.activeFields.set(this.buildSearchFields(meta, []));
        this.loadingFields.set(false);
      }
    });
  }
 

  // ✅ Filter options inside a select field as user types
  onFieldSearch(fieldName: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.fieldSearchText[fieldName] = value.toLowerCase();
  }

  toggleAdvanced(): void {
     if (!this.advancedOpen()) {
      this.savedSearchesOpen.set(false);   // only one panel open at a time
    }
    this.fieldsDropdownOpen.set(false);
    this.advancedOpen.update(v => !v);
  }

  applyFilters(): void {
    this.fieldsDropdownOpen.set(false);
    this.advancedOpen.set(false);   // close the panel so results are visible immediately
    this.clearSearchState();
    this.smartQuery.set(null); 
    this.smartNlQuery.set(null); 
    this.loadRecords(1);
  }

  resetAdvanced(): void {
    this.clearSearchState();
    this.docNameFilter.set('');
    this.filedByFilter.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.documentContents.set('');
    this.selectedDocType.set('');
    this.activeFields.set([]);
    this.dynamicFieldValues = {};
    this.fieldSearchText = {};
    this.searchMode.set('docType');
    this.selectedFieldNames.set([]);
    this.fieldListQuery.set('');
    this.smartQuery.set(null); 
    this.smartNlQuery.set(null); 
    this.loadRecords(1);
  }

  
  // ============================================================
  // SAVED SEARCHES - EVERSTORE
  // ============================================================

  private readonly SAVED_SEARCHES_CACHE_KEY = 'SAVED_SEARCHES';
  private readonly LEGACY_SAVED_SEARCHES_KEY = 'recordsSavedSearches';

  savedSearchesLoaded = signal(false);
  savedSearchesLoading = signal(false);

  saveSearchModalOpen = signal(false);
  saveSearchName = signal('');
  saveSearchError = signal<string | null>(null);

  savedSearchesOpen = signal(false);
  savedSearches = signal<SavedSearch[]>([]);

  // user clicks "Save Search" -> validate and open the name popup
  saveSearch(): void {
    if (!this.hasAnyFilterValue()) {
      this.toast.error(this.t('RECORDS.MESSAGES.ADD_FILTER_FIRST'));
      return;
    }
    this.saveSearchName.set('');
    this.saveSearchError.set(null);
    this.saveSearchModalOpen.set(true);
  }

  closeSaveSearchModal(): void {
    this.saveSearchModalOpen.set(false);
    this.saveSearchName.set('');
    this.saveSearchError.set(null);
  }

  //user typed a name and confirmed in the popup
  confirmSaveSearch(): void {
  if (!this.savedSearchesLoaded()) {
    this.saveSearchError.set(this.t('RECORDS.MESSAGES.SAVED_STILL_LOADING'));
    return;
  }

  const name = this.saveSearchName().trim();

  if (!name) {
    this.saveSearchError.set(this.t('RECORDS.MESSAGES.NAME_REQUIRED'));
    return;
  }

  const existing = this.savedSearches();

  const duplicate = existing.some(
    s => s.name.toLowerCase() === name.toLowerCase()
  );

  if (duplicate) {
    this.saveSearchError.set(this.t('RECORDS.MESSAGES.NAME_EXISTS'));
    return;
  }

  const entry: SavedSearch = {
    id: Date.now().toString(),
    name,
    createdAt: new Date().toISOString(),
    filters: {
      docNameFilter: this.docNameFilter(),
      filedByFilter: this.filedByFilter(),
      dateFrom: this.dateFrom(),
      dateTo: this.dateTo(),
      documentContents: this.documentContents(),
      selectedDocType: this.selectedDocType(),
      dynamicFieldValues: { ...this.dynamicFieldValues },
      searchMode: this.searchMode(),
      selectedFieldNames: [...this.selectedFieldNames()]
    }
  };

  const updated = [...existing, entry];

  this.api.setUserCache(
    this.SAVED_SEARCHES_CACHE_KEY,
    updated
  ).subscribe({
    next: () => {
      this.savedSearches.set(updated);
      this.closeSaveSearchModal();

      this.toast.success(this.t('RECORDS.MESSAGES.SEARCH_SAVED', { name }));
    },
    error: (error) => {
      console.error('[Saved Search] Failed to save:', error);
      this.saveSearchError.set(this.t('RECORDS.MESSAGES.SAVE_FAILED'));
    }
  });
}

  // Used by the template to disable the Save Search button when every filter is empty
  hasAnyFilterValue(): boolean {
    const hasDynamic = Object.values(this.dynamicFieldValues).some(v => !!v?.trim());
    return !!(
      this.docNameFilter().trim() ||
      this.filedByFilter().trim() ||
      this.dateFrom() ||
      this.dateTo() ||
      this.documentContents().trim() ||
      this.selectedDocType() ||
      hasDynamic
    );
  }


toggleSavedSearches(): void {
  if (this.savedSearchesOpen()) {
    this.savedSearchesOpen.set(false);
    return;
  }

  if (!this.savedSearchesLoaded()) {
    this.toast.error(this.t('RECORDS.MESSAGES.SAVED_NOT_READY'));
    return;
  }

  this.advancedOpen.set(false);
  this.savedSearchesOpen.set(true);
}

  /** User clicked a saved search: fill the filters, open Advanced search, run it. */
  applySavedSearch(saved: SavedSearch): void {
    const f = saved.filters;

    this.clearSearchState();
    this.smartQuery.set(null);
    this.smartNlQuery.set(null);

    this.docNameFilter.set(f.docNameFilter ?? '');
    this.filedByFilter.set(f.filedByFilter ?? '');
    this.dateFrom.set(f.dateFrom ?? '');
    this.dateTo.set(f.dateTo ?? '');
    this.documentContents.set(f.documentContents ?? '');
    this.selectedDocType.set(f.selectedDocType ?? '');
    this.dynamicFieldValues = { ...(f.dynamicFieldValues ?? {}) };
    this.fieldSearchText = {};
    this.activeFields.set([]);
    this.searchMode.set(f.searchMode ?? 'docType');           // older saved searches → By Document Type
    this.selectedFieldNames.set(f.selectedFieldNames ?? []);
    if (this.searchMode() === 'fields') this.ensureFieldTypesLoaded();
    this.fieldListQuery.set('');

    // load the type-specific fields (this does NOT wipe the values we just set)
    if (this.selectedDocType()) {
      this.reloadFieldsForRestoredDocType(this.selectedDocType());
    }

    this.savedSearchesOpen.set(false);
    this.advancedOpen.set(true);
    this.loadRecords(1);
  }

    /** Remove one saved search from localStorage and refresh the list. */
    deleteSavedSearch(saved: SavedSearch): void {
      const remaining = this.savedSearches().filter(
        s => s.id !== saved.id
      );

      this.api.setUserCache(
        this.SAVED_SEARCHES_CACHE_KEY,
        remaining
      ).subscribe({
        next: () => {
          this.savedSearches.set(remaining);
          this.toast.success(this.t('RECORDS.MESSAGES.SEARCH_DELETED', { name: saved.name }));
        },
        error: (error) => {
          console.error('[Saved Search] Failed to delete:', error);
          this.toast.error(this.t('RECORDS.MESSAGES.DELETE_FAILED'));
        }
      });
    }

  /** One-line description of a saved search's filters, shown on its card. */
  // savedSearchSummary(s: SavedSearch): string {
  //   const f = s.filters;
  //   const parts: string[] = [];

  //   if (f.docNameFilter) parts.push(`Name: ${f.docNameFilter}`);
  //   if (f.filedByFilter) parts.push(`Filed by: ${f.filedByFilter}`);
  //   if (f.selectedDocType) {
  //     const type = this.documentTypes().find(dt => String(dt.id) === String(f.selectedDocType));
  //     parts.push(`Type: ${this.formatTypeLabel(type?.name ?? f.selectedDocType)}`);
  //   }
  //   if (f.dateFrom || f.dateTo) parts.push(`Date: ${f.dateFrom || '…'} → ${f.dateTo || '…'}`);
  //   if (f.documentContents) parts.push(`Contents: ${f.documentContents}`);

  //   const n = Object.values(f.dynamicFieldValues ?? {}).filter(v => !!v?.trim()).length;
  //   if (n) parts.push(`${n} type field${n > 1 ? 's' : ''}`);

  //   return parts.join(' · ');
  // }


  clearAll(): void {
    this.resetAdvanced();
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
    if (!q) return field.options;
    return field.options.filter(o => o.toLowerCase().includes(q));
  }

// ── Single source of truth for applying a smart search ──
smartNlQuery = signal<string | null>(null);
  private applySmartSearch(smart: { q: string; sort: string; rawQuery?: string }): void {
    console.log('[Records] Applying smart search:', smart);

    this.smartQuery.set(smart.q);
    this.smartNlQuery.set(smart.rawQuery ?? null);
    this.smartSort.set(smart.sort);

    this.loadRecords(1);
  }

  loadRecords(page: number): void {
      if (!this.hasReadAccess()) {
        this.records.set([]);
        this.totalRecords.set(0);
        this.loading.set(false);
        return;
      }
    this.currentPage.set(page);
    this.loading.set(true);

    // SMART SEARCH PATH
      const smartQ = this.smartQuery();
      console.log('[Records] Smart query value:', smartQ);
      console.log('[Records] Raw query value:', this.smartNlQuery());
      if (smartQ) {
        // The Groq service uses this marker when a document type is unknown.
        if (smartQ === 'Y_METADATA_FORM:__NO_MATCHING_DOCUMENT_TYPE__') {
          this.smartNoResults.set(true);
          this.records.set([]);
          this.totalRecords.set(0);
          this.currentPage.set(1);
          this.loading.set(false);
          this.searchService.clearSmartSearch();
          return;
        }

        this.smartNoResults.set(false);

        const start = (page - 1) * this.pageSize;
        console.log('[Records] Calling searchByAiQuery now');
        this.api.searchByAiQuery(
          `(${smartQ}) AND Y_IS_CURRENT:true`,
          start,
          this.pageSize,
          this.smartSort(),
          this.smartNlQuery() ?? undefined
        ).subscribe({
          next: (res) => this.applySearchResult(res),
          error: () => {
            this.records.set([]);
            this.totalRecords.set(0);
            this.loading.set(false);
          }
        });

        return;
      }

      this.smartNoResults.set(false);


    // ── EXISTING FILTER PATHS (unchanged) ──
    const docTypeId = this.selectedDocType();
    const metaFilter = this.buildMetaFilterString();

    if (docTypeId) {
      // Require the explicit current-version flag from the search index.
      let filterString = metaFilter
        ? `${metaFilter} AND Y_IS_CURRENT:true`
        : 'Y_IS_CURRENT:true';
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
        metaFilter
          ? `${metaFilter} AND Y_IS_CURRENT:true`
          : 'Y_IS_CURRENT:true',
        this.searchMode() === 'fields'
          ? this.getFieldScopedDocTypeIds()
          : this.getReadableDocumentTypeIds()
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

    const rows: RecordRow[] = docs.map((doc: any, i: number) => {

    const documentId =
      doc.id ??
      doc.Y_DOCUMENT_ID ??
      String(i);

    return {
      id: String(documentId),
      title: doc.Y_FILENAME ?? 'Untitled',
      timeAgo: doc.Y_FILED_DATE
        ? this.lang.timeAgo(doc.Y_FILED_DATE)
        : '',
      type: formatDocTypeLabel(
        doc.Y_METADATA_FORM ?? ''
      ),
      // internal value (the template translates it for display; do not translate here)
      status:
        doc.Y_AIINDEX === true
          ? 'AI Indexed'
          : 'Manual Index',
      filedByInitials:
        this.initialsFrom(doc.Y_FILED_BY),
      filedByName:
        doc.Y_FILED_BY ?? 'Unknown',
      filedByColor:
        this.colorFor(doc.Y_FILED_BY),
      filingDate:
        doc.Y_FILED_DATE
          ? formatToDDMMYYYY(doc.Y_FILED_DATE)
          : '',
      confidence:
        this.calculateConfidence(doc),
      metadata: doc,

      // Workflow starts as false.
      // It will be updated by the Workflow endpoint below.
      hasWorkflow: false,
      workflowCount: 0,
      workflowId: null,
      workflowStatus: null
    };
  });

  this.records.set(this.sortRows(rows));

  this.loading.set(false);

  // Load Workflow information separately.
  // This does NOT block the records table.
  if (this.WORKFLOW) {
    this.loadWorkflowInformation(rows);
  }

  // Clear signal only AFTER results are displayed
  this.searchService.clearSmartSearch();

    // ✅ Clear signal only AFTER results are displayed
    this.searchService.clearSmartSearch();
  }

private loadWorkflowInformation(
  rows: RecordRow[]
): void {

  if (!rows.length) {
    return;
  }

  const requests: Record<string, any> = {};

  rows.forEach(row => {

    if (!row.id) {
      return;
    }

    requests[row.id] =
      this.api.getWorkflowByDocumentId(row.id);
  });

  if (!Object.keys(requests).length) {
    return;
  }

  forkJoin(requests).subscribe({

    next: (results) => {

      this.records.update(currentRows => {

        return currentRows.map(row => {

          const workflowInstances: WorkflowInstance[] =
            Array.isArray(results[row.id])
              ? (results[row.id] as WorkflowInstance[])
              : [];

          const workflowCount =
            workflowInstances.length;

          // No Workflow
          if (workflowCount === 0) {

            return {
              ...row,
              hasWorkflow: false,
              workflowCount: 0,
              workflowId: null,
              workflowStatus: null
            };
          }

          // Keep the first Workflow for the
          // table-level summary information.
          const firstWorkflow =
            workflowInstances[0];

          return {
            ...row,

            hasWorkflow: true,

            workflowCount,

            workflowId:
              firstWorkflow?.workflowId ??
              null,

            workflowStatus:
              firstWorkflow?.status ??
              null
          };

        });

      });

    },

    error: (error) => {

      console.warn(
        'Unable to load Workflow information for records.',
        error
      );

    }

  });
}

openWorkflow(row: RecordRow): void {

  if (!this.WORKFLOW) {
    console.warn('[Records] WORKFLOW feature is disabled.');
    return;
  }

  if (!row.hasWorkflow) {
    return;
  }

  this.workflowPopupOpen.set(true);

  this.workflowLoading.set(true);

  this.workflowError.set(null);

  this.selectedWorkflow.set(null);

  this.selectedDefinition.set(null);

  this.selectedWorkflowDocumentId.set(row.id);

  this.workflowList.set([]);

  this.api.getWorkflowByDocumentId(row.id).subscribe({

    next: (workflows: WorkflowInstance[]) => {

      const workflowInstances =
        Array.isArray(workflows)
          ? workflows
          : [];

      if (workflowInstances.length === 0) {

        this.workflowError.set(
          this.t('RECORDS.MESSAGES.WORKFLOW_NOT_FOUND')
        );

        this.workflowLoading.set(false);

        return;
      }

      // Store ALL workflows
      this.workflowList.set(workflowInstances);

      // If there is only one Workflow,
      // open it directly.
      if (workflowInstances.length === 1) {

        this.selectWorkflow(
          workflowInstances[0]
        );

        return;
      }

      // Multiple workflows:
      // keep the popup open and show the selector.
      this.workflowLoading.set(false);
    },

    error: (error) => {

      console.error(
        'Unable to load Workflow:',
        error
      );

      this.workflowError.set(
        this.t('RECORDS.MESSAGES.WORKFLOW_LOAD_FAILED')
      );

      this.workflowLoading.set(false);
    }

  });
}

selectWorkflow(
  Workflow: WorkflowInstance
): void {

  if (!Workflow) {
    return;
  }

  this.workflowLoading.set(true);

  this.workflowError.set(null);

  this.selectedWorkflow.set(Workflow);

  this.selectedDefinition.set(null);

  this.api
    .getWorkflowDefinition(
      Workflow.workflowName
    )
    .subscribe({

      next: (definition: WorkflowDefinition) => {

        console.log(
          'Selected Workflow:',
          Workflow
        );

        console.log(
          'Workflow definition:',
          definition
        );

        this.selectedDefinition.set(
          definition
        );

        this.workflowLoading.set(false);
      },

      error: (error) => {

        console.error(
          'Unable to load Workflow definition:',
          error
        );

        this.workflowError.set(
          this.t('RECORDS.MESSAGES.WORKFLOW_DEFINITION_FAILED')
        );

        this.workflowLoading.set(false);
      }

    });
}

backToWorkflowList(): void {

  this.selectedWorkflow.set(null);

  this.selectedDefinition.set(null);

  this.workflowError.set(null);

  this.workflowLoading.set(false);
}
closeWorkflow(): void {

  this.workflowPopupOpen.set(false);

  this.selectedWorkflow.set(null);

  this.selectedDefinition.set(null);

  this.workflowError.set(null);

  this.workflowLoading.set(false);

  this.selectedWorkflowDocumentId.set(null);

  this.workflowList.set([]);
}

// ============================================================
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

  // Phone/tablet have no column headers, so sorting is by filing date only
  dateSortOrder(): SortDirection {
    return this.sortKey() === 'filingDate' && this.sortDirection() === 'asc' ? 'asc' : 'desc';
  }

  setDateSortOrder(order: SortDirection): void {
    this.sortKey.set('filingDate');
    this.sortDirection.set(order);
    this.records.update(rows => this.sortRows(rows));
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

  goToDocumentReview(): void {
    this.saveSearchState();
    localStorage.setItem('routefrom', 'records');
    if (this.selectedCount() === 0) {
      return;
    }
    this.router.navigate(['/document-review']);
  }

goToDocumentReviewRow(docId: string): void {

  if (!docId) {
    return;
  }

  this.saveSearchState();
  localStorage.setItem('routefrom', 'records');

  this.router.navigate(['/document-review'], {
    queryParams: {
      docId: docId
    }
  });
}

  downloadRecord(row: RecordRow): void {
    const documentId = Number(row.id);

    if (!row.id || Number.isNaN(documentId)) {
      this.toast.show(this.t('RECORDS.MESSAGES.CANNOT_DOWNLOAD'), 'error');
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
        this.toast.success(this.t('RECORDS.MESSAGES.DOWNLOAD_STARTED'));
      },
      error: () => {
        this.toast.error(this.t('RECORDS.MESSAGES.DOWNLOAD_FAILED'));
      }
    });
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


  private readonly SEARCH_STATE_KEY = 'recordsSearchState';

  private saveSearchState(): void {
    const state = {
      smartQuery: this.smartQuery(),
      smartSort: this.smartSort(),
      docNameFilter: this.docNameFilter(),
      filedByFilter: this.filedByFilter(),
      dateFrom: this.dateFrom(),
      dateTo: this.dateTo(),
      documentContents: this.documentContents(),
      selectedDocType: this.selectedDocType(),
      dynamicFieldValues: this.dynamicFieldValues,
      searchMode: this.searchMode(),
      selectedFieldNames: this.selectedFieldNames(),
      currentPage: this.currentPage(),
      advancedOpen: this.advancedOpen(),
      smartNlQuery: this.smartNlQuery(),
    };
    localStorage.setItem(this.SEARCH_STATE_KEY, JSON.stringify(state));
  }

  private clearSearchState(): void {
    localStorage.removeItem(this.SEARCH_STATE_KEY);
  }

  private restoreSearchState(): boolean {
  const raw = localStorage.getItem(this.SEARCH_STATE_KEY);
  if (!raw) return false;

  try {
    const state = JSON.parse(raw);

    this.smartQuery.set(state.smartQuery ?? null);
    this.smartSort.set(state.smartSort ?? 'Y_FILED_DATE desc');
    this.docNameFilter.set(state.docNameFilter ?? '');
    this.filedByFilter.set(state.filedByFilter ?? '');
    this.dateFrom.set(state.dateFrom ?? '');
    this.dateTo.set(state.dateTo ?? '');
    this.documentContents.set(state.documentContents ?? '');
    this.selectedDocType.set(state.selectedDocType ?? '');
    this.dynamicFieldValues = state.dynamicFieldValues ?? {};
    this.searchMode.set(state.searchMode ?? 'docType');
    this.selectedFieldNames.set(state.selectedFieldNames ?? []);
    if (this.searchMode() === 'fields') this.ensureFieldTypesLoaded();
    this.advancedOpen.set(state.advancedOpen ?? false);
    this.smartNlQuery.set(state.smartNlQuery ?? null);

    if (this.selectedDocType()) {
      this.reloadFieldsForRestoredDocType(this.selectedDocType());
    }

    this.loadRecords(state.currentPage ?? 1);
    return true;
  } catch {
    localStorage.removeItem(this.SEARCH_STATE_KEY);
    return false;
  }
  }

  private reloadFieldsForRestoredDocType(docTypeId: string): void {
    const meta = this.metaDataByType()[String(docTypeId)] ?? [];
    this.loadingFields.set(true);

    this.api.evaluateRule({ rule: 'IMMetadata', data: { Document_Type: docTypeId, User: '' } }).subscribe({
      next: (rule) => {
        let ruleFields: any[] = [];
        if (rule?.root) {
          try { ruleFields = JSON.parse(rule.root); } catch { ruleFields = []; }
        }
        this.activeFields.set(this.buildSearchFields(meta, ruleFields));
        this.loadingFields.set(false);
      },
      error: () => {
        this.activeFields.set(this.buildSearchFields(meta, []));
        this.loadingFields.set(false);
      }
    });
  }

  onBulkActionClick(): void {
     this.toast.info(this.t('RECORDS.MESSAGES.FEATURE_NOT_AVAILABLE'));
   }

  startIndex = computed(() => {
    if (this.totalRecords() === 0) return 0;
    return (this.currentPage() - 1) * this.pageSize + 1;
    });
  
    endIndex = computed(() => {
      return Math.min(this.currentPage() * this.pageSize, this.totalRecords());
    });

    // ============================================================
// LOAD SAVED SEARCHES FROM EVERSTORE
// ============================================================

private loadSavedSearches(): void {
  if (this.savedSearchesLoading() || this.savedSearchesLoaded()) {
    return;
  }

  this.savedSearchesLoading.set(true);

  this.api.userCacheExists(this.SAVED_SEARCHES_CACHE_KEY).subscribe({
    next: (res: any) => {
      if (res?.exists) {
        this.api.getUserCache(this.SAVED_SEARCHES_CACHE_KEY).subscribe({
          next: (result: any) => {
            try {
              const rawValue = result?.value;
              const parsed =
                typeof rawValue === 'string'
                  ? JSON.parse(rawValue)
                  : rawValue;

              if (!Array.isArray(parsed)) {
                throw new Error('Invalid saved searches data.');
              }

              this.savedSearches.set(parsed);
              this.savedSearchesLoaded.set(true);
              this.savedSearchesLoading.set(false);
            } catch (error) {
              console.error('[Saved Search] Invalid Everstore data:', error);
              this.toast.error(this.t('RECORDS.MESSAGES.SAVED_READ_FAILED'));
              this.savedSearchesLoading.set(false);
            }
          },
          error: (error) => {
            console.error('[Saved Search] Failed to load from Everstore:', error);
            this.toast.error(this.t('RECORDS.MESSAGES.SAVED_LOAD_FAILED'));
            this.savedSearchesLoading.set(false);
          }
        });
      } else {
        // No Everstore entry yet: migrate old browser data.
        this.migrateLocalSavedSearches();
      }
    },
    error: (error) => {
      console.error('[Saved Search] Could not check Everstore:', error);
      this.toast.error(this.t('RECORDS.MESSAGES.SAVED_CHECK_FAILED'));
      this.savedSearchesLoading.set(false);
    }
  });
}

    // ============================================================
    // MIGRATE OLD LOCALSTORAGE SAVED SEARCHES TO EVERSTORE
    // ============================================================

    private migrateLocalSavedSearches(): void {
      let existing: SavedSearch[] = [];

      try {
        const raw = localStorage.getItem(this.LEGACY_SAVED_SEARCHES_KEY);
        const parsed = raw ? JSON.parse(raw) : [];

        if (!Array.isArray(parsed)) {
          throw new Error('Invalid local saved searches data.');
        }

        existing = parsed;
      } catch (error) {
        console.error('[Saved Search] Could not read old local data:', error);
        this.toast.error(this.t('RECORDS.MESSAGES.MIGRATE_READ_FAILED'));
        this.savedSearchesLoading.set(false);
        return;
      }

      // Nothing to migrate.
      if (existing.length === 0) {
        this.savedSearches.set([]);
        this.savedSearchesLoaded.set(true);
        this.savedSearchesLoading.set(false);
        return;
      }

      // Save to Everstore first. Only remove local data after success.
      this.api.setUserCache(
        this.SAVED_SEARCHES_CACHE_KEY,
        existing
      ).subscribe({
        next: () => {
          this.savedSearches.set(existing);
          this.savedSearchesLoaded.set(true);
          this.savedSearchesLoading.set(false);

          localStorage.removeItem(this.LEGACY_SAVED_SEARCHES_KEY);

          console.log('[Saved Search] Local data migrated to Everstore.');
          this.toast.success(this.t('RECORDS.MESSAGES.MIGRATED'));
        },
        error: (error) => {
          console.error('[Saved Search] Migration failed:', error);
          this.toast.error(this.t('RECORDS.MESSAGES.MIGRATE_FAILED'));
          this.savedSearchesLoading.set(false);
        }
      });
    }
  }