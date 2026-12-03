import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';
import { ExternalLink, Eye, FileText, LucideAngularModule, Trash2, FolderTree, X } from 'lucide-angular';
import { BookmarkService, CollectionPathBookmark } from '../../../service/BookmarkService/bookmark-service';
import { BookmarkButton } from '../../shared/bookmark-button/bookmark-button';

import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { ClassificationService } from '../../../service/ClassificationService/classification-service';

export interface ClassificationFile {
  id: string;
  fileName: string;
  docType?: string;
}

type ClassificationDetailTab = 'document' | 'metadata' | 'history';

interface ClassificationMetadataField {
  label: string;
  value: string;
}

interface ClassificationHistoryEntry {
  created: string | number;
  user: string;
  action: string;
  summary: string;
  fields: { key: string; value: string }[];
}

export class TreeNode {
  readonly expanded = signal(false);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  // holds a translation KEY (the template translates it with the translate pipe)
  readonly error = signal<string | null>(null);
  readonly children = signal<TreeNode[]>([]);
  readonly files = signal<ClassificationFile[]>([]);
  readonly total = signal(0);
  readonly usesSearchFallback = signal(false);
 

  constructor(
    readonly label: string,
    readonly docTypeId: string,
    readonly selections: string[],
    readonly kind: 'docType' | 'value',
    readonly holdsFiles: boolean,   // true => expanding this node loads documents
    readonly field?: string
  ) {}
}

@Component({
  selector: 'app-classification-view',
  standalone: true,
  imports: [CommonModule, NgxExtendedPdfViewerModule, LucideAngularModule, BookmarkButton, TranslateModule],
  templateUrl: './classification-view.html',
  styleUrl: './classification-view.scss'
})
export class ClassificationView implements OnInit, OnDestroy {

  private readonly api = inject(CoreApiService);
  private readonly classificationApi = inject(ClassificationService);
  private   readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  readonly bookmarkService = inject(BookmarkService);
  readonly Trash2 = Trash2;
  readonly FolderTree = FolderTree;

  readonly savedPathsOpen = signal(false);

  readonly ExternalLink = ExternalLink;
  readonly Eye = Eye;
  readonly FileText = FileText;
  readonly X = X;

  // phone / tablet: the preview panel opens as a popup instead of a side panel
  readonly previewOpen = signal(false);

  private readonly PAGE_SIZE = 10;

  /*==================================================
  LEFT PANEL — doc types → levels → files
  ==================================================*/
  readonly docTypeNodes = signal<TreeNode[]>([]);
  readonly loadingTypes = signal(false);
  // error signals below hold translation KEYS, translated in the template
  readonly typesError = signal<string | null>(null);
  readonly pendingPathBookmark = signal<CollectionPathBookmark | null>(null);

  readonly selectedFileNode = signal<TreeNode | null>(null);
  readonly currentFilePage = signal(1);
  readonly activeFile = signal<ClassificationFile | null>(null);
  readonly detailTab = signal<ClassificationDetailTab>('document');
  readonly metadataFields = signal<ClassificationMetadataField[]>([]);
  readonly documentInfoId = signal('—');
  readonly loadingMetadata = signal(false);
  readonly metadataError = signal<string | null>(null);
  readonly historyEntries = signal<ClassificationHistoryEntry[]>([]);
  readonly loadingHistory = signal(false);
  readonly historyError = signal<string | null>(null);
  private metadataLoadedFor: string | null = null;
  private historyLoadedFor: string | null = null;
  private readViewCounter = 0;
  private currentDocumentId: number | null = null;

  ngOnInit(): void {
    this.bookmarkService.reload();
    this.loadDocTypes();
  }

  loadDocTypes(): void {
    this.loadingTypes.set(true);
    this.typesError.set(null);

    this.classificationApi.getReadableDocumentTypes().subscribe({
      next: types => {
        this.docTypeNodes.set(
          types.map(t => new TreeNode(t.name, t.id, [], 'docType', false))
        );
        this.loadingTypes.set(false);
        const pendingPath = this.pendingPathBookmark();
        if (pendingPath) {
          this.pendingPathBookmark.set(null);
          this.restoreSavedPath(pendingPath);
        }
      },
      error: err => {
        console.error('Failed to load document types', err);
        this.typesError.set('CLASSIFICATION.ERRORS.TYPES_LOAD_FAILED');
        this.loadingTypes.set(false);
      }
    });
  }

