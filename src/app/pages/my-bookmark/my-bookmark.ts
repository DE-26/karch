import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';
import { ExternalLink, Eye, FileText, LucideAngularModule, Trash2, Plus, Folder, FolderTree, Pencil, Check, X, Bookmark } from 'lucide-angular';
import { BookmarkService } from '../../../service/BookmarkService/bookmark-service';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { TranslateModule } from '@ngx-translate/core';

export interface BookmarkFile {
  id: string;
  fileName: string;
  docType?: string;
}

type DetailTab = 'document' | 'metadata' | 'history';

interface MetadataField {
  label: string;
  value: string;
}

interface HistoryEntry {
  created: string | number;
  user: string;
  action: string;
  summary: string;
  fields: { key: string; value: string }[];
}

type BookmarkEditTarget =
  | { type: 'bookmark'; folder: string }
  | { type: 'subbookmark'; folder: string; subfolder: string };

type BookmarkDeleteTarget =
  | { type: 'bookmark'; name: string }
  | { type: 'subbookmark'; folder: string; name: string };

@Component({
  selector: 'app-my-bookmark',
  standalone: true,
  imports: [CommonModule, NgxExtendedPdfViewerModule, LucideAngularModule, TranslateModule],
  templateUrl: './my-bookmark.html',
  styleUrl: './my-bookmark.scss'
})
export class MyBookmark implements OnInit, OnDestroy {

  private readonly api = inject(CoreApiService);
  private readonly router = inject(Router);
  readonly bookmarkService = inject(BookmarkService);

  readonly Trash2 = Trash2;
  readonly Plus = Plus;
  readonly Folder = Folder;
  readonly FolderTree = FolderTree;
  readonly Pencil = Pencil;
  readonly Check = Check;
  readonly X = X;
  readonly Eye = Eye;
  readonly FileText = FileText;

  // phone / tablet: the preview panel opens as a popup instead of a side panel
  readonly previewOpen = signal(false);
  readonly ExternalLink = ExternalLink;
  readonly Bookmark = Bookmark;

  private readonly PAGE_SIZE = 10;

  /*==================================================
  ADD BOOKMARK / SUBBOOKMARK
  ==================================================*/
  readonly collectionMenuOpen = signal(false);
  readonly collectionDialog = signal<'folder' | 'subfolder' | null>(null);
  readonly folderName = signal('');
  readonly subfolderName = signal('');
  readonly selectedParentFolder = signal('');
  readonly editMode = signal(false);
  readonly editingTarget = signal<BookmarkEditTarget | null>(null);
  readonly editName = signal('');
  readonly editError = signal<string | null>(null);
  readonly pendingDelete = signal<BookmarkDeleteTarget | null>(null);

  readonly collectionFolders = this.bookmarkService.collections;
  readonly userCollections = computed(() => this.collectionFolders().filter(folder => folder.name !== 'Bookmark'));

  /*==================================================
  LEFT PANEL — bookmark folders
  ==================================================*/
  readonly activeCollection = signal<{ folder: string; subfolder?: string }>({ folder: '' });
  readonly expandedBookmarks = signal<Set<string>>(new Set());
  readonly bookmarkPage = signal(1);

  /*==================================================
  RIGHT PANEL — preview / metadata / history
  ==================================================*/
  readonly activeFile = signal<BookmarkFile | null>(null);
  readonly detailTab = signal<DetailTab>('document');
  readonly metadataFields = signal<MetadataField[]>([]);
  readonly documentInfoId = signal('—');
  readonly loadingMetadata = signal(false);
  readonly metadataError = signal<string | null>(null);
  readonly historyEntries = signal<HistoryEntry[]>([]);
  readonly loadingHistory = signal(false);
  readonly historyError = signal<string | null>(null);
  private metadataLoadedFor: string | null = null;
  private historyLoadedFor: string | null = null;

  ngOnInit(): void {
    this.bookmarkService.reload();
  }

