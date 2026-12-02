import { Component, OnInit, inject, signal, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import {
  LucideAngularModule,
  Upload,
  FileText,
  Image as ImageIcon,
  Video,
  Mail,
  Trash2,
  Plus,
  CheckCircle2,
  FolderOpen,
  Sparkles,
  FilePlus2,
} from 'lucide-angular';

import { DocumentService } from '../../../service/DocumentService/document-service';
import { AutoFilingResult, AutoFilingService } from '../../../service/AutoFilingService/auto-filing-service';
import { StoredDocument } from '../../../models/document.model';
import { CoreApiService, DocumentType } from '../../../service/CoreApiService/core-api-service';
import { concatMap, filter, finalize, from, lastValueFrom, tap } from 'rxjs';
import { HttpEventType } from '@angular/common/http';
import { FilesystemWatcherService, WatchedFilesystemFile, WatcherStatus } from '../../../service/FilesystemWatcherService/filesystem-watcher-service';

export interface FilesystemWatcher {
  id: string;
  path: string;
  /** Name of the picked folder (shown as tooltip). Older saved watchers fall back to the last path segment. */
  folderName?: string;
  status: WatcherStatus;
  documentTypeId: number | null;
  documentTypeName: string;
  aiEnabled: boolean;
  /** AI-index and file the record automatically (no Filing page step). Needs aiEnabled. */
  autoFile?: boolean;
}

/*==================================================
filesystem watchers -> localStorage
==================================================*/

const WATCHERS_STORAGE_KEY = 'addContent.filesystemWatchers';
const WATCHER_SUBMISSIONS_STORAGE_KEY = 'addContent.watcherSubmissions';

interface WatcherSubmission {
  id: number;
  documentType: string;
  aiIndex: boolean;
}

export interface WatcherActivity {
  /** Files waiting in the auto-upload queue. */
  pending: number;
  /** File currently being processed. */
  current: string | null;
  /** What is happening to `current`. */
  stage: 'uploading' | 'indexing' | null;
  /** Records filed automatically since the page was opened. */
  filed: number;
  /** Uploaded files that could not be auto-filed; they wait in the Filing queue. */
  needsReview: { name: string; reason: string }[];
  /** Files uploaded (and removed from the folder) since the page was opened. */
  uploaded: number;
  /** Files that failed after all retries — shown with a Retry button. */
  failed: WatchedFilesystemFile[];
}

const EMPTY_ACTIVITY: WatcherActivity = { pending: 0, current: null, stage: null, uploaded: 0, filed: 0, needsReview: [], failed: [] };
const MAX_UPLOAD_ATTEMPTS = 3;

const DEFAULT_WATCHERS: FilesystemWatcher[] = [
  {
    id: crypto.randomUUID(),
    path: '\\\\fileserver\\ingest\\finance-invoices',
    status: 'Healthy',
    documentTypeId: null,
    documentTypeName: 'Finance / Invoice',
    aiEnabled: true
  },
  {
    id: crypto.randomUUID(),
    path: 'D:\\ScanDrop\\ExamResults',
    status: 'Idle',
    documentTypeId: null,
    documentTypeName: 'Exam Results',
    aiEnabled: true
  }
];

function loadStoredWatchers(): FilesystemWatcher[] {
  try {
    const raw = localStorage.getItem(WATCHERS_STORAGE_KEY);

    if (!raw) {
      return DEFAULT_WATCHERS;
    }

    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_WATCHERS;
  } catch (err) {
    console.error('Failed to read saved filesystem watchers, falling back to defaults', err);
    return DEFAULT_WATCHERS;
  }
}

function saveWatchers(watchers: FilesystemWatcher[]): void {
  try {
    localStorage.setItem(WATCHERS_STORAGE_KEY, JSON.stringify(watchers));
  } catch (err) {
    console.error('Failed to save filesystem watchers', err);
  }
}

export interface UploadDocument {
  file: File;
  name: string;
  size: string;
  kind: 'pdf' | 'image' | 'video' | 'office' | 'eml' | 'unknown';
}

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'tiff', 'tif'];
const VIDEO_EXT = ['mp4', 'webm', 'mov', 'avi', 'mkv', 'm4v'];
const OFFICE_EXT = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
const EMAIL_EXT = ['eml', 'msg'];