  toggleNode(node: TreeNode): void {
    if (node.holdsFiles || node.usesSearchFallback()) {
      this.selectFileNode(node);
      return;
    }

    if (this.savedPathsOpen()) {
      this.savedPathsOpen.set(false);
      this.activeFile.set(null);
      this.detailTab.set('document');
      this.pdfSrc.set(null);
      this.pdfError.set(null);
    }

    if (this.selectedFileNode()) {
      this.selectedFileNode.set(null);
      this.currentFilePage.set(1);
      this.activeFile.set(null);
      this.detailTab.set('document');
      this.pdfSrc.set(null);
      this.pdfError.set(null);
    }

    if (node.expanded()) {
      node.expanded.set(false);
      return;
    }

    node.expanded.set(true);
    if (!node.loaded()) {
      this.loadNode(node);
    }
  }

  isPathBookmarked(node: TreeNode): boolean {
    const id = JSON.stringify([node.docTypeId, node.selections]);
    return this.bookmarkService.pathBookmarks().some(path => path.id === id);
  }

  togglePathBookmark(node: TreeNode, event: Event): void {
    event.stopPropagation();
    const root = this.docTypeNodes().find(candidate => candidate.docTypeId === node.docTypeId);
    const docTypeName = root?.label ?? node.label;
    const selections = [...node.selections];
    const pathLabel = [docTypeName, ...selections].join(' / ');
    this.bookmarkService.togglePathBookmark({
      id: JSON.stringify([node.docTypeId, selections]),
      docTypeId: node.docTypeId,
      docTypeName,
      selections,
      label: pathLabel,
      createdAt: new Date().toISOString()
    });
  }

  restoreSavedPath(path: CollectionPathBookmark): void {
    this.savedPathsOpen.set(false);
    this.selectedFileNode.set(null);
    this.currentFilePage.set(1);
    this.activeFile.set(null);
    this.detailTab.set('document');
    this.pdfSrc.set(null);
    this.pdfError.set(null);

    const root = this.docTypeNodes().find(node => node.docTypeId === path.docTypeId);
    if (!root) {
      this.pendingPathBookmark.set(path);
      if (!this.loadingTypes()) this.loadDocTypes();
      return;
    }
    this.restorePathLevel(root, path.selections, 0);
  }

  private restorePathLevel(node: TreeNode, selections: string[], index: number): void {
    node.expanded.set(true);
    if (index >= selections.length) {
      if (node.holdsFiles || node.usesSearchFallback()) {
        this.selectFileNode(node);
      } else if (!node.loaded()) {
        this.loadNode(node);
      }
      return;
    }

    const continueRestoring = (): void => {
      const child = node.children().find(candidate => candidate.label === selections[index]);
      if (!child) {
        node.error.set('CLASSIFICATION.ERRORS.PATH_UNAVAILABLE');
        return;
      }
      this.restorePathLevel(child, selections, index + 1);
    };

    if (node.loaded()) {
      continueRestoring();
    } else {
      this.loadNode(node, continueRestoring);
    }
  }

  removePathBookmark(path: CollectionPathBookmark, event: Event): void {
    event.stopPropagation();
    this.bookmarkService.removePathBookmark(path.id);
  }

  retry(node: TreeNode): void {
    if (this.selectedFileNode() === node) {
      this.loadFiles(node, (this.currentFilePage() - 1) * this.PAGE_SIZE);
      return;
    }
    this.loadNode(node);
  }

  totalFilePages(): number {
    return Math.max(1, Math.ceil((this.selectedFileNode()?.total() ?? 0) / this.PAGE_SIZE));
  }

  goToFilePage(page: number): void {
    const node = this.selectedFileNode();
    if (!node || page < 1 || page > this.totalFilePages() || page === this.currentFilePage()) {
      return;
    }

    this.currentFilePage.set(page);
    this.activeFile.set(null);
    this.detailTab.set('document');
    this.pdfSrc.set(null);
    this.pdfError.set(null);
    this.loadFiles(node, (page - 1) * this.PAGE_SIZE);
  }

  isEmpty(node: TreeNode): boolean {
    return node.loaded() && !node.loading() && !node.error()
      && node.children().length === 0 && node.files().length === 0
      && this.selectedFileNode() !== node;
  }