  ngOnDestroy(): void {
    this.pdfSrc.set(null);
  }

  /*==================================================
  FOLDER / SUBFOLDER DIALOGS
  ==================================================*/
  toggleCollectionMenu(): void {
    this.collectionMenuOpen.update(open => !open);
  }

  openCollectionDialog(type: 'folder' | 'subfolder'): void {
    this.collectionMenuOpen.set(false);
    this.folderName.set('');
    this.subfolderName.set('');
    this.selectedParentFolder.set('');
    this.collectionDialog.set(type);
  }

  closeCollectionDialog(): void {
    this.collectionDialog.set(null);
  }

  folderNameExists(name = this.folderName()): boolean {
    const normalizedName = name.trim().toLowerCase();
    return !!normalizedName && this.collectionFolders().some(folder => folder.name.trim().toLowerCase() === normalizedName);
  }

  subfolderNameExists(name = this.subfolderName(), parent = this.selectedParentFolder()): boolean {
    const normalizedName = name.trim().toLowerCase();
    const folder = this.collectionFolders().find(collection => collection.name === parent);
    return !!normalizedName && !!folder?.subfolders.some(subfolder => subfolder.name.trim().toLowerCase() === normalizedName);
  }

  createFolder(): void {
    const name = this.folderName().trim();
    if (!name || this.folderNameExists(name)) return;
    this.bookmarkService.createFolder(name);
    this.closeCollectionDialog();
  }

  createSubfolder(): void {
    const name = this.subfolderName().trim();
    const parent = this.selectedParentFolder();
    if (!parent || !name || this.subfolderNameExists(name, parent)) return;
    this.bookmarkService.createSubfolder(parent, name);
    this.closeCollectionDialog();
  }

  toggleEditMode(): void {
    const editing = !this.editMode();
    this.editMode.set(editing);
    if (!editing) this.cancelEdit();
  }

  beginEditBookmark(folder: string, event: Event): void {
    event.stopPropagation();
    this.editingTarget.set({ type: 'bookmark', folder });
    this.editName.set(folder);
    this.editError.set(null);
  }

  beginEditSubbookmark(folder: string, subfolder: string, event: Event): void {
    event.stopPropagation();
    this.editingTarget.set({ type: 'subbookmark', folder, subfolder });
    this.editName.set(subfolder);
    this.editError.set(null);
  }

  cancelEdit(event?: Event): void {
    event?.stopPropagation();
    this.editingTarget.set(null);
    this.editName.set('');
    this.editError.set(null);
  }

  isEditingBookmark(folder: string): boolean {
    const target = this.editingTarget();
    return target?.type === 'bookmark' && target.folder === folder;
  }

  isEditingSubbookmark(folder: string, subfolder: string): boolean {
    const target = this.editingTarget();
    return target?.type === 'subbookmark' && target.folder === folder && target.subfolder === subfolder;
  }

  bookmarkRenameExists(folder: string): boolean {
    const name = this.editName().trim().toLowerCase();
    return !!name && this.userCollections().some(candidate =>
      candidate.name !== folder && candidate.name.trim().toLowerCase() === name
    );
  }

  subbookmarkRenameExists(folder: string, subfolder: string): boolean {
    const name = this.editName().trim().toLowerCase();
    const parent = this.collectionFolders().find(candidate => candidate.name === folder);
    return !!name && !!parent?.subfolders.some(candidate =>
      candidate.name !== subfolder && candidate.name.trim().toLowerCase() === name
    );
  }

