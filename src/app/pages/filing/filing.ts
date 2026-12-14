import {
  Component,
  computed,
  inject,
  signal,
  OnInit,
  OnDestroy,
  ViewChild,
  ViewChildren,
  ElementRef,
  QueryList,
  effect
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { NgxExtendedPdfViewerComponent, NgxExtendedPdfViewerModule, NgxExtendedPdfViewerService } from 'ngx-extended-pdf-viewer';

import { LucideAngularModule } from 'lucide-angular';
import {
  Hand,
  Type,
  Search,
  Trash2,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Maximize2,
  FileText,
  Download,
  BookOpen,
  Ban,
  Workflow,
  ZoomIn,
} from 'lucide-angular';
import { DocumentNote, DynamicField, StoredDocument } from '../../../models/document.model';
import { DocumentService } from '../../../service/DocumentService/document-service';
import { Router } from '@angular/router';
import { forkJoin, from, map, Observable, of, Subscription, switchMap, catchError, EMPTY, finalize, tap, throwError, firstValueFrom, mergeMap, toArray } from 'rxjs';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { UserService, GetAllPermissionsResponse } from '../../../service/UserService/user.service';
import { formatDocTypeLabel } from '../../shared/utils';
import { BrowseComponent } from '../../layout/browse/browse.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../core/language.service';
import { AppDatePipe } from '../../shared/app-date.pipe';
import { DynamicFieldsService } from '../../../service/DynamicFieldsService/dynamic-fields.service';
import { MentionService, TeamMember } from '../../../service/MentionService/mention-service';
import { NotificationService } from '../../../service/NotificationService/notification-service';

type FileKind = 'pdf' | 'image' | 'video' | 'office' | 'eml' | 'unknown';

type FilingWorkflowType =
  | 'SERIAL_APPROVAL_DYNAMIC'
  | 'PARALLEL_APPROVAL_DYNAMIC';

interface WatcherSubmission {
  id: number | string;
  documentType: string;
  aiIndex: boolean;
}

interface WorkflowGroupOption {
  id: string;
  groupName: string;
  description?: string;
}
const WATCHER_SUBMISSIONS_STORAGE_KEY = 'addContent.watcherSubmissions';


@Component({
  selector: 'app-filing',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    NgxExtendedPdfViewerModule,
    BrowseComponent,
    TranslateModule,
    AppDatePipe
  ],
  templateUrl: './filing.html',
  styleUrl: './filing.scss'
})
export class Filing implements OnInit, OnDestroy {

  readonly Hand = Hand;
  readonly Type = Type;
  readonly Search = Search;
  readonly Trash2 = Trash2;
  readonly ChevronLeft = ChevronLeft;
  readonly ChevronRight = ChevronRight;
  readonly RotateCw = RotateCw;
  readonly Maximize2 = Maximize2;
  readonly FileText = FileText;
  readonly Download = Download;
  readonly BookOpen = BookOpen;
  readonly Ban = Ban;
  readonly Workflow = Workflow;
  readonly ZoomIn = ZoomIn;

  // PDF magnifier settings
  readonly magnifierEnabled = signal(false);
  readonly magnifier = signal<{
    left: number;
    top: number;
    image: string;
    backgroundSize: string;
    backgroundPosition: string;
    highlight: {
      left: number;
      top: number;
      width: number;
      height: number;
    } | null;
  } | null>(null);

  private readonly MAG_WIDTH = 280;
  private readonly MAG_HEIGHT = 180;
  private readonly MAG_ZOOM = 2.5;

  private magnifierCanvas: HTMLCanvasElement | null = null;
  private magnifierImage = '';
  private magnifierCanvasWidth = 0;
  private magnifierCanvasHeight = 0;