  private loadNode(node: TreeNode, onLoaded?: () => void): void {
    if (node.holdsFiles || node.usesSearchFallback()) {
      this.loadFiles(node, 0);
      return;
    }

    node.loading.set(true);
    node.error.set(null);

    this.classificationApi.getLevel(node.docTypeId, node.selections).subscribe({
      next: res => {
        const children = (res?.values ?? []).map(
          v => new TreeNode(v, node.docTypeId, [...node.selections, v], 'value', !!res.finalLevel, res.field)
        );
        node.children.set(children);
        node.loaded.set(true);
        node.loading.set(false);
        onLoaded?.();
      },
      error: err => {
        console.error('Failed to load classification level', err);
        if (this.isDrillDownUnavailable(err)) {
          node.usesSearchFallback.set(true);
          this.selectFileNode(node);
          return;
        }
        node.error.set('CLASSIFICATION.ERRORS.NO_CLASSIFICATION_AVAILABLE');
        node.loading.set(false);
      }
    });
  }

  private loadFiles(node: TreeNode, start: number): void {
    node.loading.set(true);
    node.error.set(null);

    if (node.usesSearchFallback()) {
      this.loadFallbackFiles(node, start);
      return;
    }

    this.classificationApi
      .getDocuments(node.docTypeId, node.selections, start, this.PAGE_SIZE)
      .subscribe({
        next: ({ count, docs }) => {
          const mapped: ClassificationFile[] = docs.map((d: any) => ({
            id: String(d.Y_DOCUMENT_ID),
            fileName: d.Y_FILENAME ?? this.translate.instant('CLASSIFICATION.UNTITLED'),
            docType: node.docTypeId
          }));

          node.files.set(mapped);
          node.total.set(count);
          node.loaded.set(true);
          node.loading.set(false);
        },
        error: err => {
          console.error('Failed to load documents', err);
          if (this.isDrillDownUnavailable(err)) {
            node.usesSearchFallback.set(true);
            this.loadFallbackFiles(node, start);
            return;
          }
          node.error.set('CLASSIFICATION.ERRORS.DOCUMENTS_LOAD_FAILED');
          node.loading.set(false);
        }
      });
  }

  private loadFallbackFiles(node: TreeNode, start: number): void {
    const page = Math.floor(start / this.PAGE_SIZE) + 1;

    this.api.getFullSearch('', page, this.PAGE_SIZE, undefined, undefined, undefined, undefined, undefined, [node.docTypeId])
      .subscribe({
        next: res => {
          const docs = res?.response?.docs ?? res?.docs ?? (Array.isArray(res) ? res : []);
          const count = res?.response?.numFound ?? res?.numFound ?? res?.total ?? docs.length;
          const mapped: ClassificationFile[] = docs.map((doc: any) => ({
            id: String(doc.Y_DOCUMENT_ID ?? doc.id),
            fileName: doc.Y_FILENAME ?? this.translate.instant('CLASSIFICATION.UNTITLED'),
            docType: node.docTypeId
          }));

          node.files.set(mapped);
          node.total.set(count);
          node.loaded.set(true);
          node.loading.set(false);
        },
        error: err => {
          console.error('Failed to load documents with search fallback', err);
          node.error.set('CLASSIFICATION.ERRORS.DOCUMENTS_LOAD_FAILED');
          node.loading.set(false);
        }
      });
  }

  // NOTE: this checks the SERVER's error text, not UI text, so it is NOT translated.
  private isDrillDownUnavailable(err: any): boolean {
    const message = [
      err?.message,
      err?.error?.message,
      typeof err?.error === 'string' ? err.error : ''
    ].join(' ').toLowerCase();

    return message.includes('unable to drill down documents');
  }

  private selectFileNode(node: TreeNode): void {
    const changed = this.selectedFileNode() !== node;
    this.savedPathsOpen.set(false);
    this.selectedFileNode.set(node);
    node.expanded.set(true);

    if (changed) {
      this.currentFilePage.set(1);
      this.activeFile.set(null);
      this.detailTab.set('document');
      this.pdfSrc.set(null);
      this.pdfError.set(null);
    }

    if (changed || !node.loaded()) {
      this.loadFiles(node, 0);
    }
  }

  selectFile(file: ClassificationFile): void {
    this.activeFile.set(file);
    this.detailTab.set('document');
    this.metadataFields.set([]);
    this.documentInfoId.set('—');
    this.metadataError.set(null);
    this.historyEntries.set([]);
    this.historyError.set(null);
    this.metadataLoadedFor = null;
    this.historyLoadedFor = null;
    this.loadDocumentInfoId(file);
    this.loadPdf(file);
  }

  openPreview(file: ClassificationFile): void {
    this.selectFile(file);
    this.previewOpen.set(true);
  }

  closePreview(): void {
    this.previewOpen.set(false);
  }

