import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { LucideAngularModule, ArrowLeft, ChevronLeft, ChevronRight, Download, RefreshCw, LibraryBig } from 'lucide-angular';
import { ToastService } from '../../../service/ToastService/toast-service';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import {
  CollectionService, CollectionSummary, NavDocument, NavFolder, NavigateResponse
} from '../../../service/CollectionService/collection.service';
import { BookmarkButton } from '../../shared/bookmark-button/bookmark-button';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

/** One visited level. Index 0 is the collection root (nodeId null, no values). */
interface NavStep { nodeId: number | null; values: string[]; label: string; }

/** A table column. labelKey is set only for our own columns (translated); others show the field name as is. */
interface DocColumn { key: string; label: string; labelKey?: string; }

const STATE_KEY = 'collectionsState';

@Component({
  selector: 'app-collections',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, BookmarkButton, TranslateModule],
  templateUrl: './collections.html',
  styleUrl: './collections.scss'
})
export class Collections implements OnInit, OnDestroy {
  readonly ArrowLeft = ArrowLeft; readonly ChevronLeft = ChevronLeft; readonly ChevronRight = ChevronRight;
  readonly Download = Download; readonly RefreshCw = RefreshCw; readonly Folder = LibraryBig;

  private readonly api = inject(CollectionService);
  private readonly core = inject(CoreApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  /** Shortcut for translate.instant — used for toasts and error messages built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }

  readonly rows = 20;

  collections = signal<CollectionSummary[]>([]);
  listLoading = signal(false);
  selected = signal<CollectionSummary | null>(null);
  stack = signal<NavStep[]>([]);
  start = signal(0);
  data = signal<NavigateResponse | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  scrollbarWidth = signal(0);

  private bodyResizeObserver?: ResizeObserver;
  private bodyMutationObserver?: MutationObserver;

  @ViewChild('documentsBody')
  set documentsBody(ref: ElementRef<HTMLTableSectionElement> | undefined) {
    this.bodyResizeObserver?.disconnect();
    this.bodyMutationObserver?.disconnect();
    this.scrollbarWidth.set(0);

    const body = ref?.nativeElement;
    if (!body) return;

    this.measureScrollbar(body);
    if (typeof ResizeObserver !== 'undefined') {
      this.bodyResizeObserver = new ResizeObserver(() => this.measureScrollbar(body));
      this.bodyResizeObserver.observe(body);
    }
    if (typeof MutationObserver !== 'undefined') {
      this.bodyMutationObserver = new MutationObserver(() => this.measureScrollbar(body));
      this.bodyMutationObserver.observe(body, { childList: true, subtree: true });
    }
  }

  step = computed(() => this.stack()[this.stack().length - 1] ?? null);
  isDocuments = computed(() => this.data()?.type === 'DOCUMENTS');
  folders = computed(() => this.data()?.type === 'FOLDERS' ? (this.data()!.items as NavFolder[]) : []);
  documents = computed(() => this.data()?.type === 'DOCUMENTS' ? (this.data()!.items as NavDocument[]) : []);

  levelTitle = computed(() => {
    const f = this.folders()[0];
    return f ? this.humanize(f.field) : (this.selected()?.name ?? '');
  });

  /** Filename first, then the metadata present on the documents (system id / form fields hidden), max 5 */
  docColumns = computed(() => {
    const first = this.documents()[0];
    if (!first) return [] as DocColumn[];
    const hidden = new Set(['Y_DOCUMENT_ID', 'Y_FILENAME', 'Y_METADATA_FORM']);
    const keys = Object.keys(first).filter(k => !hidden.has(k.trim().toUpperCase()) && first[k] !== null && first[k] !== '');
    // Filename is our own column, so it gets a translation key; the others are metadata field names from the server
    const columns: DocColumn[] = [
      { key: 'Y_FILENAME', label: 'Filename', labelKey: 'COLLECTIONS.TABLE.FILENAME' },
      ...keys.slice(0, 5).map(k => ({ key: k, label: this.humanize(k) }))
    ];
    return columns;
  });

  /** filename gets more room, other metadata columns share the rest, download is fixed */
  gridCols = computed(() => `2fr repeat(${Math.max(this.docColumns().length - 1, 0)}, minmax(0, 1.2fr)) 90px`);

  total = computed(() => this.data()?.total ?? 0);
  startIndex = computed(() => this.total() === 0 ? 0 : this.start() + 1);
  endIndex = computed(() => Math.min(this.start() + this.rows, this.total()));
  currentPage = computed(() => Math.floor(this.start() / this.rows) + 1);
  totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.rows)));

  ngOnDestroy(): void {
    this.bodyResizeObserver?.disconnect();
    this.bodyMutationObserver?.disconnect();
  }

  ngOnInit(): void {
    this.listLoading.set(true);
    this.api.getCollections().subscribe({
      next: list => {
        this.collections.set(list);
        this.listLoading.set(false);
        this.restoreState();
      },
      error: e => { this.listLoading.set(false); this.error.set(this.errorText(e)); }
    });
  }

  private measureScrollbar(body: HTMLTableSectionElement): void {
    const width = body.scrollHeight > body.clientHeight
      ? body.offsetWidth - body.clientWidth
      : 0;
    if (this.scrollbarWidth() !== width) this.scrollbarWidth.set(width);
  }

  // ----------------------------------------------------------------- navigation
  openCollection(c: CollectionSummary): void {
    this.selected.set(c);
    this.stack.set([{ nodeId: null, values: [], label: c.name }]);
    this.start.set(0);
    this.load();
  }

  openFolder(item: NavFolder): void {
    const cur = this.step(); if (!cur) return;
    // append the selected NAME to values, send that item's nodeId (nodeId is a level id, not a unique id)
    this.stack.update(s => [...s, { nodeId: item.nodeId, values: [...cur.values, item.name], label: item.name }]);
    this.start.set(0);
    this.load();
  }

  goToCrumb(i: number): void {
    if (i === this.stack().length - 1) return;
    this.stack.update(s => s.slice(0, i + 1));
    this.start.set(0);
    this.load();
  }

  back(): void {
    if (this.stack().length > 1) { this.goToCrumb(this.stack().length - 2); return; }
    this.showAllCollections();
  }

  /** jump straight to the collection list from any level */
  showAllCollections(): void {
    this.selected.set(null); this.stack.set([]); this.data.set(null); this.error.set(null); this.start.set(0);
  }

  load(): void {
    const c = this.selected(); const s = this.step();
    if (!c || !s) return;
    this.loading.set(true); this.error.set(null);
    this.api.navigate({ collectionId: c.id, nodeId: s.nodeId, values: s.values, start: this.start(), rows: this.rows }).subscribe({
      next: r => { this.data.set(r ?? { type: 'FOLDERS', level: 0, items: [] }); this.loading.set(false); },
      error: e => { this.loading.set(false); this.data.set(null); this.error.set(this.errorText(e)); }
    });
  }

  nextPage(): void { if (this.currentPage() < this.totalPages()) { this.start.update(v => v + this.rows); this.load(); } }
  prevPage(): void { if (this.currentPage() > 1) { this.start.update(v => Math.max(0, v - this.rows)); this.load(); } }

  // ----------------------------------------------------------------- documents
  openDocument(doc: NavDocument): void {
    const id = doc['Y_DOCUMENT_ID'];
    if (!id) return;
    this.saveState();
    localStorage.setItem('routefrom', 'collections');
    this.router.navigate(['/document-review'], { queryParams: { docId: id } });
  }

  downloadDocument(doc: NavDocument): void {
    const id = Number(doc['Y_DOCUMENT_ID']);
    if (!id || Number.isNaN(id)) { this.toast.error(this.t('COLLECTIONS.MESSAGES.CANNOT_DOWNLOAD')); return; }
    this.core.getDocumentStream(id, 'downloadDoc').subscribe({
      next: (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = doc['Y_FILENAME'] || `document-${id}`;
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
        this.toast.success(this.t('COLLECTIONS.MESSAGES.DOWNLOAD_STARTED'));
      },
      error: () => this.toast.error(this.t('COLLECTIONS.MESSAGES.DOWNLOAD_FAILED'))
    });
  }

  cell(doc: NavDocument, key: string): string {
    const v = doc[key];
    if (v === undefined || v === null) return '';
    return Array.isArray(v) ? v.join(', ') : String(v);
  }

  // ----------------------------------------------------------------- helpers
  /** INV_Supplier_Name -> "Supplier Name",  Y_FILED_BY -> "FILED BY" */
  humanize(field: string): string {
    return (field ?? '')
      .trim()
      .replace(/^(?:[A-Z]{2,5}|[Yy])_+/, '')
      .replace(/_/g, ' ')
      .trim();
  }

  /** Returns the translation KEY; the HTML translates it with the count, so it follows the selected language. */
  countLabelKey(n: number): string {
    return n === 1 ? 'COLLECTIONS.DOCUMENT_COUNT_ONE' : 'COLLECTIONS.DOCUMENT_COUNT_OTHER';
  }

  private errorText(e: any): string {
    switch (e?.status) {
      case 400: return this.t('COLLECTIONS.ERRORS.BAD_REQUEST');
      case 403: return this.t('COLLECTIONS.ERRORS.FORBIDDEN');
      case 401: return this.t('COLLECTIONS.ERRORS.SESSION_EXPIRED');
      case 0:   return this.t('COLLECTIONS.ERRORS.NO_CONNECTION');
      default:  return this.t('COLLECTIONS.ERRORS.GENERIC');
    }
  }

  // keeps the browsing position when the user opens a document and comes back
  private saveState(): void {
    const c = this.selected(); if (!c) return;
    sessionStorage.setItem(STATE_KEY, JSON.stringify({ collectionId: c.id, stack: this.stack(), start: this.start() }));
  }

  private restoreState(): void {
    const raw = sessionStorage.getItem(STATE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(STATE_KEY);
    try {
      const s = JSON.parse(raw);
      const c = this.collections().find(x => x.id === s.collectionId);
      if (!c || !Array.isArray(s.stack) || !s.stack.length) return;
      this.selected.set(c); this.stack.set(s.stack); this.start.set(s.start ?? 0);
      this.load();
    } catch { /* ignore corrupt state */ }
  }
}