  private readonly documentService = inject(DocumentService);
  private readonly coreApiService = inject(CoreApiService);
  private readonly pdfService = inject(NgxExtendedPdfViewerService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly dynamicFieldsSvc = inject(DynamicFieldsService);
  private readonly mentionService = inject(MentionService);
  private readonly userService = inject(UserService);
  private readonly notificationService = inject(NotificationService);
  private readonly translate = inject(TranslateService);
  /** Used by the date pipe in the HTML so dates follow the selected language. */
  readonly lang = inject(LanguageService);

  /** Short helper: returns the text for a translation key in the current language. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }
  readonly officeHtml = signal<SafeHtml | null>(null);
  readonly convertingOffice = signal(false);
  readonly conversionError = signal<string | null>(null);
  readonly allDocuments = signal<StoredDocument[]>([]);
  readonly previewLoading = signal(false);
  readonly pdfLoading = signal(false);


  readonly pdfDocLoaded = signal(false);    
  readonly imageDocLoaded = signal(false);  
  private autoAiIndexPendingId: string | null = null;

  readonly documentReady = computed(() => {
    const doc = this.selected();
    if (!doc) return false;

    switch (this.fileKind()) {
      case 'pdf':
        return this.pdfDocLoaded() && !this.pdfLoading() && !!this.previewSrc();
      case 'image':
        return this.imageDocLoaded() && !this.previewLoading() && !!this.previewSrc();
      case 'office':
        return !!this.previewSrc() && !this.previewLoading();
      default:
        return false;
    }
  });

  readonly canRunAiIndex = computed(() => this.documentReady() && !this.aiIndexing());

  private officeConvertedForId: string | null = null;
  private router = inject(Router);
    // ============================================================
    // FILING DRAFTS - EVERSTORE
    // ============================================================

    // New Everstore key prefix
    private readonly DRAFT_CACHE_PREFIX = 'FILING_DRAFT_';

    // Old localStorage prefix (used only for migration)
    private readonly LEGACY_DRAFT_PREFIX = 'filing_draft_';

    // Keep loaded drafts in memory for synchronous access
    private readonly draftsByDocumentId = new Map<string, any>();
    private readonly draftSaveTimers = new Map<
      string,
      ReturnType<typeof setTimeout>
    >();
    private readonly autoIndexedWatcherDocumentIds = new Set<string>();

    private draftKey(docId: string): string {
      return `${this.LEGACY_DRAFT_PREFIX}${docId}`;
    }

    private draftCacheKey(docId: string): string {
      return `${this.DRAFT_CACHE_PREFIX}${docId}`;
    }

  readonly emlData = signal<{
    from: string;
    to: string;
    subject: string;
    date: string;
    html: SafeHtml | null;
    text: string;
    attachments: { filename: string; size: number }[];
  } | null>(null);
  readonly emlError = signal<string | null>(null);
  readonly loadingEml = signal(false);
  private emlLoadedForId: string | null = null;

  /*==================================================
  PANEL WIDTHS
  ==================================================*/

  private readonly MIN_QUEUE = 250;
  private readonly MAX_QUEUE = 600;
  private readonly MIN_META = 300;
  private readonly MAX_META = 600;

  @ViewChild('filingPage')
  filingPage?: ElementRef<HTMLDivElement>;

  @ViewChild('commentInput')
  commentInputRef?: ElementRef<HTMLTextAreaElement>;

  @ViewChildren('metadataField')
  metadataFields?: QueryList<ElementRef<HTMLInputElement>>;

  queueWidth = signal(320);
  metadataWidth = signal(380);
  resizing = signal<'left' | 'right' | null>(null);

  // phone only: one panel at a time (Queue / Preview / Metadata)
  mobileTab = signal<'queue' | 'preview' | 'metadata'>('queue');
  /*==================================================
  DOCUMENTS
  ==================================================*/

  zoom = signal<number | 'auto'>('auto');
  currentPage = signal(1);
  totalPages = signal(1);
  rotation = signal<0 | 90 | 180 | 270>(0);

  readonly searchText = signal('');


  readonly visibleDynamicFields = computed(() => this.dynamicFields());

  readonly filteredDocuments = computed(() => {
    const search = this.searchText().trim().toLowerCase();

    if (!search) {
      return this.allDocuments();
    }

    return this.allDocuments().filter(doc =>
      doc.name.toLowerCase().includes(search)
    );
  });

  selected = signal<StoredDocument | null>(null);


  private isAIIndexing = false;
  readonly aiIndexRequested = signal(false);


  constructor() {
    effect(() => {
      const docs = this.allDocuments();
      const typeIds = new Set(
        docs.map(d => d.documentTypeId).filter((id): id is number => !!id)
      );
      typeIds.forEach(id => this.ensureFieldsLoadedForHealth(id));
    });

    effect(() => {
      const doc = this.selected();
      const kind = this.fileKind();

    
      if (
        doc &&
        this.autoAiIndexPendingId === doc.id &&
        this.canRunAiIndex()
      ) {
        this.autoAiIndexPendingId = null;
        setTimeout(() => this.runAiIndex());
      }

      if (doc && kind === 'office') {
        this.renderOfficePreview(doc.id);
      } else if (doc && kind === 'eml') {
        this.renderEmlPreview(doc.id);
      } else if (doc && kind === 'image') {
        const src = this.previewSrc();
        if (src) {
          this.runOcrIfNeeded(doc.id, src);
        }
      } else {
        this.clearOfficePreview();
        this.clearEmlPreview();
      }
    });
  }

  /*==================================================
  INIT
  ==================================================*/

  ngOnInit(): void {

   this.coreApiService.getFeature().subscribe({
    next: (res) => {
      this.WORKFLOW =
        typeof res?.WORKFLOW === 'boolean'
          ? res.WORKFLOW
          : String(res?.WORKFLOW).toLowerCase() === 'true';

      this.AI_CLASSIFICATION =
        typeof res?.AI_CLASSIFICATION === 'boolean'
          ? res.AI_CLASSIFICATION
          : String(res?.AI_CLASSIFICATION).toLowerCase() === 'true';

      console.log('[Filing] WORKFLOW:', this.WORKFLOW);
      console.log('[Filing] AI_CLASSIFICATION:', this.AI_CLASSIFICATION);

      this.GROQ_INDEXING =
        typeof res?.GROQ_INDEXING === 'boolean'
          ? res.GROQ_INDEXING
          : String(res?.GROQ_INDEXING).toLowerCase() === 'true';

      console.log('[Filing] GROQ_INDEXING:', this.GROQ_INDEXING);
      if (!this.WORKFLOW) {
        this.workflowCreatorOpen.set(false);
        this.workflowApprovers.set([]);
        this.workflowApproverText.set('');
        this.workflowMentionQuery.set(null);
      }
    },

    error: (err) => {
      console.error(
        '[Filing] Failed to load feature configuration:',
        err
      );

      this.WORKFLOW = false;
      this.AI_CLASSIFICATION = false;
      this.GROQ_INDEXING = false;
    }
  });
    // Filing can be opened directly, bypassing the login page that normally
    // preloads this directory for Document Review's @mention control.
    void this.mentionService.ensureMembersLoaded();

  const documentTypes$ = this.documentService.docTypes().length
    ? of(this.docTypes())
    : this.documentService.loadDocumentTypes().pipe(
        map(types =>
          (types ?? []).filter(type => {
            const permissions = String(type.permissions ?? '')
              .split(/\s+/)
              .filter(Boolean);

            return permissions.includes('CREATE_DOC');
          })
        )
      );

    forkJoin({
      docs: this.documentService.loadPendingDocuments(),
      documentTypes: documentTypes$
    }).subscribe({
      next: ({ docs, documentTypes }) => {

        const withWatcherTypes = this.applyWatcherDocumentTypes(
          docs,
          documentTypes
        );

        withWatcherTypes.forEach(doc =>
          this.documentService.updateDocument(doc)
        );

        // Load all document drafts from Everstore before displaying the queue.
        this.loadDraftsForDocuments(withWatcherTypes).subscribe({
          next: (withDrafts) => {

            this.allDocuments.set(withDrafts);

            console.log(
              '[Filing] Everstore drafts loaded:',
              this.draftsByDocumentId.size
            );

            if (withDrafts.length) {
              const autoIndexDocument = this.findAutoIndexDocument(withDrafts);

              this.select(autoIndexDocument ?? withDrafts[0]);

              if (autoIndexDocument) {
                this.autoIndexedWatcherDocumentIds.add(autoIndexDocument.id);
                this.autoAiIndexPendingId = autoIndexDocument.id;
              }
            }
          },
          error: (err) => {
            console.error('[Filing] Failed to load Everstore drafts:', err);
          }
        });
      },
      error: (err) => {
        console.error('Failed to load pending documents', err);
      }
    });
  }

  /**
   * Restores the selected document type for files submitted by a filesystem
   * watcher. Both AI and manual watcher submissions retain their saved type;
   * only AI submissions are automatically indexed afterwards.
   */
  private applyWatcherDocumentTypes(docs: StoredDocument[], documentTypes: { id: number; name: string }[]): StoredDocument[] {
    const submissions = this.getWatcherSubmissions();
    const submissionsById = new Map(
      submissions
        .map(submission => [String(submission.id), submission]),
    );
    const typesByName = new Map(
      documentTypes.map(type => [type.name.trim().toLocaleLowerCase(), type]),
    );

    return docs.map(doc => {
      const submission = submissionsById.get(String(doc.id));
      if (!submission) {
        return doc;
      }

      const type = typesByName.get(submission.documentType.trim().toLocaleLowerCase());
      if (!type) {
        console.warn('[Filesystem Watcher] Saved document type was not found', submission.documentType);
        return doc;
      }

      return {
        ...doc,
        documentTypeId: type.id,
        documentType: type.name
      };
    });
  }

  private getWatcherSubmissions(): WatcherSubmission[] {
    try {
      const raw = localStorage.getItem(WATCHER_SUBMISSIONS_STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];

      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed.filter((submission): submission is WatcherSubmission =>
        typeof submission === 'object' &&
        submission !== null &&
        ('id' in submission) &&
        typeof submission.documentType === 'string' &&
        typeof submission.aiIndex === 'boolean',
      );
    } catch (err) {
      console.error('[Filesystem Watcher] Failed to read submission metadata', err);
      return [];
    }
  }

  private findAutoIndexDocument(docs: StoredDocument[]): StoredDocument | undefined {
    const autoIndexIds = new Set(
      this.getWatcherSubmissions()
        .filter(submission => submission.aiIndex)
        .map(submission => String(submission.id)),
    );

    return docs.find(doc =>
      autoIndexIds.has(String(doc.id)) &&
      !this.autoIndexedWatcherDocumentIds.has(doc.id),
    );
  }

  ngOnDestroy(): void {
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseup', this.stopResize);
    this.aiIndexSubscription?.unsubscribe();
    this.previewSubscription?.unsubscribe();

    if (this.currentBlobUrl) {
      URL.revokeObjectURL(this.currentBlobUrl);
    }
  }

  /*==================================================
  RESIZE PANELS (left = queue, right = metadata)
  ==================================================*/
  startResize(event: MouseEvent, panel: 'left' | 'right'): void {
    event.preventDefault();
    this.resizing.set(panel);

    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mouseup', this.stopResize);
    document.body.classList.add('resizing');
  }

  onMouseMove = (event: MouseEvent): void => {
    if (!this.resizing || !this.filingPage) {
      return;
    }

    const rect = this.filingPage.nativeElement.getBoundingClientRect();

    if (this.resizing() === 'left') {
      const newWidth = event.clientX - rect.left;
      this.queueWidth.set(Math.max(this.MIN_QUEUE, Math.min(this.MAX_QUEUE, newWidth)));
    } else {
      const newWidth = rect.right - event.clientX;
      this.metadataWidth.set(Math.max(this.MIN_META, Math.min(this.MAX_META, newWidth)));
    }
  };



  stopResize = (): void => {
    document.body.classList.remove('resizing');
    this.resizing.set(null);

    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseup', this.stopResize);
  };

  /*==================================================
  DOCUMENT OPERATIONS
  ==================================================*/
  private previewSubscription?: Subscription;
select(doc: StoredDocument): void {
  this.selected.set(doc);
  this.resetWorkflowSelection();
 
  const draft = this.loadDraft(doc.id) as (Partial<StoredDocument> & {
    workflowType?: FilingWorkflowType;
    workflowApprovers?: TeamMember[];
  }) | null;
  if (this.documentService.canStartWorkflow(doc.documentTypeId)) {
    if (draft?.workflowType) {
      this.workflowType.set(draft.workflowType);
    }
    if (Array.isArray(draft?.workflowApprovers)) {
      this.workflowApprovers.set(draft.workflowApprovers);
    }
  }
 
  // Load users who have READ_DOC access for this document type
  // immediately when the document is selected.
  // if (this.WORKFLOW && doc.documentTypeId && doc.documentType) {
  //   this.workflowApproverPermissions.set(null);
  //   this.workflowApproverPermissionsLoading.set(true);
 
  //   void this.loadWorkflowApproverPermissions();
  // }
 
  this.currentPage.set(1);
    this.totalPages.set(0);
    this.zoom.set('auto');
    this.rotation.set(0);
    this.fitActive.set(true);
    this.handToolActive.set(false);
    this.isSearchOpen.set(false);
    this.searchQuery.set('');
 
    this.pdfDocLoaded.set(false);
    this.imageDocLoaded.set(false);
 
    this.previewSrcSignal.set(null);
 
    this.loadFieldsForSelectedDoc(doc);
 
    // pazhaya in-flight request-ah cancel pannunga
    this.previewSubscription?.unsubscribe();
 
    const isPdf = doc.name.toLowerCase().endsWith('.pdf');
 
    if (isPdf) {
      // Give the viewer the streaming URL directly instead of waiting for the
      // whole file to download as a Blob. PDF.js will request byte ranges
      // from the backend itself, so page 1 shows immediately while the rest
      // of the document keeps loading in the background.
      this.previewLoading.set(false);
      this.pdfLoading.set(true);
      this.currentBlobDocId = doc.id;
      this.previewSrcSignal.set(this.documentService.getPdfStreamUrlForFiling(doc.id));
      return;
    }
 
    // Non-PDF preview types (image/video/office/eml) still need the full
    // Blob, so this path is unchanged.
    this.previewLoading.set(true);
    this.previewSubscription = this.documentService.ensureBlobLoaded(doc.id).subscribe({
      next: () => {
        this.previewLoading.set(false);
        this.refreshPreviewUrl(doc.id);
      },
      error: (err) => {
        console.error('Failed to stream document', err);
        this.previewLoading.set(false);
      }
    });
  }

  private readonly previewSrcSignal = signal<string | null>(null);
  readonly previewSrc = this.previewSrcSignal.asReadonly();

  // Auth header PDF.js attaches to its own byte-range requests against
  // getPendingDocumentStream, since ngx-extended-pdf-viewer bypasses
  // HttpClient (and its interceptors) for those requests.
  readonly pdfHttpHeaders = computed(() => ({
    Authorization: `Bearer ${this.coreApiService.getToken()}`
  }));

  private refreshPreviewUrl(id: string): void {
    const url = this.documentService.getPreviewUrlForFiling(id);
    this.currentBlobDocId = id;
    this.previewSrcSignal.set(url);
  }
  private async renderOfficePreview(id: string): Promise<void> {
    if (this.officeConvertedForId === id && (this.officeHtml() || this.convertingOffice())) {
      return; // already done / in progress for this doc
    }

    this.clearOfficePreview();
    this.officeConvertedForId = id;
    this.convertingOffice.set(true);

    const doc = this.selected();
    const ext = this.getExtension(doc);
    const blob = this.documentService.getFileBlobForFiling(id);

    if (!blob) {
      this.conversionError.set(this.t('FILING.ERRORS.FILE_NOT_IN_MEMORY'));
      this.convertingOffice.set(false);
      return;
    }

    try {
      const arrayBuffer = await blob.arrayBuffer();

      if (ext === 'doc' || ext === 'docx') {
        const mammoth = await import('mammoth');
        const result = await mammoth.convertToHtml({ arrayBuffer });

        if (this.officeConvertedForId !== id) return; // user switched docs mid-convert
        this.officeHtml.set(this.sanitizer.bypassSecurityTrustHtml(result.value));

      } else if (ext === 'xls' || ext === 'xlsx') {
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(arrayBuffer, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const html = XLSX.utils.sheet_to_html(workbook.Sheets[firstSheetName]);

        if (this.officeConvertedForId !== id) return;
        this.officeHtml.set(this.sanitizer.bypassSecurityTrustHtml(html));

      } else {
        // ppt / pptx — no reliable client-side renderer
        this.conversionError.set(this.t('FILING.ERRORS.PREVIEW_NOT_SUPPORTED'));
      }
    } catch (err) {
      console.error('Client-side preview render failed', err);
      if (this.officeConvertedForId === id) {
        this.conversionError.set(this.t('FILING.ERRORS.PREVIEW_RENDER_FAILED'));
      }
    } finally {
      if (this.officeConvertedForId === id) {
        this.convertingOffice.set(false);
      }
    }
  }
  private getAttachmentSize(content: string | ArrayBuffer | Uint8Array | undefined): number {
    if (!content) {
      return 0;
    }
    if (typeof content === 'string') {
      return content.length; // rough byte estimate for string content
    }
    if (content instanceof Uint8Array) {
      return content.byteLength;
    }
    if (content instanceof ArrayBuffer) {
      return content.byteLength;
    }
    return 0;
  }

  private async renderEmlPreview(id: string): Promise<void> {
    if (this.emlLoadedForId === id && (this.emlData() || this.loadingEml())) {
      return;
    }

    this.clearEmlPreview();
    this.emlLoadedForId = id;
    this.loadingEml.set(true);

    const blob = this.documentService.getFileBlobForFiling(id);
    if (!blob) {
      this.emlError.set(this.t('FILING.ERRORS.FILE_NOT_IN_MEMORY'));
      this.loadingEml.set(false);
      return;
    }

    try {
      const PostalMime = (await import('postal-mime')).default;
      const parser = new PostalMime();
      const arrayBuffer = await blob.arrayBuffer();
      const email = await parser.parse(arrayBuffer);

      if (this.emlLoadedForId !== id) return; // switched docs mid-parse

      this.emlData.set({
        from: email.from?.address ? `${email.from.name || ''} <${email.from.address}>` : this.t('FILING.PREVIEW.UNKNOWN_SENDER'),
        to: (email.to || []).map(t => t.address).join(', '),
        subject: email.subject || this.t('FILING.PREVIEW.NO_SUBJECT'),
        date: email.date || '',
        html: email.html ? this.sanitizer.bypassSecurityTrustHtml(email.html) : null,
        text: email.text || '',
        attachments: (email.attachments || []).map(a => ({
          filename: a.filename || this.t('FILING.PREVIEW.ATTACHMENT'),
          size: this.getAttachmentSize(a.content)
        }))
      });
    } catch (err) {
      console.error('EML parse failed', err);
      if (this.emlLoadedForId === id) {
        this.emlError.set(this.t('FILING.ERRORS.EMAIL_PARSE_FAILED'));
      }
    } finally {
      if (this.emlLoadedForId === id) {
        this.loadingEml.set(false);
      }
    }
  }

  private clearEmlPreview(): void {
    this.emlData.set(null);
    this.emlError.set(null);
    this.loadingEml.set(false);
    this.emlLoadedForId = null;
  }


  private clearOfficePreview(): void {
    this.officeHtml.set(null);
    this.convertingOffice.set(false);
    this.conversionError.set(null);
    this.officeConvertedForId = null;
  }

  refresh(): void {
    const currentId = this.selected()?.id;

    const docs = this.documentService.getPendingDocumentsForFiling();
    // Pending documents are loaded newest-first. Keep that order on refresh
    // so recently uploaded files remain at the top of Records to File.
    const withDrafts = this.applyDraftsToDocs(docs);

    this.allDocuments.set(withDrafts);

    if (!withDrafts.length) {
      this.selected.set(null);
      return;
    }

    const selectedDoc = withDrafts.find(d => d.id === currentId);

    if (selectedDoc) {
      this.selected.set(selectedDoc);
      this.loadFieldsForSelectedDoc(selectedDoc);
    } else {
      this.select(withDrafts[0]);
    }
  }
  removeDocument(doc: StoredDocument, event: MouseEvent): void {
    event.stopPropagation();
    this.coreApiService.deletePending(doc.id).subscribe({
      next: () => {
        this.documentService.removeDocumentForFiling(doc.id);
        this.clearDraft(doc.id);
        this.refresh();
      },
      error: (err) => console.error('Failed to delete pending document', err)
    });
  }

  previousDocument(): void {
    const docs = this.filteredDocuments();
    const index = docs.findIndex(d => d.id === this.selected()?.id);

    if (index > 0) {
      this.selected.set(docs[index - 1]);
    }
  }

  nextDocument(): void {
    const docs = this.filteredDocuments();
    const index = docs.findIndex(d => d.id === this.selected()?.id);

    if (index < docs.length - 1) {
      this.selected.set(docs[index + 1]);
    }
  }

  /*==================================================
  FILE TYPE DETECTION
  ==================================================*/

  private static readonly IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'tiff', 'tif'];
  private static readonly VIDEO_EXT = ['mp4', 'webm', 'mov', 'avi', 'mkv', 'm4v'];
  private static readonly OFFICE_EXT = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
  private static readonly EMAIL_EXT = ['eml', 'msg'];

  private getExtension(doc: StoredDocument | null): string {
    if (!doc?.name) {
      return '';
    }
    const name = doc.name.toLowerCase();
    const dotIndex = name.lastIndexOf('.');
    return dotIndex >= 0 ? name.substring(dotIndex + 1) : '';
  }

  readonly fileKind = computed<FileKind>(() => {
    const doc = this.selected();
    if (!doc) {
      return 'unknown';
    }

    const ext = this.getExtension(doc);

    if (ext === 'pdf') return 'pdf';
    if (Filing.IMAGE_EXT.includes(ext)) return 'image';
    if (Filing.VIDEO_EXT.includes(ext)) return 'video';
    if (Filing.OFFICE_EXT.includes(ext)) return 'office';
    if (Filing.EMAIL_EXT.includes(ext)) return 'eml';
    return 'unknown';
  });

  readonly fileKindLabel = computed(() => {
    switch (this.fileKind()) {
      case 'office': return 'This file type';
      case 'eml': return 'This email';
      default: return 'This file';
    }
  });

  /*==================================================
  PREVIEW SRC (works for pdf / image / video / office / eml — all are blob urls)
  ==================================================*/

  private currentBlobUrl: string | null = null;
  private currentBlobDocId: string | null = null;



  /*==================================================
  CURSOR TOOL — Scroll (hand) vs Select text
  ==================================================*/

  readonly handToolActive = signal(false);

  setHandTool(active: boolean): void {
    this.handToolActive.set(active);
  }

  /*==================================================
  ZOOM / PAGE / ROTATE
  ==================================================*/
  private suppressPageSync = false;

  onPdfPageChange(page: number): void {
    // viewer tells us the page changed (scroll or internal nav) — reflect it back
    if (page && page !== this.currentPage()) {
      this.suppressPageSync = true;
      this.currentPage.set(page);
      // release on next tick so our own [page] push doesn't get treated as a loop
      setTimeout(() => (this.suppressPageSync = false));
    }
  }

  onPdfZoomChange(z: number): void {
    if (typeof z === 'number' && z !== this.zoom()) {
      this.zoom.set(z);
    }
  }

  readonly fitActive = signal(true);

  zoomIn(): void {
    this.fitActive.set(false);
    const current = typeof this.zoom() === 'number' ? (this.zoom() as number) : 100;
    this.zoom.set(Math.min(current + 25, 1000));   // was 500, now 1000
  }

  zoomOut(): void {
    this.fitActive.set(false);
    const current = typeof this.zoom() === 'number' ? (this.zoom() as number) : 100;
    this.zoom.set(Math.max(current - 25, 10));
  }

  previousPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.update(v => v - 1);
    }
  }

  // nextPage(): void {
  //   if (this.currentPage() < this.totalPages()) {
  //     this.currentPage.update(v => v + 1);
  //   }
  // }

  // goToPage(event: Event): void {
  //   const value = Number((event.target as HTMLInputElement).value);
  //   if (!Number.isNaN(value) && value >= 1 && value <= this.totalPages()) {
  //     this.currentPage.set(value);
  //   }
  // }

  nextPage(): void {
    const total = this.totalPages();
    if (total === 0 || this.currentPage() < total) {
      this.currentPage.update(v => v + 1);
    }
  }

  goToPage(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    const total = this.totalPages();
    if (!Number.isNaN(value) && value >= 1 && (total === 0 || value <= total)) {
      this.currentPage.set(value);
    }
  }

  rotate(): void {
    const nextRotation: Record<0 | 90 | 180 | 270, 0 | 90 | 180 | 270> = {
      0: 90,
      90: 180,
      180: 270,
      270: 0
    };

    this.rotation.set(nextRotation[this.rotation()]);
  }

  fitWidth(): void {
    this.fitActive.set(true);
    this.zoom.set('auto');
  }


  @ViewChild(NgxExtendedPdfViewerComponent) pdfViewer: any;
  // pdfLoaded(event: any): void {
  //   if (event?.pagesCount) {
  //     this.totalPages.set(event.pagesCount);
  //   }
  //   this.pdfLoading.set(false);
  // }

  pdfLoaded(event: any): void {
      if (event?.pagesCount) {
        this.totalPages.set(event.pagesCount);
        if (this.currentPage() > event.pagesCount) {
          this.currentPage.set(event.pagesCount);
        }
      }
      this.pdfDocLoaded.set(true);
      this.pdfLoading.set(false);
    }

  // Fires each time a page actually finishes painting to the canvas — this
  // can happen BEFORE pdfLoaded, which waits on the full xref/metadata read
  // (an extra round trip under range-requests). Clearing the spinner here
  // means the overlay disappears the instant the page the user is looking
  // at is actually visible, instead of waiting on metadata they don't need yet.
  onPageRendered(event: any): void {
    if (event?.pageNumber === this.currentPage()) {
      this.pdfLoading.set(false);
    }
  }

  /*==================================================
  IMAGE PREVIEW STYLE (zoom + rotation for <img>)
  ==================================================*/

  readonly imageStyle = computed(() => {
    const z = this.zoom();
    const widthPct = z === 'auto' ? 100 : (z as number);
    return {
      width: `${widthPct}%`,
      maxWidth: 'none',
      height: 'auto',
      transform: `rotate(${this.rotation()}deg)`,
      transformOrigin: 'center center',
      transition: 'width 0.15s ease, transform 0.15s ease'
    };
  });

  /*==================================================
  SEARCH (real PDF find, not a stub)
  ==================================================*/

  readonly isSearchOpen = signal(false);
  readonly searchQuery = signal('');

  toggleSearch(): void {
    if (this.isSearchOpen()) {
      this.closeSearch();
    } else {
      this.isSearchOpen.set(true);
    }
  }

  performSearch(): void {
    const query = this.searchQuery().trim();
    if (!query) {
      return;
    }
    this.pdfService.find(query);
  }

  closeSearch(): void {
    this.pdfService.find('');
    this.isSearchOpen.set(false);
    this.searchQuery.set('');
  }

  /*==================================================
  DYNAMIC METADATA FIELDS
  ==================================================*/

  readonly docTypes = computed(() => {
    return this.documentService.docTypes().filter(type => {
      const permissions = String(type.permissions ?? '')
        .split(/\s+/)
        .filter(Boolean);

      return permissions.includes('CREATE_DOC');
    });
  });
  readonly activeField = signal<string | null>(null);
  readonly newCommentText = signal('');
  readonly dynamicFields = signal<DynamicField[]>([]);
  readonly loadingFields = signal(false);
  readonly activeFieldLabel = computed(() => {
    const fieldName = this.activeField();
    const field = this.dynamicFields().find(item => item.fieldName === fieldName);
    return field?.label ?? this.dynamicFields()[0]?.label ?? '';
  });

  readonly SCAN_ON_DEMAND_TYPE = 'Scan On Demand';

  readonly isScanOnDemandType = computed(() => {
    const doc = this.selected();
    if (!doc?.documentType) {
      return false;
    }
    return formatDocTypeLabel(doc.documentType) === this.SCAN_ON_DEMAND_TYPE;
  });

  private loadFields(typeId: number): void {
    this.loadingFields.set(true);
    this.documentService.loadFieldsForType(typeId).subscribe({
      next: (fields) => {
        console.log('RAW fields from API:', fields);
        const legalHold = fields.find(f => f.fieldName === 'SD_Legal_Hold');
        console.log('Legal Hold field object:', legalHold);
        this.dynamicFields.set(fields);
        this.fieldsCacheForHealth.set(typeId, fields);
        this.loadingFields.set(false);
        this.seedCheckboxDefaults(fields);
        this.focusFirstMetadataField();
      },
      error: (err) => {
        console.error('Failed to load fields', err);
        this.dynamicFields.set([]);
        this.loadingFields.set(false);
      }
    });
  }

  private focusFirstMetadataField(): void {
    setTimeout(() => {
      const firstFieldName = this.dynamicFields()[0]?.fieldName ?? null;
      this.activeField.set(firstFieldName);
      this.targetField.set(firstFieldName);

      const firstField = this.metadataFields?.first;
      if (!firstField) {
        return;
      }

      firstField.nativeElement.focus();
    });
  }

  private seedCheckboxDefaults(fields: DynamicField[]): void {
    const doc = this.selected();
    if (!doc) return;

    const seeded = this.dynamicFieldsSvc.seedValues(fields, doc.fieldValues);
    const updated: StoredDocument = { ...doc, fieldValues: { ...doc.fieldValues, ...seeded } };
    this.documentService.updateDocument(updated);
    this.selected.set(updated);
    this.validateAllFields(updated);
    this.syncDocIntoQueue(updated);
    this.saveDraft(updated);
  }