  setDetailTab(tab: ClassificationDetailTab): void {
    this.detailTab.set(tab);
    const file = this.activeFile();
    if (!file) return;

    if (tab === 'metadata' && this.metadataLoadedFor !== file.id) {
      this.loadMetadata(file);
    }
    if (tab === 'history' && this.historyLoadedFor !== file.id) {
      this.loadHistory(file);
    }
  }

  private loadMetadata(file: ClassificationFile): void {
    const documentId = Number(file.id);
    if (!documentId || Number.isNaN(documentId)) return;

    this.loadingMetadata.set(true);
    this.metadataError.set(null);
    this.api.getDocumentById(documentId).subscribe({
      next: doc => {
        if (!doc) {
          this.metadataFields.set([]);
          this.metadataError.set('MY_BOOKMARK.ERRORS.METADATA_UNAVAILABLE');
          this.loadingMetadata.set(false);
          this.metadataLoadedFor = file.id;
          return;
        }

        const documentTypeId = doc.Y_METADATA_FORM_ID ?? file.docType;
        if (!documentTypeId) {
          this.metadataFields.set([]);
          this.metadataError.set('MY_BOOKMARK.ERRORS.TYPE_METADATA_UNAVAILABLE');
          this.loadingMetadata.set(false);
          this.metadataLoadedFor = file.id;
          return;
        }

        this.api.getMetaDataTypes(String(documentTypeId)).subscribe({
          next: definitions => {
            this.metadataFields.set((definitions ?? []).map(definition => {
              const rawValue = doc[definition.fieldName];
              const value = Array.isArray(rawValue)
                ? rawValue.map(item => String(item ?? '')).filter(Boolean).join(', ')
                : String(rawValue ?? '—');
              return { label: definition.fieldLabel, value: value || '—' };
            }));
            this.loadingMetadata.set(false);
            this.metadataLoadedFor = file.id;
          },
          error: err => {
            console.error('Failed to load document metadata fields', err);
            this.metadataFields.set([]);
            this.metadataError.set('MY_BOOKMARK.ERRORS.METADATA_LOAD_FAILED');
            this.loadingMetadata.set(false);
            this.metadataLoadedFor = file.id;
          }
        });
      },
      error: err => {
        console.error('Failed to load document metadata', err);
        this.metadataFields.set([]);
        this.metadataError.set('MY_BOOKMARK.ERRORS.METADATA_LOAD_FAILED');
        this.loadingMetadata.set(false);
        this.metadataLoadedFor = file.id;
      }
    });
  }

  /** Use the same document-info metadata source as Document Review and My Bookmark. */
  private loadDocumentInfoId(file: ClassificationFile): void {
    const documentId = Number(file.id);
    if (!Number.isSafeInteger(documentId) || documentId <= 0) return;

    this.api.getDocumentInfo(documentId).subscribe({
      next: info => {
        if (this.activeFile()?.id !== file.id) return;
        const value = info?.metadata?.Y_DOCUMENT_ID;
        if (value !== undefined && value !== null && value !== '') {
          this.documentInfoId.set(String(value));
        }
      },
      error: err => console.error('Failed to load document ID from document info', err)
    });
  }

  private loadHistory(file: ClassificationFile): void {
    const documentId = Number(file.id);
    if (!documentId || Number.isNaN(documentId)) return;

    this.loadingHistory.set(true);
    this.historyError.set(null);
    this.api.getHistoryByDocumentIdPPIM(documentId).subscribe({
      next: entries => {
        this.historyEntries.set((entries ?? []).map(entry => ({
          created: entry.created ?? '',
          user: entry.user ?? this.translate.instant('MY_BOOKMARK.HISTORY.UNKNOWN_USER'),
          // a translation key; the template translates it via historyActionLabel(...) | translate
          action: entry.action ?? 'MY_BOOKMARK.HISTORY.ACTIONS.ACTIVITY',
          summary: entry.summary ?? '',
          fields: this.getHistoryFields(entry.entry)
        })));
        this.loadingHistory.set(false);
        this.historyLoadedFor = file.id;
      },
      error: err => {
        console.error('Failed to load document history', err);
        this.historyEntries.set([]);
        this.historyError.set('MY_BOOKMARK.ERRORS.HISTORY_LOAD_FAILED');
        this.loadingHistory.set(false);
        this.historyLoadedFor = file.id;
      }
    });
  }

  private getHistoryFields(rawEntry: unknown): { key: string; value: string }[] {
    if (typeof rawEntry !== 'string' || !rawEntry) return [];
    try {
      const parsed = JSON.parse(rawEntry);
      return Object.entries(parsed).map(([key, value]) => ({ key, value: String(value ?? '') }));
    } catch {
      return [];
    }
  }