  saveBookmarkRename(folder: string, event?: Event): void {
    event?.stopPropagation();
    const name = this.editName().trim();
    if (!name) {
      this.editError.set('MY_BOOKMARK.ERRORS.BOOKMARK_NAME_EMPTY');
      return;
    }
    if (this.bookmarkRenameExists(folder) || !this.bookmarkService.renameFolder(folder, name)) {
      if (name !== folder) this.editError.set('MY_BOOKMARK.ERRORS.BOOKMARK_NAME_EXISTS');
      else this.cancelEdit();
      return;
    }
    if (this.activeCollection().folder === folder) {
      this.activeCollection.update(selected => ({ ...selected, folder: name }));
    }
    if (this.isBookmarkExpanded(folder)) {
      this.expandedBookmarks.update(expanded => {
        const next = new Set(expanded);
        next.delete(folder);
        next.add(name);
        return next;
      });
    }
    this.cancelEdit();
  }

  saveSubbookmarkRename(folder: string, subfolder: string, event?: Event): void {
    event?.stopPropagation();
    const name = this.editName().trim();
    if (!name) {
      this.editError.set('MY_BOOKMARK.ERRORS.SUBBOOKMARK_NAME_EMPTY');
      return;
    }
    if (this.subbookmarkRenameExists(folder, subfolder) ||
        !this.bookmarkService.renameSubfolder(folder, subfolder, name)) {
      if (name !== subfolder) this.editError.set('MY_BOOKMARK.ERRORS.SUBBOOKMARK_NAME_EXISTS');
      else this.cancelEdit();
      return;
    }
    const selected = this.activeCollection();
    if (selected.folder === folder && selected.subfolder === subfolder) {
      this.activeCollection.set({ folder, subfolder: name });
    }
    this.cancelEdit();
  }

  requestDeleteBookmark(name: string, event: Event): void {
    event.stopPropagation();
    this.pendingDelete.set({ type: 'bookmark', name });
  }

  requestDeleteSubbookmark(folder: string, name: string, event: Event): void {
    event.stopPropagation();
    this.pendingDelete.set({ type: 'subbookmark', folder, name });
  }

  cancelDelete(): void {
    this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const target = this.pendingDelete();
    if (!target) return;

    if (target.type === 'bookmark') {
      this.bookmarkService.deleteFolder(target.name);
      this.expandedBookmarks.update(expanded => {
        const next = new Set(expanded);
        next.delete(target.name);
        return next;
      });
      if (this.activeCollection().folder === target.name) {
        this.selectCollection('');
      }
    } else {
      this.bookmarkService.deleteSubfolder(target.folder, target.name);
      const selected = this.activeCollection();
      if (selected.folder === target.folder && selected.subfolder === target.name) {
        this.selectCollection(target.folder);
      }
    }
    this.pendingDelete.set(null);
  }

  /*==================================================
  BOOKMARK SELECTION + LIST
  ==================================================*/
  selectCollection(folder: string, subfolder?: string): void {
    this.activeCollection.set({ folder, subfolder });
    this.bookmarkPage.set(1);
    this.clearPreview();
  }

  isBookmarkExpanded(folder: string): boolean {
    return this.expandedBookmarks().has(folder);
  }