onDocTypeChange(typeId: number): void {
  const doc = this.selected();
 
  if (!doc) {
    return;
  }
 
  const type = this.docTypes().find(t => t.id === typeId);
 
  if (!type) {
    console.warn(
      `User does not have CREATE_DOC permission for document type: ${typeId}`
    );
    return;
  }
 
  const updated: StoredDocument = {
    ...doc,
    documentTypeId: typeId,
    documentType: type.name,
    fieldValues: {}
  };
 
  this.documentService.updateDocument(updated);
  this.selected.set(updated);
  this.syncDocIntoQueue(updated);
  this.saveDraft(updated);
  this.workflowApproverPermissions.set(null);
  this.workflowApproverPermissionsLoading.set(false);
  this.workflowApprovers.set([]);
 
  if (!this.documentService.canStartWorkflow(typeId)) {
    // The newly chosen type has no START_WORKFLOW permission: close the creator.
    this.workflowCreatorOpen.set(false);
  } else if (this.WORKFLOW && this.workflowCreatorOpen()) {
    this.workflowApproverPermissionsLoading.set(true);
    void this.loadWorkflowApproverPermissions();
  }
  this.fieldErrors.set({});
  this.badDateFields.clear();
  this.invalidLookupFields.clear();
  this.refresh();
  this.loadFields(typeId);
}

  readonly isValid = computed(() => {
    const doc = this.selected();
    if (!doc?.documentTypeId) {
      return false;
    }

    const requiredOk = this.dynamicFields()
      .filter(f => f.required)
      .every(f => {
        const val = doc.fieldValues?.[f.fieldName];
        return val !== undefined && val !== null && val !== '';
      });

    // const requiredFieldNames = new Set(
    //   this.dynamicFields().filter(field => field.required).map(field => field.fieldName)
    // );
    // const noRequiredErrors = Object.keys(this.fieldErrors())
    //   .every(fieldName => !requiredFieldNames.has(fieldName));

    // return requiredOk && noRequiredErrors;
    const noErrors = Object.keys(this.fieldErrors()).length === 0;

    return requiredOk && noErrors;
  });

  getFieldValue(fieldName: string): any {
    return this.selected()?.fieldValues?.[fieldName] ?? '';
  }

  setFieldValue(fieldName: string, value: any): void {
    const doc = this.selected();
    if (!doc) {
      return;
    }

    const updated: StoredDocument = {
      ...doc,
      fieldValues: { ...doc.fieldValues, [fieldName]: value }
    };

    this.documentService.updateDocument(updated);
    this.selected.set(updated);
    this.validateAllFields(updated);
    this.syncDocIntoQueue(updated);
    this.saveDraft(updated);
  }
  /*==================================================
  CHECKBOX / TOGGLE FIELDS (MDM rule type: 'checkbox')
  ==================================================*/

  isCheckboxOn(field: DynamicField): boolean {
    return this.dynamicFieldsSvc.isCheckboxOn(field, this.getFieldValue(field.fieldName));
  }

  toggleCheckboxField(field: DynamicField): void {
    const next = this.dynamicFieldsSvc.nextCheckboxValue(field, this.getFieldValue(field.fieldName));
    this.setFieldValue(field.fieldName, next);
  }

  readonly completedFieldsCount = computed(() => {
    const doc = this.selected();
    if (!doc) return 0;
    return this.visibleDynamicFields().filter(f => {
      const val = doc.fieldValues?.[f.fieldName];
      return val !== undefined && val !== null && val !== '';
    }).length;
  });

  private syncDocIntoQueue(updated: StoredDocument): void {
    this.allDocuments.update(docs =>
      docs.map(d => d.id === updated.id ? updated : d)
    );
  }
  /*==================================================
 RETENTION CODE / RETENTION PERIOD / LEGAL HOLD
 (hardcoded fields — always shown once a document type is selected)
 ==================================================*/

  readonly RETENTION_CODE_FIELD = 'SD_Retention_Code';
  readonly RETENTION_PERIOD_FIELD = 'SD_Retention_Period';
  get retentionCodeValue(): string {
    return this.getFieldValue(this.RETENTION_CODE_FIELD);
  }

  get retentionPeriodValue(): string {
    return this.getFieldValue(this.RETENTION_PERIOD_FIELD);
  }

  readonly retentionCodeDropdownOpen = signal(false);
  private retentionCodeJustSelected = false;

/*==================================================
WORKFLOW
==================================================*/
WORKFLOW = false;
AI_CLASSIFICATION = false;
GROQ_INDEXING = false;

readonly workflowCreatorOpen = signal(false);
readonly workflowType = signal<FilingWorkflowType>('SERIAL_APPROVAL_DYNAMIC');
readonly workflowApproverText = signal('');
readonly workflowApprovers = signal<TeamMember[]>([]);
// Approver selection source
readonly workflowApproverSource = signal<'USER' | 'GROUP'>('USER');

// Workflow groups
readonly workflowGroups = signal<WorkflowGroupOption[]>([]);
readonly workflowGroupsLoading = signal(false);
readonly workflowGroupSearch = signal('');
readonly selectedWorkflowGroupId = signal('');

// Group member loading
readonly workflowGroupMembersLoading = signal(false);
readonly workflowGroupMessage = signal<string | null>(null);
readonly workflowApproverPermissions = signal<Set<string> | null>(null);
readonly workflowApproverPermissionsLoading = signal(false);
readonly workflowMentionQuery = signal<string | null>(null);
readonly workflowMentionActiveIndex = signal(0);
readonly workflowCreateError = signal<string | null>(null);
private readonly workflowReadableUsersByType = new Map<number, Set<string>>();
private workflowPermissionRequestId = 0;

readonly workflowConfigured = computed(() => this.workflowApprovers().length >= 1);

readonly workflowMentionResults = computed<TeamMember[]>(() => {
  const query = this.workflowMentionQuery();
  const readableUsers = this.workflowApproverPermissions();
  if (query === null || !readableUsers) return [];

  const selectedIds = new Set(this.workflowApprovers().map(member => String(member.id)));
  return this.mentionService.searchMembers(query).filter(member =>
    readableUsers.has(String(member.id)) && !selectedIds.has(String(member.id))
  );
});
readonly filteredWorkflowGroups = computed(() => {
  const search = this.workflowGroupSearch().trim().toLowerCase();

  if (!search) {
    return this.workflowGroups();
  }

  return this.workflowGroups().filter(group =>
    group.groupName.toLowerCase().includes(search) ||
    (group.description ?? '').toLowerCase().includes(search)
  );
});
private normalizeDocumentTypePermission(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return normalized === 'default_form' ? 'default' : normalized;
}

private hasReadPermission(response: GetAllPermissionsResponse | null, documentTypeName: string): boolean {
  const requested = this.normalizeDocumentTypePermission(documentTypeName);
  return (response?.permissions?.['READ_DOC'] ?? []).some(value =>
    this.normalizeDocumentTypePermission(String(value)) === requested
  );
}