  /** Returns a translation KEY for known actions (or the raw action text). Use with the translate pipe. */
  historyActionLabel(action: string): string {
    const keys: Record<string, string> = {
      injestDoc: 'MY_BOOKMARK.HISTORY.ACTIONS.INGESTED',
      updateMetaData: 'MY_BOOKMARK.HISTORY.ACTIONS.UPDATED',
      readDoc: 'MY_BOOKMARK.HISTORY.ACTIONS.READ',
      downloadDoc: 'MY_BOOKMARK.HISTORY.ACTIONS.DOWNLOAD'
    };
    return keys[action] ?? action;
  }

  /*==================================================
  PDF VIEWER
  ==================================================*/
  readonly loadingPdf = signal(false);
  readonly pdfError = signal<string | null>(null);
  readonly pdfSrc = signal<string | null>(null);
  readonly pdfHttpHeaders = signal<Record<string, string>>({});

  readonly zoom = signal<number | 'auto'>('auto');
  readonly currentPage = signal(1);
  readonly totalPages = signal(1);
  readonly rotation = signal<0 | 90 | 180 | 270>(0);
  readonly fitActive = signal(true);

  private loadPdf(file: ClassificationFile): void {
    const documentId = Number(file.id);

    this.pdfSrc.set(null);
    this.pdfError.set(null);
    this.currentPage.set(1);
    this.totalPages.set(1);
    this.zoom.set('auto');
    this.fitActive.set(true);
    this.rotation.set(0);

    if (!documentId || Number.isNaN(documentId)) {
      this.pdfError.set('MY_BOOKMARK.ERRORS.INVALID_DOCUMENT_ID');
      return;
    }

    if (!file.fileName?.toLowerCase().endsWith('.pdf')) {
      this.pdfError.set('MY_BOOKMARK.ERRORS.NOT_A_PDF');
      return;
    }

    this.loadingPdf.set(true);

    this.pdfHttpHeaders.set(this.api.getPdfHttpHeaders());
    this.readViewCounter = 0;
    this.currentDocumentId = documentId;
    this.readViewCounter++;
    if (this.readViewCounter === 1) {
      this.api.logDocumentRead(documentId).subscribe({
        error: err => console.error('Failed to log document read', err)
      });
    }
    this.pdfSrc.set(this.api.getDocumentStreamV2Url(documentId));
  }

  pdfLoaded(event: any): void {
    if (event?.pagesCount) {
      this.totalPages.set(event.pagesCount);
    }
   
    this.loadingPdf.set(false);
  }

  onPageRendered(_event: any): void {
    this.loadingPdf.set(false);
  }

  zoomIn(): void {
    this.fitActive.set(false);
    const current = typeof this.zoom() === 'number' ? (this.zoom() as number) : 100;
    this.zoom.set(Math.min(current + 10, 500));
  }

  zoomOut(): void {
    this.fitActive.set(false);
    const current = typeof this.zoom() === 'number' ? (this.zoom() as number) : 100;
    this.zoom.set(Math.max(current - 10, 20));
  }

  fitWidth(): void {
    this.fitActive.set(true);
    this.zoom.set('auto');
  }

  previousPage(): void {
    if (this.currentPage() > 1) this.currentPage.update(v => v - 1);
  }

  nextPage(): void {
    if (this.currentPage() < this.totalPages()) this.currentPage.update(v => v + 1);
  }

  rotate(): void {
    const next: Record<0 | 90 | 180 | 270, 0 | 90 | 180 | 270> = { 0: 90, 90: 180, 180: 270, 270: 0 };
    this.rotation.set(next[this.rotation()]);
  }

  openInDocumentReview(): void {
    const file = this.activeFile();
    if (!file) return;

    const currentPath = this.router.url.split('?')[0].replace(/^\//, '');
    localStorage.setItem('routefrom', currentPath);

    this.router.navigate(['/document-review'], {
      queryParams: { docId: file.id }
    });
  }

  ngOnDestroy(): void {
    this.pdfSrc.set(null);
  }

  toggleSavedPaths(): void {
    if (this.savedPathsOpen()) {
      this.savedPathsOpen.set(false);
      this.selectedFileNode.set(null);
      this.activeFile.set(null);
      this.detailTab.set('document');
      this.pdfSrc.set(null);
      this.pdfError.set(null);
      return;
    }
    this.savedPathsOpen.set(true);
    this.selectedFileNode.set(null);
    this.currentFilePage.set(1);
    this.activeFile.set(null);
    this.detailTab.set('document');
    this.pdfSrc.set(null);
    this.pdfError.set(null);
  }

}