  toggleBookmark(folder: string): void {
    this.selectCollection(folder);
    this.expandedBookmarks.update(expanded => {
      const next = new Set(expanded);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  }

  activeDocuments() {
    const selected = this.activeCollection();
    return this.bookmarkService.documentsIn(selected.folder, selected.subfolder);
  }

  visibleBookmarks() {
    const start = (this.bookmarkPage() - 1) * this.PAGE_SIZE;
    return this.activeDocuments().slice(start, start + this.PAGE_SIZE);
  }

  totalBookmarkPages(): number {
    return Math.max(1, Math.ceil(this.activeDocuments().length / this.PAGE_SIZE));
  }

  goToBookmarkPage(page: number): void {
    if (page < 1 || page > this.totalBookmarkPages() || page === this.bookmarkPage()) return;
    this.bookmarkPage.set(page);
    this.clearPreview();
  }

  removeFromActiveCollection(file: BookmarkFile, event: Event): void {
    event.stopPropagation();
    this.removeFileFromActiveCollection(file);
  }

  removeActiveFileFromBookmark(): void {
    const file = this.activeFile();
    if (file) this.removeFileFromActiveCollection(file);
  }

  private removeFileFromActiveCollection(file: BookmarkFile): void {
    const selected = this.activeCollection();
    this.bookmarkService.removeFromCollection(file.id, selected.folder, selected.subfolder);
    if (this.activeFile()?.id === file.id) this.clearPreview();
    if (this.bookmarkPage() > this.totalBookmarkPages()) {
      this.bookmarkPage.set(this.totalBookmarkPages());
    }
  }

  /*==================================================
  FILE SELECTION + DETAILS
  ==================================================*/
  private clearPreview(): void {
    this.activeFile.set(null);
    this.detailTab.set('document');
    this.pdfSrc.set(null);
    this.pdfError.set(null);
  }

  openPreview(file: BookmarkFile): void {
    this.selectFile(file);
    this.previewOpen.set(true);
  }

  closePreview(): void {
    this.previewOpen.set(false);
  }

  selectFile(file: BookmarkFile): void {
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

  setDetailTab(tab: DetailTab): void {
    this.detailTab.set(tab);
    const file = this.activeFile();
    if (!file) return;

    if (tab === 'metadata' && this.metadataLoadedFor !== file.id) this.loadMetadata(file);
    if (tab === 'history' && this.historyLoadedFor !== file.id) this.loadHistory(file);
  }

  private loadMetadata(file: BookmarkFile): void {
    const documentId = Number(file.id);
    if (!documentId || Number.isNaN(documentId)) return;

    this.loadingMetadata.set(true);
    this.metadataError.set(null);
    // Keep this in sync with Document Review: document metadata comes from
    // getDocumentInfo, whose response wraps the fields in `metadata`.
    this.api.getDocumentInfo(documentId).subscribe({
      next: info => {
        const doc = info?.metadata;
        if (!doc) {
          this.metadataFields.set([]);
          this.metadataError.set('MY_BOOKMARK.ERRORS.METADATA_UNAVAILABLE');
          this.loadingMetadata.set(false);
          this.metadataLoadedFor = file.id;
          return;
        }

        const documentTypeId =doc.Y_METADATA_FORM_ID ??  doc.Y_METADATA_FORM ?? file.docType;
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

  /** Match Document Review: the ID shown to users comes from document-info metadata. */
  private loadDocumentInfoId(file: BookmarkFile): void {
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

  private loadHistory(file: BookmarkFile): void {
    const documentId = Number(file.id);
    if (!documentId || Number.isNaN(documentId)) return;

    this.loadingHistory.set(true);
    this.historyError.set(null);
    this.api.getHistoryByDocumentIdPPIM(documentId).subscribe({
      next: entries => {
        this.historyEntries.set((entries ?? []).map(entry => ({
          created: entry.created ?? '',
          user: entry.user ?? '',
          action: entry.action ?? 'Activity',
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

  historyActionLabel(action: string): string {
    const labels: Record<string, string> = {
      injestDoc: 'MY_BOOKMARK.HISTORY.ACTIONS.INGESTED',
      updateMetaData: 'MY_BOOKMARK.HISTORY.ACTIONS.UPDATED',
      readDoc: 'MY_BOOKMARK.HISTORY.ACTIONS.READ',
      downloadDoc: 'MY_BOOKMARK.HISTORY.ACTIONS.DOWNLOAD',
      Activity: 'MY_BOOKMARK.HISTORY.ACTIONS.ACTIVITY'
    };
    return labels[action] ?? action;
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

  private loadPdf(file: BookmarkFile): void {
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
    this.pdfSrc.set(this.api.getDocumentStreamV2Url(documentId));
  }

  pdfLoaded(event: any): void {
    if (event?.pagesCount) this.totalPages.set(event.pagesCount);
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

    this.router.navigate(['/document-review'], { queryParams: { docId: file.id } });
  }
}