private async loadWorkflowApproverPermissions(): Promise<void> {
  const requestId = ++this.workflowPermissionRequestId;

  const doc = this.selected();

  // No selected document / document type
  if (!doc?.documentTypeId || !doc.documentType) {
    this.workflowApproverPermissions.set(new Set<string>());
    this.workflowApproverPermissionsLoading.set(false);
    return;
  }

  const cached = this.workflowReadableUsersByType.get(
    doc.documentTypeId
  );

  // Use cached permissions if available
  if (cached) {
    this.workflowApproverPermissions.set(cached);
    this.workflowApproverPermissionsLoading.set(false);
    return;
  }

  // Start loading
  this.workflowApproverPermissions.set(null);
  this.workflowApproverPermissionsLoading.set(true);

  const selectedId = doc.id;
  const documentTypeId = doc.documentTypeId;
  const typeName = doc.documentType;

  try {
    // ----------------------------------------------------------
    // 1. Make sure all users are loaded
    // ----------------------------------------------------------

    await this.mentionService.ensureMembersLoaded();

    const members = this.mentionService.getAllMembers();

    // ----------------------------------------------------------
    // 2. Load group memberships
    // ----------------------------------------------------------

    const memberships = await firstValueFrom(
      from(members).pipe(
        mergeMap(
          member =>
            this.userService
              .getAuthGroupUser(String(member.id))
              .pipe(
                map(response => ({
                  userId: String(member.id),
                  groupIds: (response?.content ?? []).map(
                    group => String(group.group_id)
                  )
                })),
                catchError(() =>
                  of({
                    userId: String(member.id),
                    groupIds: [] as string[]
                  })
                )
              ),
          8
        ),
        toArray()
      )
    );

    // ----------------------------------------------------------
    // 3. Get all unique group IDs
    // ----------------------------------------------------------

    const groupIds = [
      ...new Set(
        memberships.flatMap(item => item.groupIds)
      )
    ];

    // ----------------------------------------------------------
    // 4. Load DIRECT user permissions
    //
    // IMPORTANT:
    // Keep the userId together with the response.
    // Do NOT depend on array indexes because mergeMap
    // responses can complete in a different order.
    // ----------------------------------------------------------

    const directPermissions = await firstValueFrom(
      from(members).pipe(
        mergeMap(
          member =>
            this.userService
              .getAllPermissions(
                undefined,
                String(member.id)
              )
              .pipe(
                map(response => ({
                  userId: String(member.id),
                  permissions: response
                })),
                catchError(() =>
                  of({
                    userId: String(member.id),
                    permissions: null
                  })
                )
              ),
          8
        ),
        toArray()
      )
    );

    // ----------------------------------------------------------
    // 5. Load GROUP permissions
    //
    // Again, keep groupId together with the response.
    // ----------------------------------------------------------

    const groupPermissions = await firstValueFrom(
      from(groupIds).pipe(
        mergeMap(
          groupId =>
            this.userService
              .getAllPermissions(groupId)
              .pipe(
                map(response => ({
                  groupId: String(groupId),
                  permissions: response
                })),
                catchError(() =>
                  of({
                    groupId: String(groupId),
                    permissions: null
                  })
                )
              ),
          8
        ),
        toArray()
      )
    );

    // ----------------------------------------------------------
    // 6. Build permission maps using IDs
    //
    // This is the important fix.
    // ----------------------------------------------------------

    const directPermissionsByUser = new Map<
      string,
      GetAllPermissionsResponse | null
    >(
      directPermissions.map(item => [
        String(item.userId),
        item.permissions
      ])
    );

    const permissionsByGroup = new Map<
      string,
      GetAllPermissionsResponse | null
    >(
      groupPermissions.map(item => [
        String(item.groupId),
        item.permissions
      ])
    );

    const groupsByUser = new Map<
      string,
      string[]
    >(
      memberships.map(item => [
        String(item.userId),
        item.groupIds.map(String)
      ])
    );

    // ----------------------------------------------------------
    // 7. Find users who have READ access
    // ----------------------------------------------------------

    const readableUsers = new Set<string>();

    for (const member of members) {
      const userId = String(member.id);

      // Direct READ_DOC permission
      const direct = this.hasReadPermission(
        directPermissionsByUser.get(userId) ?? null,
        typeName
      );

      // READ_DOC inherited through groups
      const inherited = (
        groupsByUser.get(userId) ?? []
      ).some(groupId =>
        this.hasReadPermission(
          permissionsByGroup.get(groupId) ?? null,
          typeName
        )
      );

      if (direct || inherited) {
        readableUsers.add(userId);
      }
    }

    // ----------------------------------------------------------
    // 8. Cache the result by document type
    // ----------------------------------------------------------

    this.workflowReadableUsersByType.set(
      documentTypeId,
      readableUsers
    );

    // ----------------------------------------------------------
    // 9. Only apply if the same document is still selected
    // ----------------------------------------------------------

    const currentDoc = this.selected();

    if (
      requestId === this.workflowPermissionRequestId &&
      currentDoc?.id === selectedId &&
      currentDoc.documentTypeId === documentTypeId
    ) {
      this.workflowApproverPermissions.set(
        readableUsers
      );
    }

  } catch (error) {

    console.error(
      'Failed to load approver document read permissions',
      error
    );

    if (
      requestId === this.workflowPermissionRequestId
    ) {
      this.workflowApproverPermissions.set(
        new Set<string>()
      );
    }

  } finally {

    if (
      requestId === this.workflowPermissionRequestId
    ) {
      this.workflowApproverPermissionsLoading.set(false);
    }
  }
}
  /*==================================================
  COMMENTS
  ==================================================*/

  readonly mentionQuery = signal<string | null>(null);
  readonly mentionActiveIndex = signal(0);
  readonly mentionResults = computed<TeamMember[]>(() => {
    const query = this.mentionQuery();
    return query === null ? [] : this.mentionService.searchMembers(query);
  });

  addComment(): void {
    const doc = this.selected();
    const text = this.newCommentText().trim();

    if (!doc || !text) {
      return;
    }

    const author = this.mentionService.currentUserName();
    const member = this.mentionService.findMemberByName(author);
    const comment: DocumentNote = {
      id: crypto.randomUUID(),
      text,
      createdAt: new Date(),
      synced: false,
      author,
      initials: member?.initials ?? this.initialsFrom(author),
      color: member?.color ?? '#7C3AED'
    };

    const updated: StoredDocument = {
      ...doc,
      notes: [...(doc.notes ?? []), comment]
    };

    this.documentService.updateDocument(updated);
    this.selected.set(updated);
    this.syncDocIntoQueue(updated);
    this.saveDraft(updated);
    this.newCommentText.set('');
    this.mentionQuery.set(null);

    if (updated.serverDocumentId) {
      this.sendCommentNotifications(updated.serverDocumentId, [comment]);
    }
  }

  onCommentInput(event: Event): void {
    const textarea = event.target as HTMLTextAreaElement;
    const cursorPos = textarea.selectionStart ?? textarea.value.length;
    const atMatch = textarea.value.substring(0, cursorPos).match(/@([^\n@]*)$/);
    this.mentionQuery.set(atMatch ? atMatch[1] : null);
    this.mentionActiveIndex.set(0);
  }

  onCommentKeydown(event: KeyboardEvent): void {
    if (this.mentionQuery() === null || !this.mentionResults().length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.mentionActiveIndex.update(i => Math.min(i + 1, this.mentionResults().length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.mentionActiveIndex.update(i => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      this.selectMention(this.mentionResults()[this.mentionActiveIndex()]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.mentionQuery.set(null);
    }
  }

  onCommentBlur(): void {
    setTimeout(() => this.mentionQuery.set(null), 150);
  }

  selectMention(member: TeamMember): void {
    const textarea = this.commentInputRef?.nativeElement;
    if (!textarea) return;
    const currentText = this.newCommentText();
    const cursorPos = textarea.selectionStart ?? currentText.length;
    const atIndex = currentText.substring(0, cursorPos).lastIndexOf('@');
    if (atIndex === -1) return;

    const before = currentText.substring(0, atIndex);
    const after = currentText.substring(cursorPos);
    const insertion = `@${member.name} `;
    this.newCommentText.set(`${before}${insertion}${after}`);
    this.mentionQuery.set(null);
    setTimeout(() => {
      const newPosition = (before + insertion).length;
      textarea.focus();
      textarea.setSelectionRange(newPosition, newPosition);
    });
  }

  private sendCommentNotifications(documentId: number, comments: DocumentNote[]): void {
    const fromUser = this.mentionService.currentUserName();
    for (const comment of comments) {
      const recipientIds = this.mentionService.extractMentions(comment.text).map(member => member.id);
      if (!recipientIds.length) continue;
      this.coreApiService.addComment(documentId, recipientIds, fromUser, comment.text).subscribe({
        next: () => this.onCommentNotificationSent(documentId, fromUser, comment.text),
        error: err => {
          // The endpoint can return an empty 2xx response, which Angular
          // reports as a parse error even though the notification was saved.
          if (err?.status > 0 && err.status < 400) {
            this.onCommentNotificationSent(documentId, fromUser, comment.text);
            return;
          }
          console.error('Failed to send comment notification', err);
        }
      });
    }
  }

  private onCommentNotificationSent(documentId: number, fromUser: string, text: string): void {
    const isSelfMention = this.mentionService.extractMentions(text)
      .some(member => member.name.trim().toLowerCase() === fromUser.trim().toLowerCase());
    if (isSelfMention) {
      this.notificationService.addOptimisticReminder(documentId, 'Filed document', fromUser, text);
    }
    // Give the notification service time to persist its new record, then
    // replace an optimistic reminder with the API result.
    setTimeout(() => this.notificationService.refresh(), 1000);
  }

  private initialsFrom(name: string): string {
    return name.split(' ').filter(Boolean).map(part => part[0].toUpperCase()).slice(0, 2).join('');
  }

  /*==================================================
  FILE RECORD
  ==================================================*/

  readonly filingInProgress = signal(false);
  readonly filingProgress = signal(0);
  readonly filingError = signal<string | null>(null);

  fileCurrentRecord(): void {
  const doc = this.selected();

  if (
    !doc ||
    !this.isValid() ||
    this.filingInProgress()
  ) {
    return;
  }

  this.filingInProgress.set(true);
  this.filingError.set(null);

  const metadata: Record<string, any> = {};

  this.dynamicFields().forEach(field => {
    const value = doc.fieldValues?.[field.fieldName];

    if (
      value !== undefined &&
      value !== null &&
      value !== ''
    ) {
      metadata[field.fieldName] = value;
    }
  });

  this.coreApiService
    .injestPendingDocument({
      pending_id: doc.id,
      classifyType: String(doc.documentTypeId),
      aiIndex: this.aiIndexRequested(),
      metadata
    })
    .subscribe({

      next: (res) => {

        console.log(
          'injest success:',
          res
        );

        const documentId =
          Number(res?.id);

        if (!Number.isFinite(documentId)) {

          console.error(
            'Filing succeeded but no document ID was returned.',
            res
          );

          this.filingError.set(
            this.t('FILING.ERRORS.FILED_NO_ID')
          );

          this.filingInProgress.set(false);
          this.isAIIndexing = false;

          return;
        }

        /*
         * Send existing comment notifications
         */
        this.sendCommentNotifications(
          documentId,
          doc.notes ?? []
        );

        /*
        * Start backend workflow only when the user configured one.
        */
        if (this.WORKFLOW && this.workflowConfigured() && this.canStartWorkflowForSelected()) {
          this.startBackendWorkflow(
            documentId,
            doc.id
          );
        } else {
          /*
          * No workflow configured.
          * Filing is already successful, so simply remove the
          * document from the local filing queue.
          */
          this.documentService.removeDocumentForFiling(doc.id);

          this.clearDraft(doc.id);

          this.filingInProgress.set(false);
          this.isAIIndexing = false;

          this.refresh();
        }
      },

      error: (err) => {

        console.error(
          'injest FAILED:',
          err
        );

        this.filingError.set(
          this.t('FILING.ERRORS.FILING_FAILED')
        );

        this.filingInProgress.set(false);
        this.isAIIndexing = false;
      }
    });
}

private startBackendWorkflow(
  documentId: number,
  pendingDocumentId: string
): void {

const approvers = this.workflowApprovers();

if (approvers.length < 1) {

  this.filingError.set(
    this.t('FILING.ERRORS.FILED_NO_APPROVER')
  );

  this.filingInProgress.set(false);
  this.isAIIndexing = false;

  return;
}

const variables: Record<string, any> = {
  approvers: approvers.map(approver => String(approver.id))
};

  console.log(
    'Starting backend workflow:',
    {
      workflowName: this.workflowType(),
      businessKey: String(documentId),
      variables
    }
  );

  this.coreApiService
    .startWorkflow(
      this.workflowType(),
      String(documentId),
      variables
    )
    .subscribe({

      next: (response) => {

        console.log(
          'Workflow started successfully:',
          response
        );

        /*
         * Filing succeeded and workflow started.
         * Now remove the local pending document.
         */
        this.documentService.removeDocumentForFiling(
          pendingDocumentId
        );

        this.clearDraft(
          pendingDocumentId
        );

        this.workflowApprovers.set([]);
        this.workflowApproverText.set('');
        this.workflowMentionQuery.set(null);
        this.workflowCreateError.set(null);
        this.workflowCreatorOpen.set(false);

        this.filingInProgress.set(false);
        this.isAIIndexing = false;

        this.refresh();
      },

      error: (err) => {

        console.error(
          'Workflow start FAILED:',
          err
        );

        /*
         * The document was already filed successfully.
         * Therefore remove it from the local pending queue.
         */
        this.documentService.removeDocumentForFiling(
          pendingDocumentId
        );

        this.clearDraft(
          pendingDocumentId
        );

        this.filingError.set(
          this.t('FILING.ERRORS.FILED_WORKFLOW_FAILED', { id: documentId })
        );

        this.filingInProgress.set(false);
        this.isAIIndexing = false;

        this.refresh();
      }
    });
}
  readonly fieldErrors = signal<Record<string, string>>({});
  
  //checks the date valid or not
  private badDateFields = new Set<string>();

  onDateInput(fieldName: string, event: Event): void {
    const el = event.target as HTMLInputElement;

    if (el.validity.badInput) {
      this.badDateFields.add(fieldName);
    } else {
      this.badDateFields.delete(fieldName);
    }

    const doc = this.selected();
    if (doc) {
      this.validateAllFields(doc);
    }
  }

    // lookup fields whose text is not a real reference value (reported by app-browse)
  private invalidLookupFields = new Set<string>();

  onLookupInvalidChange(field: DynamicField, invalid: boolean): void {
    if (invalid) {
      this.invalidLookupFields.add(field.fieldName);
    } else {
      this.invalidLookupFields.delete(field.fieldName);
    }

    const doc = this.selected();
    if (doc) {
      this.validateAllFields(doc);
    }
  }



  private validateField(field: DynamicField, value: any): string | null {
    const isEmpty = field.fieldType === 'checkbox'
      ? (value === undefined || value === null)
      : (value === undefined || value === null || value === '');

    // lookup text that isn't a real list value (the saved value is empty in this case)
    if (field.fieldType === 'popup' && this.invalidLookupFields.has(field.fieldName)) {
      return this.t('FILING.FIELD_ERRORS.SELECT_VALID_LOOKUP', { label: field.label });
    }

     // the browser's date input returns '' for impossible or half-typed dates
    if (field.fieldType === 'date' && isEmpty && this.badDateFields.has(field.fieldName)) {
      return this.t('FILING.FIELD_ERRORS.INVALID_DATE', { label: field.label });
    }  

    if (field.required && isEmpty) {
      return this.t('FILING.FIELD_ERRORS.REQUIRED', { label: field.label });
    }

    if (isEmpty) {
      return null;
    }   

    // if (field.fieldType === 'text') {
    //   const strVal = String(value);
    //   if (field.maxLen && strVal.length > field.maxLen) {
    //     return `Maximum ${field.maxLen} characters allowed.`;
    //   }
    // }

    if (field.fieldType === 'text') {
					  const strVal = String(value);

					  if (field.minLen && strVal.length < field.minLen) {
						return this.t('FILING.FIELD_ERRORS.MIN_LENGTH', { label: field.label, min: field.minLen });
					  }
					  if (field.maxLen && strVal.length > field.maxLen) {
						return this.t('FILING.FIELD_ERRORS.MAX_LENGTH', { label: field.label, max: field.maxLen });
					  }
					  if (field.regex) {
						try {
						  if (!new RegExp(field.regex).test(strVal)) {
							return this.t('FILING.FIELD_ERRORS.INVALID_FORMAT', { label: field.label });
						  }
						} catch { /* bad regex in Settings: don't block the user */ }
					  }
					}

    if (field.fieldType === 'number') {
      const numVal = Number(value);
      if (Number.isNaN(numVal)) {
        return this.t('FILING.FIELD_ERRORS.NOT_A_NUMBER', { label: field.label });
      }
      if (field.maxLen === 4) {
        if (numVal < 1000 || numVal > 9999) {
          return this.t('FILING.FIELD_ERRORS.FOUR_DIGIT', { label: field.label });
        }
      } else if (field.maxLen) {
        const max = Math.pow(10, field.maxLen) - 1;
        if (numVal < 0 || numVal > max) {
          return this.t('FILING.FIELD_ERRORS.NUMBER_RANGE', { label: field.label, max });
        }
      }
    }

    if (field.fieldType === 'select') {
      const options = field.options ?? [];
      if (!options.includes(value)) {
        return this.t('FILING.FIELD_ERRORS.SELECT_FROM_LIST');
      }
    }

    if (field.fieldType === 'date') {
      const str = String(value);
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
      if (!m) {
        return this.t('FILING.FIELD_ERRORS.INVALID_DATE', { label: field.label });
      }

      const year = Number(m[1]);
      const month = Number(m[2]);
      const day = Number(m[3]);

      // catches impossible dates like 2026-02-31
      const d = new Date(year, month - 1, day);
      if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
        return this.t('FILING.FIELD_ERRORS.INVALID_DATE', { label: field.label });
      }

      if (year < 1900 || year > 2100) {
        return this.t('FILING.FIELD_ERRORS.YEAR_RANGE', { label: field.label });
      }
    }

    return null;
  }

  private validateAllFields(doc: StoredDocument): void {
    const errors: Record<string, string> = {};

    this.dynamicFields().forEach(field => {
      const value = doc.fieldValues?.[field.fieldName];
      const error = this.validateField(field, value);
      if (error) {
        errors[field.fieldName] = error;
      }
    });

    this.fieldErrors.set(errors);    
  }

  getFieldError(fieldName: string): string | null {
    return this.fieldErrors()[fieldName] ?? null;
  }
//check if user typed the max characters
  isAtMaxLength(field: DynamicField): boolean {
  if (field.fieldType !== 'text' || !field.maxLen) return false;
  const value = this.getFieldValue(field.fieldName);
  return value != null && String(value).length >= field.maxLen;
  }

  private fieldFilterMap = new Map<string, string>();
  private justSelected = new Set<string>();

  filterOptions(field: DynamicField, event: Event): void {
    const value = (event.target as HTMLInputElement).value.toLowerCase();
    this.fieldFilterMap.set(field.fieldName, value);

    // typing means whatever's in the box isn't a confirmed pick yet
    this.setFieldValue(field.fieldName, (event.target as HTMLInputElement).value);
  }

  getFilteredOptions(field: DynamicField): string[] {
    const query = this.fieldFilterMap.get(field.fieldName) ?? '';
    if (!query) {
      return field.options ?? [];
    }
    return (field.options ?? []).filter(opt =>
      opt.toLowerCase().includes(query)
    );
  }

  onOptionSelected(field: DynamicField, value: string): void {
    this.justSelected.add(field.fieldName);
    this.fieldFilterMap.delete(field.fieldName);
    this.setFieldValue(field.fieldName, value);
    this.openSelectField.set(null);
    this.activeField.set(null);
    this.targetField.set(null);
  }

  onSelectFieldBlur(field: DynamicField): void {
    setTimeout(() => {
      if (this.justSelected.has(field.fieldName)) {
        this.justSelected.delete(field.fieldName);
        return;
      }

      // typed something that doesn't match a real option — clear it
      const value = this.getFieldValue(field.fieldName);
      if (value && !(field.options ?? []).includes(value)) {
        this.setFieldValue(field.fieldName, '');
        this.fieldFilterMap.delete(field.fieldName);
      }

      if (this.targetField() === field.fieldName) {
        this.activeField.set(null);
        this.targetField.set(null);
      }

      this.openSelectField.set(null);
    }, 200);
  }

  goToDocumentReview(): void {

    this.router.navigate(['/document-review']);
  }

  readonly targetField = signal<string | null>(null); // blur-ல clear aagaathu, PDF click fill-க்காக
  readonly pdfClickPending = signal(false);
  readonly openSelectField = signal<string | null>(null);

  // focus handler-ஐentralize பண்றோம் (activeField + targetField இரண்டையும் set பண்ணும்)
  onFieldFocus(fieldName: string, openSelect = false): void {
    this.activeField.set(fieldName);
    this.targetField.set(fieldName);

    if (openSelect) {
      this.openSelectField.set(fieldName);
    }
  }

  previousMetadataField(): void {
    this.moveMetadataField(-1);
  }

  nextMetadataField(): void {
    this.moveMetadataField(1);
  }

  onMetadataTab(event: Event, fieldName: string): void {
    const keyboardEvent = event as KeyboardEvent;
    keyboardEvent.preventDefault();
    this.activeField.set(fieldName);
    this.targetField.set(fieldName);
    keyboardEvent.shiftKey ? this.previousMetadataField() : this.nextMetadataField();
  }

  private moveMetadataField(direction: -1 | 1): void {
    const fields = this.visibleDynamicFields();
    if (!fields.length) {
      return;
    }

    const currentIndex = fields.findIndex(field => field.fieldName === this.activeField());
    const nextIndex = currentIndex < 0
      ? 0
      : Math.max(0, Math.min(fields.length - 1, currentIndex + direction));
    const nextField = fields[nextIndex];

    this.onFieldFocus(nextField.fieldName);

    setTimeout(() => {
      this.metadataFields?.find(field => field.nativeElement.dataset['fieldName'] === nextField.fieldName)?.nativeElement.focus();
    });
  }

  onFieldBlur(fieldName: string): void {
    setTimeout(() => {
      if (this.pdfClickPending()) {
        this.pdfClickPending.set(false);
        return;
      }

      if (this.justSelected.has(fieldName)) {
        return;
      }

      if (this.targetField() === fieldName) {
        this.activeField.set(null);
        this.targetField.set(null);
      }
    }, 100);
  }

  onPdfViewMouseDown(): void {
    this.pdfClickPending.set(true);
  }

  // PDF viewer-ல எங்க வேணும்னாலும் click பண்ணா, இது trigger ஆகும்
  onPdfViewClick(event: MouseEvent): void {
    const field = this.targetField();
    if (!field || this.fileKind() !== 'pdf') {
      return; // no field focused-ஆ இருந்தா, PDF-ல normal-ஆ click work ஆகும் (text select etc.)
    }

    const result = this.getWordAtPoint(event.clientX, event.clientY);
    if (!result) {
      return;
    }

    const current = this.getFieldValue(field);
    const updatedValue = current ? `${current} ${result.word}` : result.word;
    this.setFieldValue(field, updatedValue);
    this.activeField.set(field);
    this.targetField.set(field);
  }

  // click பண்ற exact point-ல pdf.js text layer-ல எந்த word இருக்குன்னு கண்டுபிடிக்கும்.
  // spans/layout-ஐ touch பண்றதில்ல, அதனால kerning issue வராது.
  private getWordAtPoint(x: number, y: number): { word: string; rect: DOMRect } | null {
    let range: Range | null = null;

    if ((document as any).caretRangeFromPoint) {
      range = (document as any).caretRangeFromPoint(x, y);
    } else if ((document as any).caretPositionFromPoint) {
      const pos = (document as any).caretPositionFromPoint(x, y);
      if (!pos) return null;
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
    }
    if (!range) return null;

    const textNode = range.startContainer;
    if (textNode.nodeType !== Node.TEXT_NODE) return null;

    const text = textNode.textContent ?? '';
    let start = range.startOffset;
    let end = range.startOffset;

    while (start > 0 && !/\s/.test(text[start - 1])) start--;
    while (end < text.length && !/\s/.test(text[end])) end++;

    const word = text.slice(start, end).trim();
    if (!word) return null;

    const wordRange = document.createRange();
    wordRange.setStart(textNode, start);
    wordRange.setEnd(textNode, end);

    return { word, rect: wordRange.getBoundingClientRect() };
  }
  readonly wordHighlight = signal<{ left: number; top: number; width: number; height: number } | null>(null);

  onPdfViewMouseMove(event: MouseEvent): void {
    if (this.magnifierEnabled() && this.fileKind() === 'pdf') {
      this.updateMagnifier(event);
    }
    // field focus பண்ணி இல்லேன்னா highlight தேவையில்ல — normal PDF reading-க்கு disturb ஆகக்கூடாது
    if (!this.targetField() || this.fileKind() !== 'pdf') {
      this.wordHighlight.set(null);
      return;
    }

    const result = this.getWordAtPoint(event.clientX, event.clientY);
    if (!result) {
      this.wordHighlight.set(null);
      return;
    }

    const container = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.wordHighlight.set({
      left: result.rect.left - container.left,
      top: result.rect.top - container.top,
      width: result.rect.width,
      height: result.rect.height
    });
  }

onPdfViewMouseLeave(): void {
  this.wordHighlight.set(null);
  this.magnifier.set(null);
}

toggleMagnifier(): void {
  const enabled = !this.magnifierEnabled();
  this.magnifierEnabled.set(enabled);
  if (!enabled) this.magnifier.set(null);
}

  // existing signals கீழ
  readonly ocrWords = signal<{ text: string; x0: number; y0: number; x1: number; y1: number }[]>([]);
  readonly ocrLoading = signal(false);
  private ocrLoadedForId: string | null = null;
  private imageNaturalSize: { width: number; height: number } | null = null;

  // constructor()-oda effect()-ல image case-ஐயும் சேருங்க:
  // if (doc && kind === 'office') { ... }
  // else if (doc && kind === 'eml') { ... }
  // else if (doc && kind === 'image') {
  //   const src = this.previewSrc();
  //   if (src) this.runOcrIfNeeded(doc.id, src);
  // }
  // else { this.clearOfficePreview(); this.clearEmlPreview(); }

  private async runOcrIfNeeded(id: string, imgUrl: string): Promise<void> {
    if (this.ocrLoadedForId === id && (this.ocrWords().length || this.ocrLoading())) {
      return;
    }

    console.log('OCR starting for image:', imgUrl);
    this.ocrLoadedForId = id;
    this.ocrLoading.set(true);
    this.ocrWords.set([]);

    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');

      // ⬇️ இது தான் fix — 3rd argument-ல { blocks: true } கொடுத்து
      // word-level bounding box data-ஐ explicit-ஆ request பண்றோம்
      // (Tesseract v5/v6-ல இது default-ஆ off ஆ இருக்கும்)
      const { data } = await worker.recognize(imgUrl, {}, { blocks: true });

      await worker.terminate();

      console.log('OCR raw data:', data);
      console.log('OCR blocks found:', data.blocks?.length ?? 0);

      if (this.ocrLoadedForId !== id) return;

      const words: { text: string; x0: number; y0: number; x1: number; y1: number }[] = [];

      for (const block of (data.blocks ?? [])) {
        for (const paragraph of (block.paragraphs ?? [])) {
          for (const line of (paragraph.lines ?? [])) {
            for (const word of (line.words ?? [])) {
              words.push({
                text: word.text,
                x0: word.bbox.x0, y0: word.bbox.y0,
                x1: word.bbox.x1, y1: word.bbox.y1
              });
            }
          }
        }
      }

      console.log('OCR words extracted:', words.length, words);
      this.ocrWords.set(words);
    } catch (err) {
      console.error('OCR failed', err);
    } finally {
      if (this.ocrLoadedForId === id) {
        this.ocrLoading.set(false);
      }
    }
  }
  // <img> load ஆனதும் natural pixel size வேணும் (OCR coordinates அதுக்கு ஏத்த scale)
  onImageLoad(event: Event): void {
    const img = event.target as HTMLImageElement;
    this.imageNaturalSize = { width: img.naturalWidth, height: img.naturalHeight };
    this.imageDocLoaded.set(true);
  } 
  
  findWordAtImagePoint(event: MouseEvent): { word: string; rect: { left: number; top: number; width: number; height: number } } | null {
    if (!this.imageNaturalSize) {
      console.log('No natural size yet');
      return null;
    }

    const img = event.currentTarget as HTMLImageElement;
    const displayRect = img.getBoundingClientRect();
    const scaleX = this.imageNaturalSize.width / displayRect.width;
    const scaleY = this.imageNaturalSize.height / displayRect.height;

    const px = (event.clientX - displayRect.left) * scaleX;
    const py = (event.clientY - displayRect.top) * scaleY;

    console.log('cursor natural px,py:', px, py, 'total words available:', this.ocrWords().length);

    const match = this.ocrWords().find(w =>
      px >= w.x0 && px <= w.x1 && py >= w.y0 && py <= w.y1
    );

    console.log('matched word:', match);

    if (!match) return null;

    const container = img.parentElement!.getBoundingClientRect();
    return {
      word: match.text,
      rect: {
        left: (displayRect.left - container.left) + match.x0 / scaleX,
        top: (displayRect.top - container.top) + match.y0 / scaleY,
        width: (match.x1 - match.x0) / scaleX,
        height: (match.y1 - match.y0) / scaleY
      }
    };
  }

  onImageMouseMove(event: MouseEvent): void {
    if (this.magnifierEnabled()) {
      this.updateMagnifier(event);
    }
    if (!this.targetField()) {
      this.wordHighlight.set(null);
      return;
    }
    const result = this.findWordAtImagePoint(event);
    this.wordHighlight.set(result ? result.rect : null);
  }

  onImageClick(event: MouseEvent): void {
    console.log('onImageClick fired, targetField=', this.targetField());

    const field = this.targetField();
    if (!field) {
      console.log('No field focused — click ignored (this is expected if no field selected)');
      return;
    }

    const result = this.findWordAtImagePoint(event);
    console.log('click result:', result);

    if (!result) return;

    const current = this.getFieldValue(field);
    this.setFieldValue(field, current ? `${current} ${result.word}` : result.word);
  }

  readonly aiIndexing = signal(false);
  readonly aiIndexError = signal<string | null>(null);
  readonly aiIndexProgress = signal(0);
  readonly aiIndexStage = signal('');
  private aiIndexSubscription: Subscription | null = null;

    private ensureFieldsForType$(typeId: number): Observable<DynamicField[]> {
    const cached = this.fieldsCacheForHealth.get(typeId);
    if (cached?.length) {
      return of(cached);
    }

    return this.documentService.loadFieldsForType(typeId).pipe(
      tap(fields => {
        this.fieldsCacheForHealth.set(typeId, fields);
        this.fieldsCacheVersion.update(v => v + 1);
      })
    );
  }

  private resolveCacheUuid(response: any): string | null {
    const uuid = response?.cache_uuid;
    return uuid ? String(uuid) : null;
  }

    private buildMetadata(fields: DynamicField[], values: Record<string, any>): Record<string, any> {
    const metadata: Record<string, any> = {};
    fields.forEach(field => {
      const value = values?.[field.fieldName];
      if (value !== undefined && value !== null && value !== '') {
        metadata[field.fieldName] = value;
      }
    });
    return metadata;
  }

    private syncAiIndexToPending(
    pendingId: string,
    typeId: number,
    fields: DynamicField[],
    values: Record<string, any>
  ): void {
    this.coreApiService.updatePendingDocument({
      pending_id: pendingId,
      classifyType: String(typeId),
      aiIndex: true,
      metadata: this.buildMetadata(fields, values)
    }).subscribe({
      next: (res) => console.log('[AI Index] update_pending success:', res),
      error: (err) => {
        // Empty 2xx body can show up as a parse error even though it saved
        if (err?.status > 0 && err.status < 400) {
          console.log('[AI Index] update_pending saved (empty response)');
          return;
        }
        console.error('[AI Index] update_pending failed', err);
      }
    });
  }

 runAiIndex(): void {
  const doc = this.selected();

  if (!doc || !this.canRunAiIndex()) return;

  this.aiIndexRequested.set(true);

  this.isAIIndexing = true;
  this.aiIndexing.set(true);
  this.aiIndexError.set(null);
  this.aiIndexProgress.set(5);
  this.aiIndexStage.set(this.t('FILING.AI.STAGES.PREPARING'));

  // Use the new Groq indexing path only when enabled.
  // Otherwise, continue with the existing classifyFile/extractFile flow.
  if (this.GROQ_INDEXING) {
    this.runGroqAiIndex(doc);
    return;
  }

  this.aiIndexSubscription = this.documentService.ensureBlobLoaded(doc.id).pipe(
    tap(() => {
      this.aiIndexProgress.set(20);
      this.aiIndexStage.set(this.t('FILING.AI.STAGES.CLASSIFYING'));
    }),
    switchMap((blob: Blob) => {
      const file = new File([blob], doc.name, { type: blob.type || 'application/octet-stream' });

      const classificationDocumentTypes = this.docTypes().map((item, index) => ({
        id: index + 1,
        name: String(item.id)
      }));

     

      return this.coreApiService.classifyFile(file, classificationDocumentTypes).pipe(
        switchMap(classifyResponse => {
          if (this.selected()?.id !== doc.id) return EMPTY;
          this.aiIndexProgress.set(50);
          this.aiIndexStage.set(this.t('FILING.AI.STAGES.LOADING_FIELDS'));

           const cacheUuid = this.resolveCacheUuid(classifyResponse);
						  if (!cacheUuid) {
							return throwError(() => new Error(this.t('FILING.AI.ERRORS.NO_CACHE_UUID')));
						  }

          // just RESOLVE the type — don't touch UI state yet
          const type = this.resolveClassifiedDocumentType(classifyResponse);
          if (!type) {
            return throwError(() => new Error(this.t('FILING.AI.ERRORS.NO_MATCH')));
          }

          return this.ensureFieldsForType$(type.id as unknown as number).pipe(
            switchMap(fields => {
              if (!fields?.length) {
                return throwError(() => new Error(this.t('FILING.AI.ERRORS.NO_FIELDS_FOR_TYPE')));
              }
              if (this.selected()?.id !== doc.id) return EMPTY;

              this.aiIndexProgress.set(75);
              this.aiIndexStage.set(this.t('FILING.AI.STAGES.EXTRACTING'));
              return this.coreApiService.extractFile(cacheUuid,
                classifyResponse?.documentTypeId, classifyResponse?.documentTypeName, fields
              ).pipe(
                map(extractResponse => ({ type, fields, extractResponse }))
              );
            })
          );
        })
      );
    }),
    finalize(() => {
      this.loadingFields.set(false);
      this.isAIIndexing = false;
      this.aiIndexing.set(false);
      if (this.aiIndexProgress() < 100) {
        this.aiIndexProgress.set(0);
        this.aiIndexStage.set('');
      }
    })
  ).subscribe({
    // 🔽 ONE single apply — doctype + fields + extracted values together
    next: ({ type, fields, extractResponse }) => {
      const currentDoc = this.selected();
      if (currentDoc?.id !== doc.id) return;
      this.aiIndexProgress.set(100);
      this.aiIndexStage.set(this.t('FILING.AI.STAGES.COMPLETE'));

      const cleanValues: Record<string, any> = { ...currentDoc.fieldValues };
      const extractedFields = extractResponse?.fields ?? {};
      Object.entries(extractedFields).forEach(([fieldName, value]) => {
        const normalized = this.normalizeExtractedValue(fieldName, value);
        if (normalized !== undefined && normalized !== null && normalized !== '') {
          cleanValues[fieldName] = normalized;
        }
      });

      const updated: StoredDocument = {
        ...currentDoc,
        documentTypeId: type.id,
        documentType: type.name,
        fieldValues: cleanValues
      };

      this.dynamicFields.set(fields);
      this.documentService.updateDocument(updated);
      this.selected.set(updated);       // ← single re-render point
      this.syncDocIntoQueue(updated);
      this.saveDraft(updated);
      this.seedCheckboxDefaults(fields);
      this.validateAllFields(updated);

      const finalDoc = this.selected() ?? updated;
      this.syncAiIndexToPending(
        finalDoc.id,
        type.id,
        fields,
        finalDoc.fieldValues ?? cleanValues
      );
    },
    error: (err) => {
      console.error('[AI Index] failed', err);
      this.aiIndexError.set(err?.message || this.t('FILING.AI.ERRORS.FAILED'));
    }
  });
}



private runGroqAiIndex(doc: StoredDocument): void {
  this.aiIndexProgress.set(10);
  this.aiIndexStage.set(this.t('FILING.AI.STAGES.LOADING_DOCUMENT'));
  this.aiIndexError.set('');

  this.aiIndexSubscription = this.documentService
    .ensureBlobLoaded(doc.id)
    .pipe(
      // 1. Load the original file. No client-side OCR.
      switchMap((blob: Blob) => {
        if (this.selected()?.id !== doc.id) {
          return EMPTY;
        }

        const file = new File([blob], doc.name, {
          type: blob.type || 'application/octet-stream'
        });

        this.aiIndexProgress.set(30);
        this.aiIndexStage.set(this.t('FILING.AI.STAGES.LOADING_SCHEMA'));

        // 2. Build a compact schema for all available document types.
        // The schema builder must exclude dropdown options to reduce
        // the request payload size.
        return this.buildMetadataSchema$().pipe(
          switchMap((metadataSchema: string) => {
            if (this.selected()?.id !== doc.id) {
              return EMPTY;
            }

            let schema: any[];

            try {
              schema = JSON.parse(metadataSchema);
            } catch {
              return throwError(
                () => new Error(this.t('FILING.AI.ERRORS.SCHEMA_INVALID'))
              );
            }

            if (!Array.isArray(schema) || schema.length === 0) {
              return throwError(
                () => new Error(
                  this.t('FILING.AI.ERRORS.NO_TYPES_OR_FIELDS')
                )
              );
            }

            // Log sizes to help identify the source of HTTP 413 errors.
            console.log('[Groq AI Index] Request payload details', {
              documentName: file.name,
              fileSizeBytes: file.size,
              schemaCharacters: metadataSchema.length,
              documentTypeCount: schema.length,
              totalSchemaFields: schema.reduce(
                (total: number, item: any) =>
                  total + (Array.isArray(item?.fields) ? item.fields.length : 0),
                0
              )
            });

            this.aiIndexProgress.set(50);
            this.aiIndexStage.set(
              this.t('FILING.AI.STAGES.GROQ_ANALYZING')
            );

            // 3. Send the original file and compact schema to the backend.
            // The backend extracts text using Apache Tika and calls Groq.
            return this.coreApiService.extractMetadataFromFile(
              file,
              metadataSchema
            );
          })
        );
      }),

      // 4. Parse and validate the Groq chat-completion response.
      map((response: any) => {
        const aiText = response?.choices?.[0]?.message?.content;

        if (typeof aiText !== 'string' || !aiText.trim()) {
          throw new Error(
            this.t('FILING.AI.ERRORS.GROQ_EMPTY')
          );
        }

        let parsed: {
          documentTypeId: number | string;
          documentTypeName?: string;
          fields: Record<string, any>;
        };

        try {
          // Remove an optional Markdown JSON code fence if present.
          const cleanedText = aiText
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/, '');

          parsed = JSON.parse(cleanedText);
        } catch {
          throw new Error(
            this.t('FILING.AI.ERRORS.GROQ_INVALID_JSON')
          );
        }

        if (
          !parsed ||
          parsed.documentTypeId == null ||
          !parsed.fields ||
          typeof parsed.fields !== 'object' ||
          Array.isArray(parsed.fields)
        ) {
          throw new Error(
            this.t('FILING.AI.ERRORS.GROQ_INVALID_STRUCTURE')
          );
        }

        return parsed;
      }),

      // 5. Resolve the document type returned by Groq.
      switchMap((parsed) => {
        if (this.selected()?.id !== doc.id) {
          return EMPTY;
        }

        this.aiIndexProgress.set(75);
        this.aiIndexStage.set(
          this.t('FILING.AI.STAGES.LOADING_DETECTED_FIELDS')
        );

        const type = this.resolveClassifiedDocumentType(parsed);

        if (!type) {
          return throwError(
            () => new Error(
              this.t('FILING.AI.ERRORS.GROQ_NO_MATCH')
            )
          );
        }

        // Load only the fields belonging to the detected document type.
        return this.ensureFieldsForType$(type.id).pipe(
          map((fields) => {
            if (!fields?.length) {
              throw new Error(
                this.t('FILING.AI.ERRORS.NO_FIELDS_FOR_NAMED_TYPE', { name: type.name })
              );
            }

            return {
              type,
              fields,
              extracted: parsed.fields
            };
          })
        );
      }),

      // 6. Always stop the loading indicators.
      finalize(() => {
        this.isAIIndexing = false;
        this.aiIndexing.set(false);
        this.loadingFields.set(false);

        if (this.aiIndexProgress() < 100) {
          this.aiIndexProgress.set(0);
          this.aiIndexStage.set('');
        }
      })
    )
    .subscribe({
      next: ({ type, fields, extracted }) => {
        const currentDoc = this.selected();

        if (currentDoc?.id !== doc.id) {
          return;
        }

        this.aiIndexProgress.set(90);
        this.aiIndexStage.set(this.t('FILING.AI.STAGES.APPLYING'));

        // Accept only fields belonging to the detected document type.
        const allowedFieldNames = new Set(
          fields.map(field => field.fieldName)
        );

        const cleanValues: Record<string, any> = {
          ...currentDoc.fieldValues
        };

        Object.entries(extracted).forEach(([fieldName, value]) => {
          if (!allowedFieldNames.has(fieldName)) {
            return;
          }

          // Do not overwrite existing values with null or empty values.
          if (
            value === undefined ||
            value === null ||
            value === ''
          ) {
            return;
          }

          const normalized = this.normalizeExtractedValue(
            fieldName,
            value
          );

          if (
            normalized !== undefined &&
            normalized !== null &&
            normalized !== ''
          ) {
            cleanValues[fieldName] = normalized;
          }
        });

        const updated: StoredDocument = {
          ...currentDoc,
          documentTypeId: type.id,
          documentType: type.name,
          fieldValues: cleanValues
        };

        // Update the UI and document state.
        this.dynamicFields.set(fields);
        this.documentService.updateDocument(updated);
        this.selected.set(updated);
        this.syncDocIntoQueue(updated);
        this.saveDraft(updated);
        this.seedCheckboxDefaults(fields);
        this.validateAllFields(this.selected() ?? updated);

        const finalDoc = this.selected() ?? updated;

        // Persist the AI-indexed metadata to the pending document.
        this.syncAiIndexToPending(
          finalDoc.id,
          type.id,
          fields,
          finalDoc.fieldValues ?? cleanValues
        );

        this.aiIndexProgress.set(100);
        this.aiIndexStage.set(this.t('FILING.AI.STAGES.COMPLETE'));

        console.log('[Groq AI Index] Completed successfully', {
          document: doc.name,
          documentTypeId: type.id,
          documentType: type.name,
          extractedFields: Object.keys(extracted)
        });
      },

      error: (err) => {
        console.error('[Groq AI Index] Failed:', err);

        this.aiIndexError.set(
          err?.error?.error ||
          err?.message ||
          this.t('FILING.AI.ERRORS.GROQ_FAILED')
        );
      }
    });
}



cancelAiIndex(): void {
  this.aiIndexSubscription?.unsubscribe();
  this.aiIndexSubscription = null;
  this.isAIIndexing = false;
  this.aiIndexProgress.set(0);
  this.aiIndexStage.set('');
  this.loadingFields.set(false);
  this.aiIndexing.set(false);
}

// pure version — resolves the type, doesn't mutate this.selected
private resolveClassifiedDocumentType(response: any): { id: number; name: string } | null {
  const responseTypeName = String(response?.documentTypeName ?? '').trim();
  const responseTypeId = String(response?.documentTypeId ?? '').trim();
  const normalizeTypeCode = (value: string): string => value.toLowerCase().replace(/[\s_-]+/g, '');

  const type = this.docTypes().find(item => normalizeTypeCode(String(item.id)) === normalizeTypeCode(responseTypeName))
    ?? this.docTypes().find(item => String(item.id) === responseTypeId)
    ?? this.docTypes().find(item => normalizeTypeCode(item.name) === normalizeTypeCode(responseTypeName));

  if (!type) {
    console.warn('[AI Index] document type option was not found:', {
      responseTypeId, responseTypeName,
      availableTypes: this.docTypes().map(item => ({ id: item.id, name: item.name }))
    });
    return null;
  }

  return { id: type.id as unknown as number, name: type.name };
}
  private applyExtractedFields(response: any): void {
    const doc = this.selected();
    const fields = response?.fields;

    if (!doc || !fields || typeof fields !== 'object' || Array.isArray(fields)) {
      console.warn('[AI Index] extract response has no bindable fields:', response);
      return;
    }

    const updatedFields = Object.fromEntries(
      Object.entries(fields).map(([fieldName, value]) => [
        fieldName,
        this.normalizeExtractedValue(fieldName, value)
      ])
    );

    const updated: StoredDocument = {
      ...doc,
      fieldValues: {
        ...doc.fieldValues,
        ...updatedFields
      }
    };

    this.documentService.updateDocument(updated);
    this.selected.set(updated);
    this.syncDocIntoQueue(updated);
    this.saveDraft(updated);
    this.validateAllFields(updated);
  }

  private normalizeExtractedValue(fieldName: string, value: any): any {
    const field = this.dynamicFields().find(item => item.fieldName === fieldName);
    const isDateField = field?.fieldType === 'date' || /date|sep/i.test(fieldName);

    if (!isDateField || value === null || value === '') {
      return value;
    }

    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }

    const namedDate = typeof value === 'string'
      ? value.trim().match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/)
      : null;

    if (namedDate) {
      const months: Record<string, string> = {
        january: '01', february: '02', march: '03', april: '04',
        may: '05', june: '06', july: '07', august: '08',
        september: '09', october: '10', november: '11', december: '12'
      };
      const month = months[namedDate[2].toLowerCase()];
      if (month) {
        return `${namedDate[3]}-${month}-${namedDate[1].padStart(2, '0')}`;
      }
    }

    const parsedDate = new Date(value);
    if (Number.isNaN(parsedDate.getTime())) {
      return value;
    }

    return [
      parsedDate.getFullYear(),
      String(parsedDate.getMonth() + 1).padStart(2, '0'),
      String(parsedDate.getDate()).padStart(2, '0')
    ].join('-');
  }

  private applyClassifiedDocumentType(response: any): { id: number; name: string } | null {
    const responseTypeName = String(response?.documentTypeName ?? '').trim();
    const responseTypeId = String(response?.documentTypeId ?? '').trim();
    const normalizeTypeCode = (value: string): string =>
      value.toLowerCase().replace(/[\s_-]+/g, '');

    const type = this.docTypes().find(item =>
      normalizeTypeCode(String(item.id)) === normalizeTypeCode(responseTypeName)
    ) ?? this.docTypes().find(item => String(item.id) === responseTypeId)
      ?? this.docTypes().find(item =>
        normalizeTypeCode(item.name) === normalizeTypeCode(responseTypeName)
      );
    const doc = this.selected();

    if (!type || !doc) {
      console.warn('[AI Index] document type option was not found:', {
        responseTypeId,
        responseTypeName,
        availableTypes: this.docTypes().map(item => ({ id: item.id, name: item.name }))
      });
      return null;
    }

    const updated: StoredDocument = {
      ...doc,
      documentTypeId: type.id as unknown as number,
      documentType: type.name
    };

    console.log('[AI Index] selecting Document Type:', type.id, type.name);
    this.documentService.updateDocument(updated);
    this.selected.set(updated);
    this.syncDocIntoQueue(updated);
    this.saveDraft(updated);

    return { id: type.id as unknown as number, name: type.name };
  }

  private getDocumentText$(doc: StoredDocument, blob: Blob, kind: FileKind): Observable<string> {
    const ext = this.getExtension(doc);

    if (kind === 'pdf') {
      const file = new File([blob], doc.name, { type: blob.type });
      return this.coreApiService.parsePdfWithOcr(file).pipe(
        map(ocrResult => this.extractOcrText(ocrResult))
      );
    }

    if (kind === 'image') {
      const imageFileType = ['jpg', 'jpeg'].includes(ext) ? 'JPG' : ext.toUpperCase();
      const file = new File([blob], doc.name, { type: blob.type });
      return this.coreApiService.parsePdfWithOcr(file, imageFileType).pipe(
        map(ocrResult => this.extractOcrText(ocrResult))
      );
    }

    // office — extract text directly, no OCR needed
    return from(this.extractOfficeText(blob, ext));
  }

  private async extractOfficeText(blob: Blob, ext: string): Promise<string> {
    const arrayBuffer = await blob.arrayBuffer();

    if (ext === 'doc' || ext === 'docx') {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ arrayBuffer });
      return result.value.trim();
    }

    if (ext === 'xls' || ext === 'xlsx') {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      return workbook.SheetNames.map(name =>
        XLSX.utils.sheet_to_csv(workbook.Sheets[name])
      ).join('\n').trim();
    }

    // ppt/pptx — no reliable client-side text extraction
    return '';
  }

  private buildMetadataSchemaForType$(
    type: { id: number; name: string }
  ): Observable<string> {
    return this.ensureFieldsForType$(type.id).pipe(
      map(fields => {
        const schema = [{
          id: type.id,
          name: type.name,
          fields: fields.map(field => ({
            fieldName: field.fieldName,
            label: field.label,
            fieldType: field.fieldType,
            required: field.required
            // Do not send the dropdown options.
          }))
        }];

        return JSON.stringify(schema);
      })
    );
  }

  private buildMetadataSchema$(): Observable<string> {
    const types = this.docTypes();

    if (!types.length) {
      return of('[]');
    }

    const requests = types.map(t =>
      this.documentService.loadFieldsForType(t.id).pipe(

        map(fields => ({
          id: t.id,
          name: t.name,
          fields: fields.map(f => ({
            fieldName: f.fieldName,
            label: f.label,
            fieldType: f.fieldType,
            required: f.required
          }))
        })),

        catchError(err => {

          console.warn(
            `Skipping document type ${t.name} (${t.id}) because its metadata fields could not be loaded.`,
            err
          );

          // Don't allow one unsupported document type
          // to break the entire AI indexing process.
          return of(null);
        })
      )
    );

    return forkJoin(requests).pipe(

      map(schema => {

        const validSchema = schema.filter(
          (item): item is NonNullable<typeof item> => item !== null
        );

        console.log('========== AI METADATA SCHEMA ==========');
        console.log('Document types:', validSchema);
        console.log('========================================');

        return JSON.stringify(validSchema);
      })
    );
  }
  

  private extractOcrText(ocrResult: any): string {
    if (!ocrResult || ocrResult.IsErroredOnProcessing) {
      return '';
    }
    const results = ocrResult.ParsedResults ?? [];
    return results.map((r: any) => r.ParsedText ?? '').join('\n').trim();
  }

  private applyAiIndexResult(aiText: string): void {
    const doc = this.selected();
    if (!doc) {
      this.aiIndexing.set(false);
      return;
    }

    let parsed: { documentTypeId: any; documentTypeName?: string; fields: Record<string, any> };
    try {
      parsed = JSON.parse(aiText);
    } catch (e) {
      console.error('Could not parse AI response', e, aiText);
      this.aiIndexError.set(this.t('FILING.AI.ERRORS.UNEXPECTED_RESPONSE'));
      this.aiIndexing.set(false);
      return;
    }

    const numericId = Number(parsed.documentTypeId);
    let type = !Number.isNaN(numericId)
      ? this.docTypes().find(t => t.id === numericId)
      : undefined;

    // fallback: match by name if id wasn't numeric/valid
    if (!type && parsed.documentTypeName) {
      const targetName = parsed.documentTypeName.trim().toLowerCase();
      type = this.docTypes().find(t => t.name.trim().toLowerCase() === targetName);
    }

    if (!type) {
      console.warn('[AI Index] could not match type. Got:', parsed.documentTypeId, parsed.documentTypeName);
      this.aiIndexError.set(this.t('FILING.AI.ERRORS.NO_MATCH'));
      this.aiIndexing.set(false);
      return;
    }

    const typeId = type.id;
    this.loadingFields.set(true);

    this.documentService.loadFieldsForType(typeId).subscribe({
      next: (fields) => {
        this.dynamicFields.set(fields);
        this.loadingFields.set(false);

        const cleanValues: Record<string, any> = {};
        fields.forEach(f => {
          const val = parsed.fields?.[f.fieldName];
          if (val !== undefined && val !== null && val !== '') {
            cleanValues[f.fieldName] = val;
          }
        });

        const updated: StoredDocument = {
          ...doc,
          documentTypeId: typeId,
          documentType: type!.name,
          fieldValues: cleanValues
        };

        this.documentService.updateDocument(updated);
        this.selected.set(updated);
        this.fieldErrors.set({});
        this.badDateFields.clear();
        this.invalidLookupFields.clear();
        this.validateAllFields(updated);
        this.refresh();
        this.saveDraft(updated);

        this.aiIndexing.set(false);
      },
      error: (err) => {
        console.error('Failed to load fields for AI-detected type', err);
        this.aiIndexError.set(this.t('FILING.AI.ERRORS.FIELDS_LOAD_FAILED'));
        this.loadingFields.set(false);
        this.aiIndexing.set(false);
      }
    });
  }

  onPopupValueChange(field: DynamicField, value: string): void {
    this.setFieldValue(field.fieldName, value);
    if (!value) {
      const clears = this.dynamicFieldsSvc.computeDependentClears(this.dynamicFields(), field.fieldName);
      Object.entries(clears).forEach(([name, val]) => this.setFieldValue(name, val));
    }
  }

  onPopupSelected(field: DynamicField, item: Record<string, any>): void {
    const updates = this.dynamicFieldsSvc.computeDependentUpdates(this.dynamicFields(), field.fieldName, item);
    Object.entries(updates).forEach(([name, val]) => this.setFieldValue(name, val));
  }

  /*==================================================
  FILING HEALTH (per-document, for the queue list)
  ==================================================*/

  private readonly fieldsCacheForHealth = new Map<number, DynamicField[]>();
  private readonly fieldsCacheVersion = signal(0);

  private ensureFieldsLoadedForHealth(typeId: number): void {
    if (this.fieldsCacheForHealth.has(typeId)) {
      return;
    }
    this.documentService.loadFieldsForType(typeId).subscribe({
      next: (fields) => {
        this.fieldsCacheForHealth.set(typeId, fields);
        this.fieldsCacheVersion.update(v => v + 1);
      },
      error: (err) => console.error('Failed to preload fields for filing health', err)
    });
  }

  readonly docHealthMap = computed(() => {
    this.fieldsCacheVersion(); // dependency so this recomputes once fields arrive

    const map = new Map<string, { completed: number; total: number; ready: boolean }>();

    this.allDocuments().forEach(doc => {
      if (!doc.documentTypeId) {
        map.set(doc.id, { completed: 0, total: 0, ready: false });
        return;
      }

      const fields = this.fieldsCacheForHealth.get(doc.documentTypeId) ?? [];
      const total = fields.length;

      const isFilled = (f: DynamicField) => {
        const val = doc.fieldValues?.[f.fieldName];
        return val !== undefined && val !== null && val !== '';
      };

      const completed = fields.filter(isFilled).length;
      const requiredOk = fields.filter(f => f.required).every(isFilled);

      map.set(doc.id, { completed, total, ready: total > 0 && requiredOk });
    });

    return map;
  });

  getDocHealth(doc: StoredDocument): { completed: number; total: number; ready: boolean } {
    return this.docHealthMap().get(doc.id) ?? { completed: 0, total: 0, ready: false };
  }

  getDocHealthPercent(doc: StoredDocument): number {
    const h = this.getDocHealth(doc);
    return h.total > 0 ? Math.round((h.completed / h.total) * 100) : 0;
  }

  // ============================================================
  // SAVE DOCUMENT DRAFT TO EVERSTORE
  // ============================================================

  private saveDraft(doc: StoredDocument): void {

    const draft = {
      documentTypeId: doc.documentTypeId,
      documentType: doc.documentType,
      fieldValues: doc.fieldValues ?? {},
      notes: doc.notes ?? [],
      workflowType: this.workflowType(),
      workflowApprovers: this.workflowApprovers()
    };

    const cacheKey = this.draftCacheKey(doc.id);

    // Update memory immediately.
    this.draftsByDocumentId.set(doc.id, draft);

    // Cancel the previous pending save for this document.
    const previousTimer = this.draftSaveTimers.get(doc.id);

    if (previousTimer) {
      clearTimeout(previousTimer);
    }

    // Save after the user pauses editing for 500 ms.
    const timer = setTimeout(() => {

      this.coreApiService.setUserCache(cacheKey, draft).subscribe({

        next: () => {
          console.log(`[Filing] Draft saved to Everstore: ${doc.id}`);
        },

        error: (error) => {
          console.error(
            `[Filing] Failed to save draft to Everstore: ${doc.id}`,
            error
          );
        },

        complete: () => {
          this.draftSaveTimers.delete(doc.id);
        }

      });

    }, 500);

    this.draftSaveTimers.set(doc.id, timer);
  }