export const ACCEPTED_UPLOAD_TYPES =
  '.pdf,.jpg,.jpeg,.png,.gif,.webp,.bmp,.svg,.tiff,.tif,' +
  '.mp4,.webm,.mov,.avi,.mkv,.m4v,' +
  '.doc,.docx,.xls,.xlsx,.ppt,.pptx,' +
  '.eml,.msg';

@Component({
  selector: 'app-add-content',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    LucideAngularModule
  ],
  templateUrl: './add-content.html',
  styleUrl: './add-content.scss'
})
export class AddContent implements OnInit {

  private documentService = inject(DocumentService);
  private coreApi = inject(CoreApiService);
  private router = inject(Router);
  private autoFiling = inject(AutoFilingService);
  private filesystemWatcher = inject(FilesystemWatcherService);
  private translate = inject(TranslateService);

  readonly Upload = Upload;
  readonly FileText = FileText;
  readonly ImageIcon = ImageIcon;
  readonly Video = Video;
  readonly Mail = Mail;
  readonly Trash2 = Trash2;
  readonly Plus = Plus;
  readonly CheckCircle2 = CheckCircle2;
  readonly FolderOpen = FolderOpen;
  readonly Sparkles = Sparkles;
  readonly FilePlus2 = FilePlus2;


  readonly acceptedTypes = ACCEPTED_UPLOAD_TYPES;

  documents = signal<UploadDocument[]>([]);
  openFilingQueue = signal(true);
  dragActive = signal(false);

  showUploadProgress = false;
  uploadProgress = {
    currentIndex: 0,
    totalFiles: 0,
    currentFileName: '',
    currentFilePercent: 0,
    overallPercent: 0
  };

  private updateOverallProgress() {
    const { currentIndex, totalFiles, currentFilePercent } = this.uploadProgress;
    const completed = currentIndex;
    const inProgressFraction = currentFilePercent / 100;
    const done = currentIndex < totalFiles ? completed + inProgressFraction : completed;
    this.uploadProgress.overallPercent = Math.round((done / totalFiles) * 100);
  }

  /*==================================================
  DOCUMENT TYPES (loaded from the rule engine, same
  source used across Filing / Classification)
  ==================================================*/

    get docTypes(): DocumentType[] {
      return this.documentService.docTypes().filter(type => {
        const permissions = String(type.permissions ?? '')
          .split(/\s+/)
          .filter(Boolean);

        return permissions.includes('CREATE_DOC');
      });
    }

async ngOnInit(): Promise<void> {
  this.documentService.loadDocumentTypes().subscribe({
    error: (err) => console.error('Failed to load document types', err)
  });

  // Same as the Filing page: read the feature flags (GROQ_INDEXING ...) when the page opens,
  // BEFORE the watchers resume, so files found on startup are indexed with the right path.
  await this.autoFiling.refreshFeatures();

  await this.resumeWatchers();
}

  /** Watchers whose handle exists but lost browser permission (needs a click to reconnect). */
  watchersNeedingReconnect = signal<Set<string>>(new Set());

  private async resumeWatchers(): Promise<void> {
    for (const watcher of this.watchers()) {
      const result = await this.filesystemWatcher.resume(
        watcher,
        (id, status) => this.setWatcherStatus(id, status),
        (id, files) => this.recordNewFiles(id, files),
        (id, files) => this.recordNewFiles(id, files),
      );

      if (result === 'needs-reconnect') {
        this.watchersNeedingReconnect.update(current => new Set(current).add(watcher.id));
      }
    }
  }

  needsReconnect(id: string): boolean {
    return this.watchersNeedingReconnect().has(id);
  }

  async reconnectWatcher(watcher: FilesystemWatcher): Promise<void> {
    const reconnected = await this.filesystemWatcher.reconnect(
      watcher,
      (id, status) => this.setWatcherStatus(id, status),
      (id, files) => this.recordNewFiles(id, files),
      (id, files) => this.recordNewFiles(id, files),
    );

    if (reconnected) {
      this.watchersNeedingReconnect.update(current => {
        const next = new Set(current);
        next.delete(watcher.id);
        return next;
      });
    }
  }

  /*==================================================
  FILESYSTEM WATCHERS (persisted to localStorage so
  saved queues survive a page refresh)
  ==================================================*/