// ============================================================
// GET DRAFT FROM IN-MEMORY CACHE
// ============================================================

private loadDraft(docId: string): any | null {
  return this.draftsByDocumentId.get(docId) ?? null;
}


// ============================================================
// REMOVE DRAFT FROM EVERSTORE
// ============================================================

private clearDraft(docId: string): void {
const pendingTimer = this.draftSaveTimers.get(docId);

if (pendingTimer) {
  clearTimeout(pendingTimer);
  this.draftSaveTimers.delete(docId);
}
  // Remove from memory immediately.
  this.draftsByDocumentId.delete(docId);

  // Remove any remaining legacy localStorage copy.
  localStorage.removeItem(this.draftKey(docId));

  this.coreApiService.removeUserCache(
    this.draftCacheKey(docId)
  ).subscribe({

    next: () => {
      console.log(
        `[Filing] Draft removed from Everstore: ${docId}`
      );
    },

    error: (error) => {
      console.error(
        `[Filing] Failed to remove draft from Everstore: ${docId}`,
        error
      );
    }
  });
}

  private applyDraftsToDocs(docs: StoredDocument[]): StoredDocument[] {
    return docs.map(doc => {
      const draft = this.loadDraft(doc.id);
      if (!draft) {
        return doc;
      }
      return {
        ...doc,
        documentTypeId: draft.documentTypeId ?? doc.documentTypeId,
        documentType: draft.documentType ?? doc.documentType,
        fieldValues: { ...doc.fieldValues, ...draft.fieldValues },
        notes: Array.isArray(draft.notes) ? draft.notes : (doc.notes ?? [])
      };
    });
  }

  private loadFieldsForSelectedDoc(doc: StoredDocument): void {
    if (!doc.documentTypeId) {
      this.dynamicFields.set([]);
      this.fieldErrors.set({});
      this.badDateFields.clear();
      this.invalidLookupFields.clear();
      this.activeField.set(null);
      this.targetField.set(null);
      return;
    }

    const cached = this.fieldsCacheForHealth.get(doc.documentTypeId);
    if (cached) {
      this.dynamicFields.set(cached);
      this.validateAllFields(doc);
      this.focusFirstMetadataField();
      return;
    }

    this.loadingFields.set(true);
    this.documentService.loadFieldsForType(doc.documentTypeId).subscribe({
      next: (fields) => {
        this.fieldsCacheForHealth.set(doc.documentTypeId!, fields);
        this.dynamicFields.set(fields);
        this.loadingFields.set(false);
        this.validateAllFields(doc);
        this.focusFirstMetadataField();
      },
      error: (err) => {
        console.error('Failed to load fields for selected document', err);
        this.dynamicFields.set([]);
        this.loadingFields.set(false);
      }
    });
  }

  
  private resetWorkflowSelection(): void {
    this.workflowCreatorOpen.set(false);
    this.workflowType.set('SERIAL_APPROVAL_DYNAMIC');
    this.workflowApproverText.set('');
    this.workflowApprovers.set([]);
    this.workflowMentionQuery.set(null);
    this.workflowMentionActiveIndex.set(0);
    this.workflowCreateError.set(null);
    this.workflowApproverSource.set('USER');
    this.workflowGroupSearch.set('');
    this.selectedWorkflowGroupId.set('');
    this.workflowGroupMessage.set(null);
  }

async openWorkflowCreator(): Promise<void> {
 
  if (!this.WORKFLOW || !this.canStartWorkflowForSelected()) {
    console.warn('[Filing] WORKFLOW feature is disabled.');
    return;
  }
 
  const doc = this.selected();
 
  if (!doc) {
    return;
  }
  this.workflowCreateError.set(null);
  this.workflowApproverText.set('');
  this.workflowMentionQuery.set(null);
  this.workflowMentionActiveIndex.set(0);
  // Start loading permissions first
  this.workflowApproverPermissions.set(null);
  this.workflowApproverPermissionsLoading.set(true);
  // Open the workflow popup
  this.workflowCreatorOpen.set(true);
  // Wait until all user/group READ permissions are loaded
  // Load permissions and workflow groups together
  await Promise.all([
    this.loadWorkflowApproverPermissions(),
    this.loadWorkflowGroups()
  ]);

  this.workflowApproverSource.set('USER');
  this.workflowGroupSearch.set('');
  this.selectedWorkflowGroupId.set('');
  this.workflowGroupMessage.set(null);
}
closeWorkflowCreator(): void {
  this.workflowCreatorOpen.set(false);
  this.workflowMentionQuery.set(null);
  this.workflowApproverText.set('');
  this.workflowCreateError.set(null);
}