  watchers = signal<FilesystemWatcher[]>(loadStoredWatchers());
  /** Auto-upload progress per watcher (drives the tags in the watcher list). */
  watcherActivity = signal<Record<string, WatcherActivity>>({});
  private readonly uploadQueues = new Map<string, WatchedFilesystemFile[]>();
  private readonly activeUploads = new Set<string>();

  constructor() {
    // Runs once immediately, then again every time watchers() changes —
    // keeps localStorage in sync automatically, no manual save() calls
    // needed at each mutation site (create/remove).
    effect(() => {
      saveWatchers(this.watchers());
    });
  }

  showAddQueueForm = signal(false);

  newQueueLocation = signal('');
  newQueueDocType = signal<DocumentType | null>(null);
  newQueueAiEnabled = signal(true);
  newQueueAutoFile = signal(true);
  queueLocationTouched = signal(false);
  private selectedDirectoryHandle: FileSystemDirectoryHandle | null = null;
  private selectedFolderFiles: File[] = [];
  private selectedFolderName: string | null = null;
  private readonly LAST_PREFIX_KEY = 'addContent.lastFolderPrefix';

  /** Removes an accidentally repeated drive prefix, e.g. C:\\...\\C:\\... . */
  private normalizeLocationPath(path: string): string {
    const normalized = path.trim().replace(/\//g, '\\');
    const drivePrefixes = [...normalized.matchAll(/[a-zA-Z]:\\/g)];
    const lastPrefix = drivePrefixes.at(-1);

    return lastPrefix?.index !== undefined
      ? normalized.slice(lastPrefix.index)
      : normalized;
  }

  private getLastFolderPrefix(): string {
    try {
      return this.normalizeLocationPath(localStorage.getItem(this.LAST_PREFIX_KEY) || '');
    } catch {
      return '';
    }
  }

  private saveLastFolderPrefix(fullPath: string, folderName: string): void {
    const normalized = this.normalizeLocationPath(fullPath);
    if (normalized.toLowerCase().endsWith(folderName.toLowerCase())) {
      const prefix = normalized.substring(0, normalized.length - folderName.length);
      try {
        localStorage.setItem(this.LAST_PREFIX_KEY, prefix);
      } catch (err) {
        console.error('Failed to save last folder prefix', err);
      }
    }
  }

  openAddQueueForm(): void {
    if (this.showAddQueueForm()) {
      return;
    }

    this.showAddQueueForm.set(true);
    this.resetQueueForm();
  }

  cancelAddQueue(): void {
    this.showAddQueueForm.set(false);
    this.resetQueueForm();
  }

  private resetQueueForm(): void {
    this.newQueueLocation.set('');
    this.newQueueDocType.set(this.docTypes[0] ?? null);
    this.newQueueAiEnabled.set(true);
    this.newQueueAutoFile.set(true);
    this.queueLocationTouched.set(false);
    this.selectedDirectoryHandle = null;
    this.selectedFolderFiles = [];
    this.selectedFolderName = null;
  }

  onQueueLocationChange(value: string): void {
    this.newQueueLocation.set(value);
  }

  onQueueDocTypeChange(value: DocumentType | null): void {
    this.newQueueDocType.set(value);
  }

  toggleQueueAi(): void {
    this.newQueueAiEnabled.update(v => !v);
  }

  toggleQueueAutoFile(): void {
    this.newQueueAutoFile.update(v => !v);
  }

  /** Auto-file only makes sense together with AI indexing. */
  isAutoFile(watcher: FilesystemWatcher): boolean {
    return !!watcher.autoFile && watcher.aiEnabled && watcher.documentTypeId !== null;
  }

  toggleWatcherAutoFile(watcher: FilesystemWatcher): void {
    this.watchers.update(current => current.map(item =>
      item.id === watcher.id ? { ...item, autoFile: !item.autoFile } : item,
    ));
  }

  goToFiling(): void {
    void this.router.navigate(['/filing']);
  }

  async browseFolder(input: HTMLInputElement): Promise<void> {
    const directoryPicker = (window as Window & {
      showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;

    if (directoryPicker) {
      try {
        // readwrite: uploaded files are removed from the folder afterwards
        const directory = await directoryPicker.call(window, { mode: 'readwrite' });
        this.selectedDirectoryHandle = directory;
        this.selectedFolderFiles = [];
        this.selectedFolderName = directory.name;

        if (!this.newQueueLocation().trim()) {
          this.newQueueLocation.set(this.getLastFolderPrefix() + directory.name);
        }
        return;
      } catch (err) {
        if ((err as DOMException).name !== 'AbortError') {
          console.error('Could not open the folder picker', err);
        }
        return;
      }
    }

    input.click();
  }

  folderSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files;

    if (!files || files.length === 0) {
      return;
    }
 const topFolderName = files[0].webkitRelativePath.split('/')[0];

    this.selectedDirectoryHandle = null;
    this.selectedFolderFiles = Array.from(files);
    this.selectedFolderName = topFolderName;
    if (!this.newQueueLocation().trim()) {
      this.newQueueLocation.set(this.getLastFolderPrefix() + topFolderName);
    }
    input.value = '';
  }

  get isQueueFormValid(): boolean {
    return this.newQueueLocation().trim().length > 0 && this.newQueueDocType() !== null;
  }

  createQueue(): void {
    this.queueLocationTouched.set(true);

    if (!this.isQueueFormValid) {
      return;
    }

    if (!this.selectedDirectoryHandle && this.selectedFolderFiles.length === 0) {
      console.warn('[Filesystem Watcher] Please choose a real folder using Browse so the watcher can keep reading new files later.');
      return;
    }

    const docType = this.newQueueDocType()!;

    const watcher: FilesystemWatcher = {
      id: crypto.randomUUID(),
      path: this.normalizeLocationPath(this.newQueueLocation()),
      folderName: this.selectedFolderName ?? undefined,
      status: 'Idle',
      documentTypeId: docType.id,
      documentTypeName: docType.name,
      aiEnabled: this.newQueueAiEnabled(),
      autoFile: this.newQueueAiEnabled() && this.newQueueAutoFile(),
    };

    console.info('[Filesystem Watcher] Queue created', {
      location: watcher.path,
      documentType: watcher.documentTypeName,
      aiIndex: watcher.aiEnabled,
      folderPermissionGranted: !!this.selectedDirectoryHandle || this.selectedFolderFiles.length > 0,
    });

    if (this.selectedFolderName) {
      this.saveLastFolderPrefix(watcher.path, this.selectedFolderName);
    }

    this.watchers.update(current => [watcher, ...current]);

    const directoryHandle = this.selectedDirectoryHandle;
    const selectedFiles = this.selectedFolderFiles;

    if (directoryHandle) {
      this.startWatching(watcher, directoryHandle);
    } else if (selectedFiles.length > 0) {
      // One-time snapshot fallback: uploads once, but cannot keep watching or delete files.
      this.recordNewFiles(watcher.id, selectedFiles.map(file => ({
        name: file.name,
        file,
        signature: `${file.size}:${file.lastModified}`,
      })));
      console.warn('[Filesystem Watcher] This path was added from a file snapshot only. Future files will not be detected until the real folder is picked again.');
    }

    this.showAddQueueForm.set(false);
    this.resetQueueForm();
  }

  removeWatcher(id: string): void {
    this.filesystemWatcher.stop(id);
    void this.filesystemWatcher.deleteHandle(id);
    this.filesystemWatcher.clearUploaded(id);
    this.uploadQueues.delete(id);
    this.watchers.update(current => current.filter(w => w.id !== id));
    this.watcherActivity.update(current => {
      const { [id]: _removed, ...remaining } = current;
      return remaining;
    });
    this.watchersNeedingReconnect.update(current => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }

  private startWatching(watcher: FilesystemWatcher, directory: FileSystemDirectoryHandle): void {
    this.filesystemWatcher.watch(
      watcher,
      directory,
      (id, status) => this.setWatcherStatus(id, status),
      (id, files) => this.recordNewFiles(id, files),
      (id, files) => this.recordNewFiles(id, files),
    );
  }

  /*==================================================
  AUTO UPLOAD — every file the watcher reports is queued
  and uploaded one by one. After the backend answers OK the
  file is removed from the watched folder.
  ==================================================*/

  activityFor(watcherId: string): WatcherActivity {
    return this.watcherActivity()[watcherId] ?? EMPTY_ACTIVITY;
  }

  /** Tooltip text for the watcher path: the picked folder's name. */
  folderNameOf(watcher: FilesystemWatcher): string {
    if (watcher.folderName) {
      return watcher.folderName;
    }
    const parts = watcher.path.split(/[\\/]+/).filter(Boolean);
    return parts.at(-1) ?? watcher.path;
  }

  private updateActivity(watcherId: string, patch: Partial<WatcherActivity>): void {
    this.watcherActivity.update(current => ({
      ...current,
      [watcherId]: { ...(current[watcherId] ?? EMPTY_ACTIVITY), ...patch },
    }));
  }

  private recordNewFiles(watcherId: string, files: WatchedFilesystemFile[]): void {
    const queue = this.uploadQueues.get(watcherId) ?? [];
    const failed = this.activityFor(watcherId).failed;
    const currentKey = this.activityFor(watcherId).current;

    for (const file of files) {
      // same name + same content already queued -> skip; same name with NEW content -> replace
      const queuedIndex = queue.findIndex(item => item.name === file.name);
      if (queuedIndex >= 0) {
        if (queue[queuedIndex].signature !== file.signature) {
          queue[queuedIndex] = file;
        }
        continue;
      }
      if (currentKey === file.name) {
        // currently uploading this name; the new version is picked up on the next scan
        // because the old one is only deleted when its signature still matches.
        queue.push(file);
        continue;
      }
      if (failed.some(item => item.name === file.name && item.signature === file.signature)) {
        continue;
      }
      queue.push(file);
    }

    this.uploadQueues.set(watcherId, queue);
    this.updateActivity(watcherId, {
      pending: queue.length,
      failed: failed.filter(item => !files.some(file => file.name === item.name)),
    });
    void this.processUploadQueue(watcherId);
  }

  retryFailed(watcher: FilesystemWatcher): void {
    const failed = this.activityFor(watcher.id).failed;
    if (!failed.length) {
      return;
    }
    this.updateActivity(watcher.id, { failed: [] });
    this.recordNewFiles(watcher.id, failed);
  }

  private async processUploadQueue(watcherId: string): Promise<void> {
    if (this.activeUploads.has(watcherId) || !this.watchers().some(w => w.id === watcherId)) {
      return;
    }

    this.activeUploads.add(watcherId);
    try {
      let queue = this.uploadQueues.get(watcherId) ?? [];
      while (queue.length) {
        // re-read each time: the Auto-file switch can be toggled while files are queued
        const watcher = this.watchers().find(w => w.id === watcherId);
        if (!watcher) {
          return;
        }

        const item = queue.shift()!;
        this.updateActivity(watcherId, { pending: queue.length, current: item.name, stage: 'uploading' });

        // 1) upload_pending (retries)
        const upload = await this.uploadWithRetry(watcher, item);
        if (!upload) {
          this.updateActivity(watcherId, { failed: [...this.activityFor(watcherId).failed, item] });
          queue = this.uploadQueues.get(watcherId) ?? [];
          continue;
        }

        const { fresh, pendingId } = upload;

        // Remember it immediately, so the file can never be uploaded twice.
        this.filesystemWatcher.markUploaded(watcherId, fresh.name, fresh.signature);

        // AI needs the bytes AFTER the file is gone from the folder, so keep an in-memory copy first.
        const autoFile = this.isAutoFile(watcher);
        let aiFile: File | null = null;
        let copyError: string | null = null;
        if (autoFile) {
          try {
            aiFile = await this.copyToMemory(fresh.file);
          } catch (err) {
            console.error('[Filesystem Watcher] Could not keep an in-memory copy for AI indexing', err);
            copyError = this.translate.instant('ADD_CONTENT.WATCHERS.COPY_FAILED');
          }
        }

        // upload_pending succeeded -> remove from the watched folder RIGHT NOW (independent of AI indexing)
        await this.filesystemWatcher.removeFile(watcherId, fresh.name, fresh.signature);

        // AI index + file record, from the in-memory copy (no Filing page)
        let outcome: AutoFilingResult | null = null;
        if (autoFile) {
          if (aiFile) {
            this.updateActivity(watcherId, { stage: 'indexing' });
            outcome = await this.autoFiling.fileUploaded({
              pendingId,
              file: aiFile,
              documentType: { id: watcher.documentTypeId!, name: watcher.documentTypeName },
            });
          } else {
            outcome = {
              status: 'needs-review',
              reason: copyError ?? this.translate.instant('ADD_CONTENT.WATCHERS.COPY_FAILED'),
            };
          }
        }

        const activity = this.activityFor(watcherId);
        this.updateActivity(watcherId, {
          uploaded: activity.uploaded + 1,
          filed: activity.filed + (outcome?.status === 'filed' ? 1 : 0),
          needsReview: outcome?.status === 'needs-review'
            ? [...activity.needsReview, { name: fresh.name, reason: outcome.reason }]
            : activity.needsReview,
        });

        if (!this.watchers().some(w => w.id === watcherId)) {
          return;
        }
        queue = this.uploadQueues.get(watcherId) ?? [];
      }
    } finally {
      this.activeUploads.delete(watcherId);
      this.updateActivity(watcherId, {
        current: null,
        stage: null,
        pending: (this.uploadQueues.get(watcherId) ?? []).length,
      });
    }
  }

  /** Only the upload is retried — never the AI step — so a file can never be uploaded twice. */
  private async uploadWithRetry(
    watcher: FilesystemWatcher,
    item: WatchedFilesystemFile,
  ): Promise<{ fresh: WatchedFilesystemFile; pendingId: string } | null> {
    for (let attempt = 1; attempt <= MAX_UPLOAD_ATTEMPTS; attempt++) {
      // fresh File each attempt (old one can go stale); snapshot-fallback files have no handle
      const fresh = (await this.filesystemWatcher.readFile(watcher.id, item.name)) ?? item;

      try {
        const event = await lastValueFrom(
          this.coreApi.uploadPending(fresh.file).pipe(
            filter(e => e.type === HttpEventType.Response),
          ),
        );
        const response = this.parseUploadResponse((event as { body?: unknown }).body);

        if (response?.status !== 'OK' || !response.id) {
          throw new Error('upload_pending did not return status OK');
        }

        // Filing page needs this to restore the document type of the pending document
        this.saveWatcherSubmission({
          id: response.id,
          documentType: watcher.documentTypeName,
          aiIndex: watcher.aiEnabled,
        });

        return { fresh, pendingId: String(response.id) };
      } catch (err) {
        console.error(`[Filesystem Watcher] Upload failed (${attempt}/${MAX_UPLOAD_ATTEMPTS}): ${item.name}`, err);
        if (attempt < MAX_UPLOAD_ATTEMPTS) {
          await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
        }
      }
    }
    return null;
  }

  private async copyToMemory(file: File): Promise<File> {
    return new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified });
  }

  private parseUploadResponse(body: unknown): { status?: string; id?: number; fileName?: string } | null {
    if (typeof body === 'object' && body !== null) {
      return body as { status?: string; id?: number; fileName?: string };
    }

    try {
      return JSON.parse(String(body));
    } catch {
      console.error('[Filesystem Watcher] Invalid upload_pending response', body);
      return null;
    }
  }

  private saveWatcherSubmission(submission: WatcherSubmission): void {
    try {
      const saved: WatcherSubmission[] = JSON.parse(
        localStorage.getItem(WATCHER_SUBMISSIONS_STORAGE_KEY) || '[]',
      );
      localStorage.setItem(
        WATCHER_SUBMISSIONS_STORAGE_KEY,
        JSON.stringify([submission, ...saved.filter(item => item.id !== submission.id)]),
      );
    } catch (err) {
      console.error('[Filesystem Watcher] Failed to save submission metadata', err);
    }
  }

  private setWatcherStatus(id: string, status: WatcherStatus): void {
    this.watchers.update(current => current.map(watcher => watcher.id === id ? { ...watcher, status } : watcher));
  }

  watcherStatusClass(status: WatcherStatus): string {
    switch (status) {
      case 'Healthy': return 'success';
      case 'Idle': return 'idle';
      case 'Error': return 'error';
      default: return '';
    }
  }

  /** Translation key for the status label. Unknown statuses are returned as-is (the pipe shows them unchanged). */
  watcherStatusKey(status: WatcherStatus): string {
    return ['Healthy', 'Idle', 'Error'].includes(status)
      ? `ADD_CONTENT.STATUS.${status}`
      : status;
  }

  browseFiles(input: HTMLInputElement): void {
    input.click();
  }

  filesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files) {
      return;
    }
    this.addFiles(Array.from(input.files));
    input.value = '';
  }

  dragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(true);
  }

  dragLeave(): void {
    this.dragActive.set(false);
  }

  dropFiles(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
    if (!event.dataTransfer?.files) {
      return;
    }
    this.addFiles(Array.from(event.dataTransfer.files));
  }

  /*==================================================
  FILE TYPE DETECTION (extension based — file.type
  is unreliable for .eml/.msg/.docx across browsers/OS)
  ==================================================*/

  private getExtension(name: string): string {
    const lower = name.toLowerCase();
    const dotIndex = lower.lastIndexOf('.');
    return dotIndex >= 0 ? lower.substring(dotIndex + 1) : '';
  }

  private getFileKind(name: string): UploadDocument['kind'] {
    const ext = this.getExtension(name);

    if (ext === 'pdf') return 'pdf';
    if (IMAGE_EXT.includes(ext)) return 'image';
    if (VIDEO_EXT.includes(ext)) return 'video';
    if (OFFICE_EXT.includes(ext)) return 'office';
    if (EMAIL_EXT.includes(ext)) return 'eml';
    return 'unknown';
  }

  getFileIcon(kind: UploadDocument['kind']) {
    switch (kind) {
      case 'image': return this.ImageIcon;
      case 'video': return this.Video;
      case 'eml': return this.Mail;
      default: return this.FileText;
    }
  }

  private addFiles(files: File[]): void {
    const current = [...this.documents()];
    const rejected: string[] = [];

    files.forEach(file => {
      const kind = this.getFileKind(file.name);

      if (kind === 'unknown') {
        rejected.push(file.name);
        return;
      }

      const exists = current.some(doc =>
        doc.name === file.name &&
        doc.file.size === file.size
      );

      if (exists) {
        return;
      }

      current.push({
        file,
        name: file.name,
        size: this.formatSize(file.size),
        kind
      });
    });

    if (rejected.length) {
      alert(this.translate.instant('ADD_CONTENT.UPLOAD.UNSUPPORTED_TYPE', { names: rejected.join(', ') }));
    }

    this.documents.set(current);
  }

  removeFile(index: number): void {
    const docs = [...this.documents()];
    docs.splice(index, 1);
    this.documents.set(docs);
  }

  toggleQueue(): void {
    this.openFilingQueue.update(v => !v);
  }

  addDocuments(): void {
    if (!this.documents().length) return;

    const items = this.documents();
    this.uploadProgress = { currentIndex: 0, totalFiles: items.length, currentFileName: '', currentFilePercent: 0, overallPercent: 0 };
    this.showUploadProgress = true;

    const docs: StoredDocument[] = [];

    from(items).pipe(
      concatMap((item, index) =>
        this.coreApi.uploadPending(item.file).pipe(
          tap((event) => {
            if (event.type === HttpEventType.UploadProgress && event.total) {
              this.uploadProgress.currentFileName = item.name;
              this.uploadProgress.currentFilePercent = Math.round((event.loaded / event.total) * 100);
              this.updateOverallProgress();
            }

            if (event.type === HttpEventType.Response) {
              this.uploadProgress.currentIndex = index + 1;
              this.uploadProgress.currentFilePercent = 100;
              this.updateOverallProgress()

              const id = crypto.randomUUID();
              this.documentService.storeFile(id, item.file);
              docs.push({
                id, name: item.name, size: item.file.size, sizeText: item.size,
                uploadedAt: new Date(), status: 'Pending',
                openQueue: this.openFilingQueue(), fieldValues: {}, notes: []
              });
            }
          })
        )
      ),
      finalize(() => {
        this.showUploadProgress = false;
      })
    ).subscribe({
      next: () => {},
      complete: () => {
        this.documents.set([]);
        if (this.openFilingQueue()) {
          this.router.navigate(['/filing']);
        }
      },
      error: (err) => console.error('Upload failed:', err)
    });
  }

  private formatSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} Bytes`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  }
}