setWorkflowType(type: FilingWorkflowType): void {
  this.workflowType.set(type);
  this.workflowApprovers.set([]);
  this.workflowCreateError.set(null);
}

onWorkflowApproverInput(event: Event): void {
  const input = event.target as HTMLInputElement;

  const cursorPos =
    input.selectionStart ?? input.value.length;

  const beforeCursor =
    input.value.substring(0, cursorPos);

  const atMatch =
    beforeCursor.match(/@([^\s@]*)$/);

  this.workflowMentionQuery.set(
    atMatch ? atMatch[1] : null
  );

  this.workflowMentionActiveIndex.set(0);
}

onWorkflowApproverKeydown(event: KeyboardEvent): void {
  const results = this.workflowMentionResults();

  if (
    this.workflowMentionQuery() === null ||
    !results.length
  ) {
    return;
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault();

    this.workflowMentionActiveIndex.update(index =>
      Math.min(index + 1, results.length - 1)
    );

  } else if (event.key === 'ArrowUp') {
    event.preventDefault();

    this.workflowMentionActiveIndex.update(index =>
      Math.max(index - 1, 0)
    );

  } else if (
    event.key === 'Enter' ||
    event.key === 'Tab'
  ) {
    event.preventDefault();

    const member =
      results[this.workflowMentionActiveIndex()];

    if (member) {
      this.selectWorkflowApprover(
        member,
        event.target as HTMLInputElement
      );
    }

  } else if (event.key === 'Escape') {
    event.preventDefault();

    this.workflowMentionQuery.set(null);
  }
}

onWorkflowApproverBlur(): void {
  setTimeout(() => {
    this.workflowMentionQuery.set(null);
  }, 150);
}

selectWorkflowApprover(
  member: TeamMember,
  input?: HTMLInputElement
): void {
  const current = this.workflowApprovers();

  if (
    current.some(
      existing => String(existing.id) === String(member.id)
    )
  ) {
    return;
  }

  this.workflowApprovers.set([
    ...current,
    member
  ]);

  this.workflowApproverText.set('');
  this.workflowMentionQuery.set(null);
  this.workflowMentionActiveIndex.set(0);
  this.workflowCreateError.set(null);

  if (input) {
    input.value = '';
    input.focus();
  }
}

removeWorkflowApprover(index: number): void {
  this.workflowApprovers.update(
    approvers =>
      approvers.filter((_, i) => i !== index)
  );

  this.workflowCreateError.set(null);
}
canStartWorkflowForSelected(): boolean {
  return this.WORKFLOW &&
         this.documentService.canStartWorkflow(this.selected()?.documentTypeId);
  }

createWorkflowFromFiling(): void {
 
  if (!this.WORKFLOW || !this.canStartWorkflowForSelected()) {
    console.warn('[Filing] WORKFLOW feature is disabled.');
    return;
  }
 
  this.workflowCreateError.set(null);
 
  if (this.workflowApprovers().length < 1) {
    this.workflowCreateError.set(
      this.workflowType() === 'SERIAL_APPROVAL_DYNAMIC'
        ? this.t('FILING.WORKFLOW.MESSAGES.SERIAL_NEEDS_APPROVER')
        : this.t('FILING.WORKFLOW.MESSAGES.PARALLEL_NEEDS_APPROVER')
    );
    return;
  }
 
  this.workflowCreatorOpen.set(false);
  this.workflowApproverText.set('');
  this.workflowMentionQuery.set(null);
  const doc = this.selected();
  if (doc) {
    this.saveDraft(doc);
  }
}
 
updateMagnifier(event: MouseEvent): void {
  if (!this.magnifierEnabled()) {
    this.magnifier.set(null);
    return;
  }

  if (this.fileKind() === 'image') {
    const image = event.currentTarget as HTMLImageElement;
    const container = image.closest('.pdf-view') as HTMLElement | null;
    if (!container || !image.complete || !image.naturalWidth || !image.naturalHeight) {
      this.magnifier.set(null);
      return;
    }

    const rect = image.getBoundingClientRect();
    if (
      rect.width === 0 ||
      rect.height === 0 ||
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      this.magnifier.set(null);
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const left = Math.max(
      0,
      Math.min(
        event.clientX - containerRect.left + 16,
        containerRect.width - this.MAG_WIDTH
      )
    );
    const top = Math.max(
      0,
      Math.min(
        event.clientY - containerRect.top + 16,
        containerRect.height - this.MAG_HEIGHT
      )
    );

    this.magnifier.set({
      left,
      top,
      image: image.currentSrc || image.src,
      backgroundSize: `${rect.width * this.MAG_ZOOM}px ${rect.height * this.MAG_ZOOM}px`,
      backgroundPosition: `${-x * this.MAG_ZOOM}px ${-y * this.MAG_ZOOM}px`,
      highlight: null
    });
    return;
  }

  if (this.fileKind() !== 'pdf' || !this.pdfDocLoaded()) {
    this.magnifier.set(null);
    return;
  }

  const container = event.currentTarget as HTMLElement;
  const containerRect = container.getBoundingClientRect();

  // Find the PDF page currently under the mouse
  const target = event.target as HTMLElement;
  const page = target.closest('.page');

  const canvas = page?.querySelector('canvas') as HTMLCanvasElement | null;

  if (!canvas) {
    this.magnifier.set(null);
    return;
  }

  const rect = canvas.getBoundingClientRect();

  if (
    rect.width === 0 ||
    rect.height === 0 ||
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  ) {
    this.magnifier.set(null);
    return;
  }

  // Cache the canvas image instead of converting it on every mouse move
  if (
    this.magnifierCanvas !== canvas ||
    this.magnifierCanvasWidth !== canvas.width ||
    this.magnifierCanvasHeight !== canvas.height
  ) {
    try {
      this.magnifierImage = canvas.toDataURL('image/png');
      this.magnifierCanvas = canvas;
      this.magnifierCanvasWidth = canvas.width;
      this.magnifierCanvasHeight = canvas.height;
    } catch {
      this.magnifier.set(null);
      return;
    }
  }

  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;

  // Keep the lens slightly offset from the pointer while magnifying from its position.
  const left = Math.max(
    0,
    Math.min(
      event.clientX - containerRect.left + 16,
      containerRect.width - this.MAG_WIDTH
    )
  );

  const top = Math.max(
    0,
    Math.min(
      event.clientY - containerRect.top + 16,
      containerRect.height - this.MAG_HEIGHT
    )
  );

  const scaledWidth = rect.width * this.MAG_ZOOM;
  const scaledHeight = rect.height * this.MAG_ZOOM;
  // Calculate the yellow word highlight inside the magnifier.
  const word = this.wordHighlight();
  let highlight: {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null = null;

  if (word) {
    // wordHighlight coordinates are relative to the PDF viewer.
    // Convert them into coordinates relative to the PDF canvas.
    const wordLeft = word.left - (rect.left - containerRect.left);
    const wordTop = word.top - (rect.top - containerRect.top);

    highlight = {
      left: (wordLeft - x) * this.MAG_ZOOM,
      top: (wordTop - y) * this.MAG_ZOOM,
      width: word.width * this.MAG_ZOOM,
      height: word.height * this.MAG_ZOOM
    };
  }

  this.magnifier.set({
    left,
    top,
    image: this.magnifierImage,
    backgroundSize: `${scaledWidth}px ${scaledHeight}px`,
    backgroundPosition: `${-x * this.MAG_ZOOM}px ${-y * this.MAG_ZOOM}px`,
    highlight
  });
}
// ============================================================
// LOAD ONE DOCUMENT DRAFT FROM EVERSTORE
// ============================================================

private loadDraftFromEverstore(docId: string): Observable<any> {

  const cacheKey = this.draftCacheKey(docId);

  return this.coreApiService.userCacheExists(cacheKey).pipe(

    switchMap((existsResponse: any) => {

      // Draft already exists in Everstore.
      if (existsResponse?.exists) {

        return this.coreApiService.getUserCache(cacheKey).pipe(

          map((response: any) => {

            const rawValue = response?.value;

            const draft =
              typeof rawValue === 'string'
                ? JSON.parse(rawValue)
                : rawValue;

            if (!draft || typeof draft !== 'object') {
              throw new Error(`Invalid draft for document ${docId}`);
            }

            this.draftsByDocumentId.set(docId, draft);

            return draft;
          })
        );
      }

      // No Everstore draft: check the old localStorage entry.
      let legacyDraft: any = null;

      try {
        const raw = localStorage.getItem(this.draftKey(docId));

        legacyDraft = raw ? JSON.parse(raw) : null;

      } catch (error) {
        console.error(
          `[Filing] Failed to read legacy draft for ${docId}:`,
          error
        );
      }

      if (!legacyDraft) {
        return of(null);
      }

      // Migrate old draft to Everstore.
      return this.coreApiService.setUserCache(
        cacheKey,
        legacyDraft
      ).pipe(

        map(() => {

          this.draftsByDocumentId.set(docId, legacyDraft);

          // Remove local copy only after successful migration.
          localStorage.removeItem(this.draftKey(docId));

          console.log(
            `[Filing] Migrated draft for document ${docId}`
          );

          return legacyDraft;
        }),

        catchError((error) => {

          console.error(
            `[Filing] Draft migration failed for ${docId}:`,
            error
          );

          // Keep the old draft in memory and localStorage.
          this.draftsByDocumentId.set(docId, legacyDraft);

          return of(legacyDraft);
        })
      );
    }),

    catchError((error) => {

      console.error(
        `[Filing] Could not load Everstore draft for ${docId}:`,
        error
      );

      // If Everstore is unavailable, use the legacy local draft
      // when one exists. Do not delete or overwrite it.
      try {
        const raw = localStorage.getItem(this.draftKey(docId));
        const legacyDraft = raw ? JSON.parse(raw) : null;

        if (legacyDraft) {
          this.draftsByDocumentId.set(docId, legacyDraft);
          return of(legacyDraft);
        }
      } catch (legacyError) {
        console.error('[Filing] Legacy draft fallback failed:', legacyError);
      }

      return of(null);
    })
  );
}


// ============================================================
// LOAD ALL PENDING DOCUMENT DRAFTS
// ============================================================

private loadDraftsForDocuments(
  docs: StoredDocument[]
): Observable<StoredDocument[]> {

  if (!docs.length) {
    return of([]);
  }

  const draftRequests = docs.map(doc =>
    this.loadDraftFromEverstore(doc.id)
  );

  return forkJoin(draftRequests).pipe(

    map(() => {

      // Drafts are now in memory, so this remains synchronous.
      return this.applyDraftsToDocs(docs);

    })
  );
}

private async loadWorkflowGroups(): Promise<void> {
  this.workflowGroupsLoading.set(true);

  try {
    const response = await firstValueFrom(
      this.coreApiService.getAllWorkflowGroups()
    );

    this.workflowGroups.set(
      (response ?? []).map((group: any) => ({
        id: String(group.id),
        groupName: group.groupName,
        description: group.description ?? ''
      }))
    );

    console.log(
      '[Filing] Workflow groups loaded:',
      this.workflowGroups()
    );

  } catch (error) {
    console.error(
      '[Filing] Failed to load workflow groups:',
      error
    );

    this.workflowGroups.set([]);
    this.workflowGroupMessage.set(
      this.t('FILING.WORKFLOW.MESSAGES.GROUPS_LOAD_FAILED')
    );

  } finally {
    this.workflowGroupsLoading.set(false);
  }
}
async addWorkflowGroupApprovers(): Promise<void> {
  const groupId = this.selectedWorkflowGroupId();

  if (!groupId) {
    this.workflowGroupMessage.set(this.t('FILING.WORKFLOW.MESSAGES.SELECT_GROUP_FIRST'));
    return;
  }

  if (this.workflowApproverPermissionsLoading()) {
    return;
  }

  const readableUsers = this.workflowApproverPermissions();

  if (!readableUsers) {
    this.workflowGroupMessage.set(
      this.t('FILING.WORKFLOW.MESSAGES.PERMISSIONS_NOT_LOADED')
    );
    return;
  }

  this.workflowGroupMembersLoading.set(true);
  this.workflowGroupMessage.set(null);

  try {
    // Get the members of the selected workflow group
    const userIds = await firstValueFrom(
      this.coreApiService.getWorkflowGroupUsers(groupId)
    );

    // Get the application users already loaded by MentionService
    const allMembers = this.mentionService.getAllMembers();

    const existingIds = new Set(
      this.workflowApprovers().map(member => String(member.id))
    );

    // Only add users who have READ_DOC access for this document type
    const eligibleMembers = (userIds ?? [])
      .map(userId => String(userId))
      .filter(userId => readableUsers.has(userId))
      .map(userId =>
        allMembers.find(member => String(member.id) === userId)
      )
      .filter((member): member is TeamMember => !!member)
      .filter(member => !existingIds.has(String(member.id)));

    if (eligibleMembers.length === 0) {
      this.workflowGroupMessage.set(
        this.t('FILING.WORKFLOW.MESSAGES.NO_NEW_MEMBERS')
      );
      return;
    }

    // Add the group members to the existing approver list
    this.workflowApprovers.update(current => [
      ...current,
      ...eligibleMembers
    ]);

    this.workflowCreateError.set(null);

    const skippedCount =
      (userIds?.length ?? 0) -
      eligibleMembers.length -
      (userIds ?? []).filter(id => existingIds.has(String(id))).length;

    if (skippedCount > 0) {
      this.workflowGroupMessage.set(
        this.t('FILING.WORKFLOW.MESSAGES.ADDED_WITH_SKIPPED', { added: eligibleMembers.length, skipped: skippedCount })
      );
    } else {
      this.workflowGroupMessage.set(
        this.t('FILING.WORKFLOW.MESSAGES.ADDED', { added: eligibleMembers.length })
      );
    }

    console.log(
      '[Filing] Group approvers added:',
      eligibleMembers
    );

  } catch (error) {
    console.error(
      '[Filing] Failed to add group approvers:',
      error
    );

    this.workflowGroupMessage.set(
      this.t('FILING.WORKFLOW.MESSAGES.GROUP_MEMBERS_LOAD_FAILED')
    );

  } finally {
    this.workflowGroupMembersLoading.set(false);
  }
}
}
