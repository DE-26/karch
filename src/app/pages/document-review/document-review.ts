import { Component, OnDestroy, OnInit, inject, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { NgxExtendedPdfViewerComponent, NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';

import { CoreApiService, MetaDataType, DocumentType,DocumentVersion, WorkflowDefinition, WorkflowInstance } from '../../../service/CoreApiService/core-api-service';
import { BulkSelectionService, SelectedRecord } from '../../../service/BulkSelectionService/bulk-selection-service';
import { MentionService, TeamMember } from '../../../service/MentionService/mention-service';
import { formatToDDMMYYYY } from '../../shared/utils';
import { forkJoin, from, firstValueFrom, map, mergeMap, of, Subscription, toArray } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Router } from '@angular/router';

import { ActivatedRoute } from '@angular/router';
import { formatDocTypeLabel } from '../../shared/utils';
import { LanguageService } from '../../core/language.service';
import { BrowseComponent } from '../../layout/browse/browse.component';
import { DynamicField } from '../../../models/document.model';
import { DynamicFieldsService } from '../../../service/DynamicFieldsService/dynamic-fields.service';
import { NotificationService } from '../../../service/NotificationService/notification-service';
import { DocumentService } from '../../../service/DocumentService/document-service';
import { UserService, GetAllPermissionsResponse } from '../../../service/UserService/user.service';
import { ToastService } from '../../../service/ToastService/toast-service';
import { WorkflowDiagramComponent } from '../../shared/workflow-diagram/workflow-diagram.component';
import { X, Hand, Type, Maximize, MessageSquare, ChevronRight, Clock, Download, FileText, Folder, KeyRound, LucideAngularModule, Tag, User, Workflow, ZoomIn } from 'lucide-angular';
import { MetadataService, ReferenceValue } from '../../../service/MetadataService/metadata.service';

// import { sortByDisplayOrder } from '../../../service/DynamicFieldsService/dynamic-fields.service';

/*==================================================
Right panel is now tabbed: Metadata / Edit / History / Comments.
Edit uses the real MDM rule engine (same pattern as the old
UpdateMetadataComponent). History lazy-loads on first open via
getHistoryByDocumentIdPPIM and is cached per document after that.
Comments stays local-only — no GET/persist endpoint exists yet.

UPDATED: When loaded via ?docId, single doc mode shows comments
on LEFT panel instead of document list.
==================================================*/

type RightTab = 'metadata' | 'edit' | 'versions' | 'history' | 'comments';

interface ReviewComment {
  id: string;
  author: string;
  initials: string;
  color: string;
  createdAt: string;
  text: string;
}

interface MetadataDisplayField {
  label: string;
  value: string;
  verified: boolean;
}

interface HistoryLogEntry {
  created: number;   
  user: string;
  action: string;
  summary: string;
  fields: { key: string; value: string }[];
}

interface HistoryLogEntry {
  created: number;
  user: string;
  action: string;
  summary: string;
  fields: { key: string; value: string }[];
}

interface WorkflowGroupOption {
  id: string;
  groupName: string;
  description?: string;
}
type DocumentWorkflowType =
  | 'SERIAL_APPROVAL_DYNAMIC'
  | 'PARALLEL_APPROVAL_DYNAMIC';

@Component({
  selector: 'app-document-review',
  standalone: true,
  imports: [CommonModule, FormsModule, NgxExtendedPdfViewerModule, BrowseComponent, LucideAngularModule, WorkflowDiagramComponent, TranslateModule],
  templateUrl: './document-review.html',
  styleUrl: './document-review.scss'
})
export class DocumentReview implements OnInit, OnDestroy {

  private readonly api = inject(CoreApiService);
  private readonly bulkSelection = inject(BulkSelectionService);
  private readonly mentionService = inject(MentionService);
  private readonly notificationService = inject(NotificationService);
  private readonly documentService = inject(DocumentService);
  private readonly userService = inject(UserService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly lang = inject(LanguageService);

  /** Shortcut for translate.instant — used for toasts, errors and labels built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }
  private previewSubscription?: Subscription;
  private router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly metadataApi = inject(MetadataService);

  readonly Download = Download;
  readonly MessageSquare = MessageSquare;
  readonly Hand = Hand;
  readonly XIcon = X;
  readonly TypeIcon = Type;
  readonly Maximize = Maximize;
  readonly Workflow = Workflow;
  readonly Folder = Folder;
  readonly ChevronRight = ChevronRight;
  readonly FileText = FileText;
  readonly Clock = Clock;
  readonly User = User;
  readonly KeyRound = KeyRound;
  readonly Tag = Tag;
  readonly ZoomIn = ZoomIn;

  /*==================================================
  DOCUMENT LIST (left panel)
  ==================================================*/

  readonly selectedRecords = this.bulkSelection.selectedRecords;
  readonly activeRecordId = signal<string | null>(null);
  readonly singleDocMode = signal(false);
  readonly standaloneRecord = signal<SelectedRecord | null>(null);

  readonly logs = signal<any[]>([]);
  readonly processedLogs = signal<HistoryLogEntry[]>([]);
  readonly loadingHistory = signal(false);
  private historyLoadedFor: string | null = null;
  private commentsLoadedFor: string | null = null;
  routefrom : string | null = null; 
  readonly loadingComments = signal(false);
  readonly workflowLoading = signal(false);
  WORKFLOW = false;

  readonly hasWorkflow = signal(false);
  readonly workflowLookupLoaded = signal(false);
  readonly workflowLookupError = signal<string | null>(null);
  readonly workflowPopupOpen = signal(false);
  readonly workflowList = signal<WorkflowInstance[]>([]);
  readonly selectedWorkflow = signal<WorkflowInstance | null>(null);
  readonly selectedWorkflowDefinition = signal<WorkflowDefinition | null>(null);
  readonly workflowViewLoading = signal(false);
  readonly workflowViewError = signal<string | null>(null);

readonly workflowActionOpen = signal(false);

readonly workflowType =
  signal<DocumentWorkflowType>('SERIAL_APPROVAL_DYNAMIC');

readonly workflowApproverText = signal('');

readonly workflowApprovers = signal<TeamMember[]>([]);
// Approver selection: individual users or workflow groups
readonly workflowApproverSource = signal<'USER' | 'GROUP'>('USER');

readonly workflowGroups = signal<WorkflowGroupOption[]>([]);
readonly workflowGroupsLoading = signal(false);
readonly workflowGroupSearch = signal('');
readonly selectedWorkflowGroupId = signal('');

readonly workflowGroupMembersLoading = signal(false);
readonly workflowGroupMessage = signal<string | null>(null);
readonly workflowApproverPermissions = signal<Set<string> | null>(null);
readonly workflowApproverPermissionsLoading = signal(false);
private readonly workflowReadableUsersByType = new Map<string, Set<string>>();
private workflowPermissionRequestId = 0;

readonly workflowMentionQuery =
  signal<string | null>(null);

readonly workflowMentionActiveIndex =
  signal(0);

readonly workflowCreateError =
  signal<string | null>(null);

readonly workflowMentionResults =
  computed<TeamMember[]>(() => {

    const query = this.workflowMentionQuery();

    if (query === null) {
      return [];
    }

    const selectedIds = new Set(
      this.workflowApprovers()
        .map(member => String(member.id))
    );

    return this.mentionService
      .searchMembers(query)
      .filter(
        member =>
          (this.workflowApproverPermissions()?.has(String(member.id)) ?? false) &&
          !selectedIds.has(String(member.id))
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

  readonly activeRecord = computed<SelectedRecord | null>(() => {
    if (this.singleDocMode()) {
      return this.standaloneRecord();
    }
    return this.selectedRecords().find(r => r.id === this.activeRecordId()) ?? null;
  });
  
  ngOnInit(): void {

    this.api.getFeature().subscribe({
      next: (res) => {
        this.WORKFLOW =
          typeof res?.WORKFLOW === 'boolean'
            ? res.WORKFLOW
            : String(res?.WORKFLOW).toLowerCase() === 'true';

        console.log('[DocumentReview] WORKFLOW:', this.WORKFLOW);

        if (!this.WORKFLOW) {
          this.hasWorkflow.set(false);
          this.workflowList.set([]);
          this.workflowPopupOpen.set(false);
          this.workflowActionOpen.set(false);
        }
      },
      error: (err) => {
        console.error(
          '[DocumentReview] Failed to load feature configuration:',
          err
        );

        this.WORKFLOW = false;
      }
    });
    // Document Review can be opened directly, so load the shared user directory
    // here before either the comment mentions or workflow approver picker needs it.
    void this.mentionService.ensureMembersLoaded();

      this.documentService.loadDocumentTypes().subscribe({
        error: (err) => {
          console.error('Failed to load document types', err);
        }
      });
    this.routefrom = localStorage.getItem('routefrom');
    const docId = this.route.snapshot.queryParamMap.get('docId');
    if (docId) {
      this.singleDocMode.set(true);
      this.loadRecordById(docId);
      return;
    }

    const first = this.selectedRecords()[0];
    if (first) {
      this.selectRecord(first);
    }

    
    
    
  }

  private loadRecordById(id: string): void {
  const existing = this.bulkSelection.getRecord(id);
  if (existing) {
    this.standaloneRecord.set(existing); 
    this.selectRecord(existing);
    return;
  }

  this.api.getDocumentById(Number(id)).subscribe({
    next: (doc: any) => {
      if (!doc) return;
      const record: SelectedRecord = {
        id: String(doc.id ?? doc.Y_DOCUMENT_ID ?? id),
        fileName: doc.Y_FILENAME ?? 'Untitled',
        docType: formatDocTypeLabel(doc.Y_METADATA_FORM ?? ''),
        metadata: doc
      };
      this.standaloneRecord.set(record);
      this.selectRecord(record);
    },
    error: (err) => console.error('Failed to load document', err)
  });
}

selectRecord(record: SelectedRecord, tab: RightTab = 'metadata'): void {
  this.activeRecordId.set(record.id);
  this.selectedVersionId.set(record.id);
  this.workflowApproverPermissions.set(null);
  this.workflowApprovers.set([]);
  if (this.workflowActionOpen()) void this.loadWorkflowApproverPermissions();
  if (this.WORKFLOW) {
    this.loadWorkflowInformation(record.id);
  }
  this.activeTab.set(tab);

  this.loadPdf(record);
  this.loadMetadataFields(record);
  this.loadDocumentInfoId(record);

  // reset per-document tab state
  this.editFields.set([]);
  this.editValues.set({});
  this.editLoaded = false;

  this.historyLoadedFor = null;
  this.historyEntries.set([]);
  // Reset document versions for the newly selected document.
  this.versionsLoadedFor = null;
  this.documentVersions.set([]);
  this.loadingVersions.set(false);
  this.versionsError.set(null);
  // Selecting a version clears the previous document's list. Start a fresh
  // history load immediately while keeping the caller's selected tab active.
  this.loadDocumentVersions();
  // reset comments to empty (no localStorage load)
  this.commentsLoadedFor = null;
  this.comments.set([]);
  this.newCommentText = '';
  this.mentionQuery.set(null);

  // Load comments immediately when in single doc mode
  if (this.singleDocMode()) {
    this.loadComments();
  }
}

selectDocumentVersion(version: DocumentVersion): void {
  const versionId = Number(version.id);
  if (!Number.isSafeInteger(versionId) || versionId <= 0) {
    this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.VERSION_INVALID_ID'));
    return;
  }

  this.selectedVersionId.set(String(versionId));
  this.api.getDocumentById(versionId).subscribe({
    next: (doc: any) => {
      if (!doc) {
        this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.VERSION_DETAILS'));
        return;
      }

      const record: SelectedRecord = {
        id: String(versionId),
        fileName: doc.Y_FILENAME ?? version.filename ?? 'Untitled',
        docType: formatDocTypeLabel(doc.Y_METADATA_FORM ?? ''),
        metadata: doc
      };

      if (this.singleDocMode()) {
        this.standaloneRecord.set(record);
      } else {
        this.bulkSelection.selectMany([record]);
      }

      // Keep the Versions tab open while refreshing all details for the chosen
      // version and its full version history.
      this.selectRecord(record, 'versions');
    },
    error: err => {
      console.error('[Versions] Failed to load selected version:', err);
      this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.VERSION_DETAILS'));
    }
  });
}

   readonly documentTitle = computed(() => {
    const rec = this.activeRecord();
    return rec ? `${rec.fileName} ` : this.t('DOCUMENT_REVIEW.NO_DOCUMENT_SELECTED_SHORT');
  });

  readonly docTypeLabel = computed(() => this.activeRecord()?.docType ?? '');

  goBack(): void {
    this.router.navigate(['/' + this.routefrom]);
  }

  downloadActiveRecord(): void {
    const record = this.activeRecord();
    if (!record) {
      this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.DOWNLOAD_NO_DOCUMENT'));
      return;
    }

    const documentId = Number(record.id);
    if (!record.id || Number.isNaN(documentId)) {
      this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.DOWNLOAD_NOT_AVAILABLE'));
      return;
    }

    this.api.getDocumentStream(documentId, 'downloadDoc').subscribe({
      next: (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = record.fileName || `record-${documentId}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        this.toast.success(this.t('DOCUMENT_REVIEW.MESSAGES.DOWNLOAD_STARTED'));
      },
      error: () => {
        this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.DOWNLOAD_FAILED'));
      }
    });
  }

  /*==================================================
  RIGHT PANEL TABS
  ==================================================*/

  readonly activeTab = signal<RightTab>('metadata');
// ==================================================
// DOCUMENT VERSION HISTORY
// ==================================================

readonly documentVersions = signal<DocumentVersion[]>([]);
readonly selectedVersionId = signal<string | null>(null);
readonly loadingVersions = signal(false);
readonly versionsError = signal<string | null>(null);
readonly revertingVersionId = signal<number | null>(null);
readonly versionToRestore = signal<DocumentVersion | null>(null);

private versionsLoadedFor: string | null = null;

// Highest version number, regardless of the API's isCurrent flag.
readonly latestVersion = computed<DocumentVersion | null>(() => {
  const versions = this.documentVersions();

  if (!versions.length) {
    return null;
  }

  return [...versions].sort(
    (a, b) => Number(b.versionNo) - Number(a.versionNo)
  )[0];
});

isLatestVersion(version: DocumentVersion): boolean {
  return this.latestVersion()?.id === version.id;
}

isCurrentVersion(version: DocumentVersion): boolean {
  return version.isCurrent === true || String(version.isCurrent).toLowerCase() === 'true';
}

makeVersionCurrent(version: DocumentVersion, event?: Event): void {
  event?.stopPropagation();
  if (this.isCurrentVersion(version) || this.revertingVersionId() !== null) return;

  this.versionToRestore.set(version);
}

cancelRestoreVersion(): void {
  if (this.revertingVersionId() === null) this.versionToRestore.set(null);
}

confirmRestoreVersion(): void {
  const version = this.versionToRestore();
  if (!version || this.revertingVersionId() !== null) return;

  const record = this.activeRecord();
  const oldVersionId = Number(version.id);
  const current = this.documentVersions().find(item => this.isCurrentVersion(item)) ?? this.latestVersion();
  const currentId = Number(current?.id ?? record?.id);

  if (!record || !Number.isSafeInteger(oldVersionId) || oldVersionId <= 0 ||
      !Number.isSafeInteger(currentId) || currentId <= 0) {
    this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.CURRENT_DOCUMENT'));
    this.versionToRestore.set(null);
    return;
  }

  const knownTypeId = this.resolveRestoreDocumentTypeId(record, version, this.documentService.docTypes());
  if (knownTypeId) {
    this.startRestoreVersionUpload(version, record, oldVersionId, currentId, knownTypeId);
    return;
  }

  // Document types load asynchronously when this page opens. Retry the same
  // name-to-ID resolution against a fresh list before reporting a real error.
  this.revertingVersionId.set(oldVersionId);
  this.documentService.loadDocumentTypes().subscribe({
    next: types => {
      const resolvedTypeId = this.resolveRestoreDocumentTypeId(record, version, types);
      if (!resolvedTypeId) {
        this.revertingVersionId.set(null);
        this.versionToRestore.set(null);
        console.error('[Versions] Could not resolve document type for restore', {
          version,
          recordType: record.docType,
          metadata: record.metadata,
          availableTypes: types
        });
        this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.DOCUMENT_TYPE'));
        return;
      }
      this.startRestoreVersionUpload(version, record, oldVersionId, currentId, resolvedTypeId);
    },
    error: err => {
      console.error('[Versions] Failed to load document types for restore:', err);
      this.revertingVersionId.set(null);
      this.versionToRestore.set(null);
      this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.LOAD_DOCUMENT_TYPES'));
    }
  });
}

private resolveRestoreDocumentTypeId(
  record: SelectedRecord,
  version: DocumentVersion,
  types: DocumentType[]
): string | null {
  const metadata = record.metadata ?? {};
  const metadataTypeValues = Object.entries(metadata)
    .filter(([key]) => /metadata.?form|document.?type|doctype|classifytype/i.test(key))
    .flatMap(([, value]) => {
      if (value && typeof value === 'object') {
        const item = value as Record<string, unknown>;
        return [item['id'], item['ID'], item['value'], item['name'], item['formName'], item['form_name']];
      }
      return [value];
    });
  const candidates = [
    metadata['Y_METADATA_FORM_ID'],
    metadata['Y_DOCUMENT_TYPE_ID'],
    metadata['Y_DOCTYPE_ID'],
    metadata['classifyType'],
    metadata['documentTypeId'],
    ...metadataTypeValues,
    this.resolveDocTypeId(record),
    record.docType,
    version.metadataFormName?.formName,
    version.metadataFormName?.name
  ].filter(value => value !== null && value !== undefined && String(value).trim() !== '');

  for (const candidate of candidates) {
    const numeric = Number(candidate);
    if (/^\d+$/.test(String(candidate).trim()) && Number.isSafeInteger(numeric) && numeric > 0) {
      return String(candidate).trim();
    }
  }

  const normalize = (value: unknown) => String(value ?? '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  for (const candidate of candidates) {
    const normalizedCandidate = normalize(candidate);
    const match = types.find(type => normalize(type.name) === normalizedCandidate);
    if (match?.id !== null && match?.id !== undefined && String(match.id).trim()) {
      return String(match.id).trim();
    }
  }

  return null;
}

private startRestoreVersionUpload(
  version: DocumentVersion,
  record: SelectedRecord,
  oldVersionId: number,
  currentId: number,
  documentTypeId: string
): void {
  this.versionToRestore.set(null);
  this.revertingVersionId.set(oldVersionId);
  this.documentService.loadFieldsForType(documentTypeId).subscribe({
    next: fields => {
      // The version endpoint may return metadata under qualified keys such as
      // "Scan_On_Demand.Y_FILED_DATE". Filing/version upload accepts only the
      // plain field names configured for this document type, so whitelist and
      // seed exactly those fields before building the upload payload.
      const sourceMetadata = { ...(record.metadata || {}) };
      for (const field of fields) {
        if (sourceMetadata[field.fieldName] !== undefined) continue;
        const qualifiedKey = Object.keys(sourceMetadata).find(key =>
          key.toLowerCase().endsWith(`.${field.fieldName.toLowerCase()}`)
        );
        if (qualifiedKey) sourceMetadata[field.fieldName] = sourceMetadata[qualifiedKey];
      }

      const seededValues = this.normalizeEditValues(
        fields,
        this.dynamicFieldsSvc.seedValues(fields, sourceMetadata)
      );
      const metadata: Record<string, any> = {};
      fields.forEach(field => {
        const value = seededValues[field.fieldName];
        if (value !== undefined && value !== null && value !== '') {
          metadata[field.fieldName] = value;
        }
      });

      this.api.getDocumentStream(oldVersionId, 'downloadDoc').subscribe({
        next: blob => {
          const fileName = version.filename || `document-${oldVersionId}`;
          const file = new File([blob], fileName, { type: version.mimeType || blob.type || 'application/octet-stream' });
          const existingAiIndex = record.metadata?.['Y_AIINDEX'];
          const docInfo = {
            document_id: currentId,
            classifyType: documentTypeId,
            aiIndex: existingAiIndex === true || String(existingAiIndex).toLowerCase() === 'true',
            metadata
          };
          const formData = new FormData();
          formData.append('docInfo', JSON.stringify(docInfo));
          formData.append('file', file, file.name);

          this.api.injestNewVersion(formData).subscribe({
            next: (response: any) => {
              this.revertingVersionId.set(null);
              const newId = Number(response?.id ?? response?.data?.id);
              if (Number.isSafeInteger(newId) && newId > 0) {
                this.reloadReviewForDocument(newId);
              } else {
                this.loadVersionsAgain();
                this.toast.success(this.t('DOCUMENT_REVIEW.MESSAGES.VERSION_RESTORED'));
              }
            },
            error: err => {
              console.error('[Versions] Failed to restore version:', err);
              this.revertingVersionId.set(null);
              this.toast.error(err?.error?.message || this.t('DOCUMENT_REVIEW.ERRORS.RESTORE_VERSION'));
            }
          });
        },
        error: err => {
          console.error('[Versions] Failed to download version for restore:', err);
          this.revertingVersionId.set(null);
          this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.DOWNLOAD_VERSION'));
        }
      });
    },
    error: err => {
      console.error('[Versions] Failed to load metadata fields for restore:', err);
      this.revertingVersionId.set(null);
      this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.VERSION_METADATA'));
    }
  });
}

formatVersionSize(bytes: number | null): string {
  if (bytes === null || bytes === undefined || bytes < 0) {
    return this.t('DOCUMENT_REVIEW.VERSIONS.UNKNOWN_SIZE');
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
private loadDocumentVersions(): void {
  const record = this.activeRecord();

  if (!record) {
    return;
  }

  const documentId = Number(record.id);

  if (!documentId || Number.isNaN(documentId)) {
    this.versionsError.set(this.t('DOCUMENT_REVIEW.ERRORS.INVALID_DOCUMENT_ID'));
    return;
  }

  this.loadingVersions.set(true);
  this.versionsError.set(null);
  this.fetchVersionHistory(documentId, String(record.id), new Set<number>());
}

private fetchVersionHistory(
  requestDocumentId: number,
  selectedDocumentId: string,
  visitedDocumentIds: Set<number>
): void {
  if (visitedDocumentIds.has(requestDocumentId)) {
    this.finishVersionHistoryLoad(selectedDocumentId, []);
    return;
  }
  visitedDocumentIds.add(requestDocumentId);

  this.api.getDocumentVersions(requestDocumentId).subscribe({
    next: (response) => {
      const versions = Array.isArray(response) ? response : [];
      const sortedVersions = [...versions].sort(
        (a, b) => Number(b.versionNo) - Number(a.versionNo)
      );

      // Ignore responses for a document the user has since switched away from.
      if (this.activeRecordId() !== selectedDocumentId) {
        return;
      }

      // The service stores a link from each old version to the next version.
      // Follow it until the newest version is reached; its response contains
      // the complete chain, even when this request started from an old version.
      const newestVersion = sortedVersions[0];
      const nextVersionId = Number(newestVersion?.currentDocumentId);
      if (
        Number.isSafeInteger(nextVersionId) &&
        nextVersionId > 0 &&
        !visitedDocumentIds.has(nextVersionId)
      ) {
        this.fetchVersionHistory(nextVersionId, selectedDocumentId, visitedDocumentIds);
        return;
      }

      console.log('[Versions] Loaded versions:', sortedVersions);
      console.log('[Versions] Latest version:', sortedVersions[0]);
      console.log('[Versions] Current version:', sortedVersions.find(version => version.isCurrent));

      console.table(
        sortedVersions.map((v: any) => ({
          id: v.id,
          versionNo: v.versionNo,
          isCurrent: v.isCurrent,
          currentDocumentId: v.currentDocumentId,
          created: v.created,
          filename: v.filename,
          archiveFilename: v.archiveFilename
        }))
      );
      this.finishVersionHistoryLoad(selectedDocumentId, sortedVersions);
    },

    error: (err) => {
      if (this.activeRecordId() !== selectedDocumentId) return;
      console.error('[Versions] Failed to load versions:', err);
      this.documentVersions.set([]);
      this.versionsError.set(err?.error?.message || this.t('DOCUMENT_REVIEW.ERRORS.LOAD_VERSIONS'));
      this.loadingVersions.set(false);
    }
  });
}

private finishVersionHistoryLoad(selectedDocumentId: string, versions: DocumentVersion[]): void {
  if (this.activeRecordId() !== selectedDocumentId) return;
  this.documentVersions.set(versions);
  this.versionsLoadedFor = selectedDocumentId;
  this.loadingVersions.set(false);
}

setTab(tab: RightTab): void {

  // User does not have permission to edit this document type
  if (tab === 'edit' && !this.hasEditPermission()) {
    return;
  }

  this.activeTab.set(tab);

  if (tab === 'edit' && !this.editLoaded) {
    this.loadEditFields();
  }
  if (
    tab === 'versions' &&
    this.versionsLoadedFor !== this.activeRecordId() &&
    !this.loadingVersions()
  ) {
    this.loadDocumentVersions();
  }
  if (tab === 'history' && this.historyLoadedFor !== this.activeRecordId()) {
    this.loadHistory();
  }

  if (tab === 'comments' &&
      !this.singleDocMode() &&
      this.commentsLoadedFor !== this.activeRecordId()) {
    this.loadComments();
  }
}

  /*==================================================
  PDF VIEWER — ngx-extended-pdf-viewer, blob URL from
  getDocumentBase64, same pattern as Filing.
  ==================================================*/
  private readViewCounter = 0;
  private currentDocumentId: number | null = null;
  readonly loadingPdf = signal(false);
  readonly pdfError = signal<string | null>(null);
  readonly magnifierEnabled = signal(false);

  // PDF magnifier and word highlight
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

  readonly wordHighlight = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  readonly MAG_WIDTH = 280;
  readonly MAG_HEIGHT = 180;
  private readonly MAG_ZOOM = 2;

  @ViewChild('pdfMagnifierContainer')
  pdfMagnifierContainer?: ElementRef<HTMLDivElement>;

  private pdfBlobUrl: string | null = null;
  private imageBlobUrl: string | null = null;
  readonly pdfSrc = signal<string | null>(null);
  readonly pdfHttpHeaders = signal<Record<string, string>>({});
  readonly imagePreviewUrl = signal<string | null>(null);

  readonly zoom = signal<number | 'auto'>('auto');
  readonly currentPage = signal(1);
  readonly totalPages = signal(1);
  readonly rotation = signal<0 | 90 | 180 | 270>(0);
  readonly handToolActive = signal(true);
  readonly fitActive = signal(true);

private loadPdf(record: SelectedRecord): void {
  const documentId = Number(record.id);

  this.revokePdfBlobUrl();
  this.revokeImageBlobUrl();
  this.previewSubscription?.unsubscribe();

  if (!documentId || Number.isNaN(documentId)) {
    this.pdfError.set(this.t('DOCUMENT_REVIEW.ERRORS.NO_VALID_ID'));
    return;
  }

  const mimeType = this.getFileMimeType(record.fileName);
  const isPdf = record.fileName?.toLowerCase().endsWith('.pdf');

  if (!mimeType.startsWith('image/') && !isPdf) {
    this.pdfError.set(this.t('DOCUMENT_REVIEW.ERRORS.NOT_PDF'));
    this.loadingPdf.set(false);
    return;
  }

  this.loadingPdf.set(true);
  this.pdfError.set(null);
  this.pdfSrc.set(null);
  this.imagePreviewUrl.set(null);

  this.currentPage.set(1);
  this.zoom.set('auto');
  this.fitActive.set(true);
  this.rotation.set(0);

  // PDF- let PDF.js request byte ranges directly
  if (isPdf) {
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
    return;
  }

  // Images- continue using the normal full Blob
  this.previewSubscription = this.api.getDocumentStream(documentId).subscribe({
    next: (blob) => {
      const url = URL.createObjectURL(blob);

      this.imageBlobUrl = url;
      this.imagePreviewUrl.set(url);
      this.loadingPdf.set(false);
    },
    error: (err) => {
      console.error('Failed to stream document', err);
      this.pdfError.set(this.t('DOCUMENT_REVIEW.ERRORS.LOAD_DOCUMENT'));
      this.loadingPdf.set(false);
    }
  });
}
  private getFileMimeType(fileName: string): string {
    const extension = (fileName || '').split('.').pop()?.toLowerCase() ?? '';
    const mimeMap: Record<string, string> = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      bmp: 'image/bmp',
      tif: 'image/tiff',
      tiff: 'image/tiff'
    };

    return mimeMap[extension] ?? 'application/octet-stream';
  }

  private isPdfPreviewEligible(fileName: string, base64: string): boolean {
    const extension = (fileName || '').split('.').pop()?.toLowerCase() ?? '';
    if (extension === 'pdf') {
      return true;
    }

    const normalized = this.normalizeBase64(base64);
    if (!normalized) {
      return false;
    }

    try {
      const header = atob(normalized.slice(0, 16));
      return header.startsWith('%PDF-');
    } catch {
      return false;
    }
  }

  private normalizeBase64(value: string): string {
    return (value ?? '').replace(/^data:.*;base64,/, '').trim();
  }

  private base64ToBlobUrl(base64: string, mimeType: string): string {
    const normalized = this.normalizeBase64(base64);
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const blob = new Blob([bytes], { type: mimeType });
    return URL.createObjectURL(blob);
  }

  private base64ToPdfBlob(base64: string): Blob {
    const normalized = this.normalizeBase64(base64);
    const byteChars = atob(normalized);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: 'application/pdf' });
  }

  private revokePdfBlobUrl(): void {
    if (this.pdfBlobUrl) {
      URL.revokeObjectURL(this.pdfBlobUrl);
      this.pdfBlobUrl = null;
    }
  }

  private revokeImageBlobUrl(): void {
    if (this.imageBlobUrl) {
      URL.revokeObjectURL(this.imageBlobUrl);
      this.imageBlobUrl = null;
    }
    this.imagePreviewUrl.set(null);
  }

  setHandTool(active: boolean): void {
    this.handToolActive.set(active);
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
    if (this.currentPage() > 1) {
      this.currentPage.update(v => v - 1);
    }
  }

  nextPage(): void {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update(v => v + 1);
    }
  }

  rotate(): void {
    const next: Record<0 | 90 | 180 | 270, 0 | 90 | 180 | 270> = {
      0: 90, 90: 180, 180: 270, 270: 0
    };
    this.rotation.set(next[this.rotation()]);
  }


  @ViewChild(NgxExtendedPdfViewerComponent) pdfViewer: any;
    pdfLoaded(event: any): void {
      if (event?.pagesCount) {
        this.totalPages.set(event.pagesCount);
      }


      this.loadingPdf.set(false);
    }

    onPageRendered(event: any): void {
    this.loadingPdf.set(false);
      }

      onPdfMouseMove(event: MouseEvent): void {
  if (!this.magnifierEnabled()) {
    this.magnifier.set(null);
    return;
  }

  const target = event.target as HTMLElement;

  const page = target.closest('.page') as HTMLElement | null;
  if (!page) {
    this.magnifier.set(null);
    return;
  }

  const canvas = page.querySelector('canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    this.magnifier.set(null);
    return;
  }

  const canvasRect = canvas.getBoundingClientRect();
  const container = this.pdfMagnifierContainer?.nativeElement;

  if (!container) {
    return;
  }

  const containerRect = container.getBoundingClientRect();

  const x = event.clientX - canvasRect.left;
  const y = event.clientY - canvasRect.top;

  if (
    x < 0 || y < 0 ||
    x > canvasRect.width || y > canvasRect.height
  ) {
    this.magnifier.set(null);
    return;
  }

  const image = canvas.toDataURL('image/png');

  const scaledWidth = canvasRect.width * this.MAG_ZOOM;
  const scaledHeight = canvasRect.height * this.MAG_ZOOM;

  const left = Math.min(
    Math.max(event.clientX - containerRect.left + 15, 0),
    Math.max(containerRect.width - this.MAG_WIDTH, 0)
  );

  const top = Math.min(
    Math.max(event.clientY - containerRect.top + 15, 0),
    Math.max(containerRect.height - this.MAG_HEIGHT, 0)
  );

  const word = this.wordHighlight();

  let highlight: {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null = null;

  if (word) {
    highlight = {
      left: (word.left - x) * this.MAG_ZOOM,
      top: (word.top - y) * this.MAG_ZOOM,
      width: word.width * this.MAG_ZOOM,
      height: word.height * this.MAG_ZOOM
    };
  }

  this.magnifier.set({
    left,
    top,
    image,
    backgroundSize: `${scaledWidth}px ${scaledHeight}px`,
    backgroundPosition: `${-x * this.MAG_ZOOM}px ${-y * this.MAG_ZOOM}px`,
    highlight
  });
}

onPdfMouseLeave(): void {
  this.magnifier.set(null);
}

toggleMagnifier(): void {
  const enabled = !this.magnifierEnabled();
  this.magnifierEnabled.set(enabled);
  if (!enabled) this.magnifier.set(null);
}
  /*==================================================
  METADATA TAB — read-only display of current values
  ==================================================*/

  readonly metadataFieldDefs = signal<MetaDataType[]>([]);
  readonly loadingMetadata = signal(false);
  readonly documentInfoId = signal('—');

    // saved lookup value -> text to show, per lookup field
  private readonly lookupDisplay = signal<Record<string, Record<string, string>>>({});

  private loadLookupDisplay(defs: MetaDataType[]): void {
    const lookups = defs.filter(d => d.fieldType === 'lookup' && d.referenceId);
    if (!lookups.length) {
      this.lookupDisplay.set({});
      return;
    }

    forkJoin(
      lookups.map(def =>
        this.metadataApi.getValues(def.referenceId!).pipe(catchError(() => of([] as ReferenceValue[])))
      )
    ).subscribe(all => {
      const result: Record<string, Record<string, string>> = {};

      lookups.forEach((def, i) => {
        const field = { fieldName: def.fieldName, label: def.fieldLabel } as DynamicField;
        const map: Record<string, string> = {};

        all[i].forEach(item => {
          const row = this.dynamicFieldsSvc.parseRowData(item.rowData);
          const col = this.dynamicFieldsSvc.findRowColumn(field, row, true);
          const colValue = col ? row[col] : undefined;

          if (colValue !== undefined && colValue !== null && colValue !== '') {
            // field named after a column (e.g. Book Category Code): the saved value is shown as is
            map[String(colValue)] = String(colValue);
          } else {
            // normal lookup: the saved key shows its name
            map[item.lookupKey] = item.displayValue;
          }
        });

        result[def.fieldName] = map;
      });

      this.lookupDisplay.set(result);
    });
  }

  private formatMetadataDate(value: unknown): string {
    const rawValue = Array.isArray(value) ? value[0] : value;

    if (rawValue instanceof Date) {
      return Number.isNaN(rawValue.getTime()) ? '—' : formatToDDMMYYYY(rawValue);
    }

    if (typeof rawValue !== 'string') {
      return rawValue == null || rawValue === '' ? '—' : String(rawValue);
    }

    const dateValue = rawValue.trim();
    if (!dateValue) {
      return '—';
    }

    const compactMatch = dateValue.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
    const parsedDate = compactMatch
      ? new Date(Date.UTC(
        Number(compactMatch[1]),
        Number(compactMatch[2]) - 1,
        Number(compactMatch[3]),
        Number(compactMatch[4]),
        Number(compactMatch[5]),
        Number(compactMatch[6])
      ))
      : new Date(dateValue);

    return Number.isNaN(parsedDate.getTime()) ? dateValue : formatToDDMMYYYY(parsedDate);
  }

  readonly metadataFields = computed<MetadataDisplayField[]>(() => {
    const record = this.activeRecord();
    if (!record) {
      return [];
    }

      const fields = this.metadataFieldDefs().map(def => {
      const rawValue = record.metadata?.[def.fieldName];
      const fieldType = (def as any).fieldType;
      const value = fieldType === 'date' && rawValue
        ? this.formatMetadataDate(rawValue)
        : (Array.isArray(rawValue) && rawValue.length === 1 ? rawValue[0] : (rawValue ?? '—'));
      const normalizedValue = Array.isArray(rawValue) && rawValue.length === 1
        ? rawValue[0]
        : rawValue;

      // lookup fields: show the name for the saved key (e.g. SUP01 -> City Book Traders)
      const lookupText = fieldType === 'lookup' && normalizedValue
        ? this.lookupDisplay()[def.fieldName]?.[String(normalizedValue)]
        : undefined;

      // toggle: saved "true"/"false" -> show the ON / OFF label
      const toggleText = fieldType === 'toggle' && normalizedValue !== undefined && normalizedValue !== null && normalizedValue !== ''
        ? (String(normalizedValue).toLowerCase() === 'true'
            ? ((def as any).onLabel || 'On')
            : ((def as any).offLabel || 'Off'))
        : undefined;

      return {
        label: def.fieldLabel,
        value: String(lookupText ?? toggleText ?? value),
        verified: normalizedValue !== undefined && normalizedValue !== null && normalizedValue !== ''
      };
    });
    return [
      { label: this.t('DOCUMENT_REVIEW.METADATA.DOC_ID'), value: this.documentInfoId(), verified: this.documentInfoId() !== '—' },
      ...fields
    ];
  });

  private loadDocumentInfoId(record: SelectedRecord): void {
    const documentId = Number(record.id);
    this.documentInfoId.set('—');
    if (!Number.isSafeInteger(documentId) || documentId <= 0) {
      console.error('Cannot load document info: invalid document ID.', record.id);
      return;
    }

    this.api.getDocumentInfo(documentId).subscribe({
      next: info => {
        if (this.activeRecord()?.id !== record.id) return;
        const value = info?.metadata?.Y_DOCUMENT_ID;
        if (value !== undefined && value !== null && value !== '') {
          this.documentInfoId.set(String(value));
        }
      },
      error: err => console.error('Failed to load document ID from document info', err)
    });
  }

  
    private loadMetadataFields(record: SelectedRecord): void {
    const documentTypeId = this.resolveDocTypeId(record);

    if (!documentTypeId) {
      this.metadataFieldDefs.set([]);
      this.lookupDisplay.set({});
      return;
    }

    this.loadingMetadata.set(true);

    this.api.getMetaDataTypes(String(documentTypeId)).subscribe({
      next: (fields) => {
        this.metadataFieldDefs.set(fields ?? []);
        this.loadLookupDisplay(fields ?? []);
        this.loadingMetadata.set(false);
      },
      error: () => {
        this.metadataFieldDefs.set([]);
        this.lookupDisplay.set({});
        this.loadingMetadata.set(false);
      }
    });
  }

  private resolveDocTypeId(record: SelectedRecord): string {
    return String(
      record.metadata?.['Y_METADATA_FORM_ID'] ??
      record.metadata?.['Y_METADATA_FORM'] ??
      ''
    );
  }

  /*==================================================
  EDIT TAB — real MDM rule engine, same pattern as the
  old UpdateMetadataComponent (evaluateRule + getMetaDataTypes)
  ==================================================*/

  readonly editFields = signal<DynamicField[]>([]);
  readonly editValues = signal<Record<string, any>>({});
  readonly loadingEditFields = signal(false);
  readonly savingEdit = signal(false);
  readonly editSaveError = signal<string | null>(null);
  private editLoaded = false;

private readonly dynamicFieldsSvc = inject(DynamicFieldsService);

hasEditPermission(): boolean {
  const record = this.activeRecord();

  if (!record) {
    return false;
  }

  const documentTypeId = this.resolveDocTypeId(record);

  if (!documentTypeId) {
    return false;
  }

  const docType = this.documentService.docTypes().find(
    type => String(type.id) === String(documentTypeId)
  );

  if (!docType) {
    return false;
  }

  const permissions = String(docType.permissions ?? '')
    .split(/\s+/)
    .filter(Boolean);

  return permissions.includes('UPDATE_DOC_MD');
}

// private loadEditFields(): void {
//   const record = this.activeRecord();
//   if (!record) return;

//   const documentTypeId = this.resolveDocTypeId(record);
//   if (!documentTypeId) {
//     this.editFields.set([]);
//     return;
//   }

//   this.loadingEditFields.set(true);

//   const payloadData = {
//     rule: 'IMMetadata',
//     data: { Document_Type: documentTypeId, User: '' }
//   };

//   forkJoin({
//     rule: this.api.evaluateRule(payloadData),
//     meta: this.api.getMetaDataTypes(documentTypeId).pipe(catchError(() => of([])))
//   }).subscribe({
//     next: ({ rule, meta }) => {
//       const labelMap = new Map<string, string>(
//         (meta ?? []).map((m: any) => [m.fieldName, m.fieldLabel])
//       );
//       const orderMap = new Map<string, number>(
//         (meta ?? [])
//           .filter((m: any) => m.displayOrder != null)
//           .map((m: any) => [m.fieldName, m.displayOrder])
//       );
//       const parsedRules: any[] = rule?.root ? JSON.parse(rule.root) : [];
//       const fields = this.dynamicFieldsSvc.mapRuleToFields(parsedRules, labelMap);
//       //* const fields = this.dynamicFieldsSvc.mapRuleToFields(parsedRules, labelMap, orderMap);
//       const values = this.normalizeEditValues(
//         fields,
//         this.dynamicFieldsSvc.seedValues(fields, record.metadata)
//       );

//       this.editFields.set(fields);
//       this.editValues.set(values);
//       this.loadingEditFields.set(false);
//       this.editLoaded = true;
//     },
//     error: (err) => {
//       console.error('Failed to load edit fields', err);
//       this.editFields.set([]);
//       this.loadingEditFields.set(false);
//     }
//   });
// }
private loadEditFields(): void {
  const record = this.activeRecord();
  if (!record) return;

    const rawTypeId = this.resolveDocTypeId(record);
  if (!rawTypeId) {
    this.editFields.set([]);
    return;
  }

  // the record can carry the numeric id (e.g. "12") or only the type name (e.g. "Book_Purchase_Details")
  const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[\s_]+/g, '');
  const matchedType = /^\d+$/.test(rawTypeId)
    ? undefined
    : this.documentService.docTypes().find(t => norm(t.name) === norm(rawTypeId));
  const documentTypeId: number | string = /^\d+$/.test(rawTypeId)
    ? Number(rawTypeId)
    : (matchedType?.id ?? rawTypeId);
    

  this.loadingEditFields.set(true);

  // same loader as the Filing page: rule engine first, our own Settings logic when the
  // type is unsupported or the call fails (cached after the first load)
  this.documentService.loadFieldsForType(documentTypeId).subscribe({
    next: (fields) => {
      // ignore a late answer if the user opened another document meanwhile
      if (this.activeRecord()?.id !== record.id) return;

      const values = this.normalizeEditValues(
        fields,
        this.dynamicFieldsSvc.seedValues(fields, record.metadata)
      );

      this.editFields.set(fields);
      this.editValues.set(values);
      this.loadingEditFields.set(false);
      this.editLoaded = true;
    },
    error: (err) => {
      console.error('Failed to load edit fields', err);
      this.editFields.set([]);
      this.loadingEditFields.set(false);
    }
  });
}

private normalizeEditValues(
  fields: DynamicField[],
  values: Record<string, any>
): Record<string, any> {
  const normalized = { ...values };

  fields
    .filter(field => field.fieldType === 'date')
    .forEach(field => {
      const rawValue = Array.isArray(normalized[field.fieldName])
        ? normalized[field.fieldName][0]
        : normalized[field.fieldName];

      if (typeof rawValue !== 'string' || !rawValue.trim()) {
        normalized[field.fieldName] = rawValue ?? '';
        return;
      }

      const value = rawValue.trim();
      const compactMatch = value.match(/^(\d{4})(\d{2})(\d{2})/);
      if (compactMatch) {
        normalized[field.fieldName] =
          `${compactMatch[1]}-${compactMatch[2]}-${compactMatch[3]}`;
        return;
      }

      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        const year = parsed.getUTCFullYear();
        const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
        const day = String(parsed.getUTCDate()).padStart(2, '0');
        normalized[field.fieldName] = `${year}-${month}-${day}`;
      } else {
        normalized[field.fieldName] = value;
      }
    });

  return normalized;
}

isEditCheckboxOn(field: DynamicField): boolean {
  return this.dynamicFieldsSvc.isCheckboxOn(field, this.getEditValue(field.fieldName));
}

toggleEditCheckboxField(field: DynamicField): void {
  const next = this.dynamicFieldsSvc.nextCheckboxValue(field, this.getEditValue(field.fieldName));
  this.setEditValue(field.fieldName, next);
}

onEditPopupValueChange(field: DynamicField, value: string): void {
  this.setEditValue(field.fieldName, value);
  if (!value) {
    const clears = this.dynamicFieldsSvc.computeDependentClears(this.editFields(), field.fieldName);
    Object.entries(clears).forEach(([name, val]) => this.setEditValue(name, val));
  }
}

onEditPopupSelected(field: DynamicField, item: Record<string, any>): void {
  const updates = this.dynamicFieldsSvc.computeDependentUpdates(this.editFields(), field.fieldName, item);
  Object.entries(updates).forEach(([name, val]) => this.setEditValue(name, val));
}



  getEditValue(fieldName: string): any {
    return this.editValues()[fieldName] ?? '';
  }

  /** Edit tab lookup fields: the name for the saved key (e.g. REF -> Reference), same map the Metadata tab uses */
  editLookupText(fieldName: string): string {
    const value = String(this.getEditValue(fieldName) ?? '');
    return value ? (this.lookupDisplay()[fieldName]?.[value] ?? '') : '';
  }

  setEditValue(fieldName: string, value: any): void {
    this.editValues.update(v => ({ ...v, [fieldName]: value }));
  }

  saveEdit(): void {

    if (!this.hasEditPermission()) {
      console.warn('User does not have UPDATE_DOC_MD permission.');
      return;
    }

    const record = this.activeRecord();

    if (!record) {
      return;
    }
    const documentId = Number(record.id);
    if (!documentId || Number.isNaN(documentId)) {
      return;
    }

    this.savingEdit.set(true);
    this.editSaveError.set(null);

    this.api.updateDocument(documentId, this.editValues()).subscribe({
      next: () => {
        this.savingEdit.set(false);
        const updatedMetadata = {
          ...record.metadata,
          ...this.editValues()
        };

        this.bulkSelection.updateRecordMetadata(record.id, this.editValues());

        const standalone = this.standaloneRecord();
        if (standalone?.id === record.id) {
          this.standaloneRecord.set({
            ...standalone,
            metadata: updatedMetadata
          });
        }
        this.historyLoadedFor = null;

        this.activeTab.set('metadata');        
      },
      error: (err) => {
        console.error('Failed to save metadata', err);
        this.editSaveError.set(this.t('DOCUMENT_REVIEW.ERRORS.SAVE_CHANGES'));
        this.savingEdit.set(false);
      }
    });
  }

  /*==================================================
  HISTORY TAB — lazy-loaded, cached per document
  ==================================================*/

  readonly historyEntries = signal<HistoryLogEntry[]>([]);


private loadHistory(): void {
  const record = this.activeRecord();
  if (!record) {
    return;
  }

  const documentId = Number(record.id);
  if (!documentId || Number.isNaN(documentId)) {
    return;
  }

  this.loadingHistory.set(true);

  this.api.getHistoryByDocumentIdPPIM(documentId).subscribe({
    next: (history) => {
      this.logs.set(history ?? []);

      this.processedLogs.set(
        this.logs().map(entry => ({
          created: entry.created,
          user: entry.user,
          action: entry.action,
          summary: entry.summary,
          fields: this.getEntryFields(entry)
        }))
      );

      this.historyLoadedFor = this.activeRecordId();
      this.loadingHistory.set(false);
    },
    error: (err) => {
      console.error('Failed to load history', err);
      this.logs.set([]);
      this.processedLogs.set([]);
      this.loadingHistory.set(false);
    }
  });
}

private loadComments(): void {
  const record = this.activeRecord();
  if (!record) return;

  const documentId = Number(record.id);
  if (!documentId || Number.isNaN(documentId)) return;

  this.loadingComments.set(true);

  this.api.getComments(documentId).subscribe({
    next: (res) => {
      const rows = this.uniqueCommentRows(res?.content ?? res ?? []);
      this.comments.set(
        [...rows].reverse().map((c: any) => {
        const author = c.from_user_id ?? c.author ?? c.user_id ?? 'Unknown';
        const member = this.mentionService.findMemberByName(author);
        return {
          id: String(c.id),
          author,
          initials: member?.initials ?? this.initialsFrom(author),
          color: member?.color ?? '#7C3AED',
          createdAt: new Date(c.created_at).toISOString(),
          text: c.message
        } as ReviewComment;
      })
    );
    this.commentsLoadedFor = this.activeRecordId();
    this.loadingComments.set(false);
    },
    error: (err) => {
      console.error('Failed to load comments', err);
      this.comments.set([]);
      this.loadingComments.set(false);
    }
  });
}

/**
 * The API returns a delivery row for each person mentioned in a comment. Those
 * rows represent one authored comment, so show it only once in Document Review.
 */
private uniqueCommentRows(rows: unknown): any[] {
  const commentIds = new Set<string>();
  const recentComments = new Map<string, number>();

  return (Array.isArray(rows) ? rows : []).filter((comment: any) => {
    // Prefer an ID shared by the source comment. Do not use the notification
    // row's own `id`: that value is intentionally different per recipient.
    const sourceCommentId = comment.comment_id
      ?? comment.commentId
      ?? comment.source_comment_id
      ?? comment.comment_group_id
      ?? comment.commentGroupId;

    if (sourceCommentId !== undefined && sourceCommentId !== null && sourceCommentId !== '') {
      const key = String(sourceCommentId);
      if (commentIds.has(key)) {
        return false;
      }
      commentIds.add(key);
      return true;
    }

    // Notification records commonly store the recipient in user_id. Group by
    // sender and content instead, then only collapse records written together.
    const author = String(comment.from_user_id ?? comment.author ?? comment.user_id ?? '')
      .trim()
      .toLowerCase();
    const message = String(comment.message ?? '').trim().replace(/\s+/g, ' ');
    const createdAt = new Date(comment.created_at ?? comment.createdAt ?? '').getTime();
    const key = `${author}|${message}`;
    const previousCreatedAt = recentComments.get(key);

    if (
      previousCreatedAt !== undefined
      && Number.isFinite(createdAt)
      && Math.abs(createdAt - previousCreatedAt) <= 5_000
    ) {
      return false;
    }

    if (Number.isFinite(createdAt)) {
      recentComments.set(key, createdAt);
    }
    return true;
  });
}

private getEntryFields(entry: any): { key: string; value: string }[] {
  if (!entry.entry) {
    return [];
  }

  try {
    const parsed = JSON.parse(entry.entry);
    return Object.keys(parsed).map(key => ({
      key,
      value: String(parsed[key] ?? '')
    }));
  } catch (err) {
    console.error('Failed to parse history entry.entry', err);
    return [];
  }
}
badgeClass(action: string): string {
  switch (action) {
    case 'injestDoc': return 'badge-create';
    case 'updateMetaData': return 'badge-update';
    case 'readDoc': return 'badge-read';
    case 'downloadDoc': return 'badge-download';
    default: return 'badge-default';
  }
}

  badgeLabel(action: string): string {
    switch (action) {
      case 'injestDoc': return 'COMMON.HISTORY_ACTIONS.INGESTED';
      case 'updateMetaData': return 'COMMON.HISTORY_ACTIONS.UPDATED';
      case 'readDoc': return 'COMMON.HISTORY_ACTIONS.READ';
      case 'downloadDoc': return 'DOCUMENT_REVIEW.HISTORY.DOWNLOAD';
      default: return action;
    }
  }

    /** history stores the saved value (e.g. TXT, SUP02); show the name for lookup fields */
  historyValue(fieldName: string, value: string): string {
    const def: any = this.metadataFieldDefs().find(d => d.fieldName === fieldName);
    if (def?.fieldType === 'toggle') {
      return String(value).toLowerCase() === 'true' ? (def.onLabel || 'On') : (def.offLabel || 'Off');
    }
    return this.lookupDisplay()[fieldName]?.[value] ?? value;
  }
  
  /*==================================================
  COMMENTS — on left panel in single doc mode, or on right tab
  ==================================================*/

  newCommentText = '';
  @ViewChild('commentInput') commentInputRef?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('popupCommentInput') popupCommentInputRef?: ElementRef<HTMLTextAreaElement>;

  /*==================================================
  MOBILE VIEW — tabs (Document / Metadata / Edit / History)
  and Add Comments popup
  ==================================================*/
  readonly mobileView = signal<'document' | 'panel'>('document');
  readonly commentsPopupOpen = signal(false);

  // ADD VERSIONING
readonly versioningPopupOpen = signal(false);
readonly versioningFile = signal<File | null>(null);
readonly versioningLoading = signal(false);
readonly versioningError = signal<string | null>(null);

readonly versioningFields = signal<DynamicField[]>([]);
readonly versioningValues = signal<Record<string, any>>({});
readonly versioningLoadingFields = signal(false);
readonly versioningDocTypeId = signal<number | null>(null);
readonly versioningActiveField = signal<string | null>(null);

private versioningFieldFilterMap = new Map<string, string>();
  setMobileTab(tab: 'document' | RightTab): void {
    if (tab === 'document') {
      this.mobileView.set('document');
      return;
    }
    this.mobileView.set('panel');
    this.setTab(tab);
  }

  openCommentsPopup(): void {
    this.commentsPopupOpen.set(true);
    if (this.commentsLoadedFor !== this.activeRecordId()) {
      this.loadComments();
    }
  }

  closeCommentsPopup(): void {
    this.commentsPopupOpen.set(false);
  }

  readonly comments = signal<ReviewComment[]>([]);



addComment(): void {
  const text = this.newCommentText.trim();
  const recordId = this.activeRecordId();
  if (!text || !recordId) {
    return;
  }

  const currentUserName = this.mentionService.currentUserName();
  const me = this.mentionService.findMemberByName(currentUserName);
  const initials = me?.initials ?? this.initialsFrom(currentUserName);
  const color = me?.color ?? '#7C3AED';

  // save locally for immediate UI
  const updated: ReviewComment[] = [
    ...this.comments(),
    {
      id: crypto.randomUUID(),
      author: currentUserName,
      initials,
      color,
      createdAt: new Date().toISOString(),   
      text
    }
    
  ];

  this.comments.set(updated);

  const mentionedIds = this.mentionService.extractMentions(text).map(m => m.id);

  // call API to notify mentioned users
  const documentId = Number(recordId);
  if (!Number.isNaN(documentId) && mentionedIds.length > 0) {
    this.api.addComment(
      documentId,
      mentionedIds,
      currentUserName,
      text
    ).subscribe({
      next: () => {
        this.notificationService.refresh();
      },
      error: (err) => {
      if (err?.status >= 400 || err?.status === 0) {
          console.error('Failed to send comment', err?.status, err?.error ?? err);
          return;
        }
        this.notificationService.refresh();
      }
    });
  }

  this.newCommentText = '';
  this.mentionQuery.set(null);
}




  deleteComment(comment: ReviewComment): void {
    const recordId = this.activeRecordId();
    if (!recordId) {
      return;
    }

    const updated = this.comments().filter(c => c.id !== comment.id);
    this.comments.set(updated);
  }

  private initialsFrom(name: string): string {
    return name
      .split(' ')
      .filter(Boolean)
      .map(part => part[0].toUpperCase())
      .slice(0, 2)
      .join('');
  }

   
  private readonly nowTick = signal(Date.now());
  private clockInterval?: ReturnType<typeof setInterval>;

  formatRelativeTime(createdAt: string): string {
    const then = new Date(createdAt).getTime();
    if (!createdAt || Number.isNaN(then)) {
      return ''; 
    }

    const now = this.nowTick(); // signal read 
    const diffMs = Math.max(0, now - then);

    const minute = 60 * 1000;
    // const hour = 60 * minute;
    // const day = 24 * hour;

    if (diffMs < 2 * minute) {
      return this.t('DOCUMENT_REVIEW.COMMENTS.JUST_NOW');
    }
    // if (diffMs < hour) {
    //   const mins = Math.floor(diffMs / minute);
    //   return `${mins} minute${mins > 1 ? 's' : ''} ago`;
    // }
    // if (diffMs < day) {
    //   const hours = Math.floor(diffMs / hour);
    //   return `${hours} hour${hours > 1 ? 's' : ''} ago`;
    // }
    // if (diffMs < 7 * day) {
    //   const days = Math.floor(diffMs / day);
    //   return `${days} day${days > 1 ? 's' : ''} ago`;
    // }

    // older than a week — fall back to an absolute date, e.g. "Jul 19, 2:40 PM"
    // (was always English 'en-US'; now in the selected language)
    return this.lang.formatDateIntl(
      createdAt,
      { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
      'MMM d, h:mm a'
    );
  }

  /*==================================================
  @MENTIONS — dropdown driven off the textarea's cursor
  position. mentionQuery === null means the dropdown is
  closed; '' means "@" was just typed with no text after it.
  ==================================================*/

  readonly mentionQuery = signal<string | null>(null);
  readonly mentionActiveIndex = signal(0);

  readonly mentionResults = computed<TeamMember[]>(() => {
    const query = this.mentionQuery();
    if (query === null) {
      return [];
    }
    return this.mentionService.searchMembers(query);
  });

  onCommentInput(event: Event): void {
    const textarea = event.target as HTMLTextAreaElement;
    const cursorPos = textarea.selectionStart ?? textarea.value.length;
    const textUpToCursor = textarea.value.substring(0, cursorPos);

    // matches the "@" closest to the cursor, capturing everything
    // typed after it (so multi-word names like "Maya Chen" work)
    const atMatch = textUpToCursor.match(/@([^\n@]*)$/);

    if (atMatch) {
      this.mentionQuery.set(atMatch[1]);
      this.mentionActiveIndex.set(0);
    } else {
      this.mentionQuery.set(null);
    }
  }

  onCommentKeydown(event: KeyboardEvent): void {
    if (this.mentionQuery() === null || this.mentionResults().length === 0) {
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.mentionActiveIndex.update(i => Math.min(i + 1, this.mentionResults().length - 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.mentionActiveIndex.update(i => Math.max(i - 1, 0));
        break;
      case 'Enter':
      case 'Tab':
        event.preventDefault();
        this.selectMention(this.mentionResults()[this.mentionActiveIndex()]);
        break;
      case 'Escape':
        event.preventDefault();
        this.mentionQuery.set(null);
        break;
    }
  }

  onCommentBlur(): void {
    // delay so a (mousedown) click on a dropdown option registers first
    setTimeout(() => this.mentionQuery.set(null), 150);
  }

  selectMention(member: TeamMember): void {
    const textarea = this.commentsPopupOpen()
      ? this.popupCommentInputRef?.nativeElement
      : this.commentInputRef?.nativeElement;
    if (!textarea) {
      return;
    }

    const cursorPos = textarea.selectionStart ?? this.newCommentText.length;
    const textUpToCursor = this.newCommentText.substring(0, cursorPos);
    const atIndex = textUpToCursor.lastIndexOf('@');
    if (atIndex === -1) {
      return;
    }

    const before = this.newCommentText.substring(0, atIndex);
    const after = this.newCommentText.substring(cursorPos);
    const insertion = `@${member.name} `;

    this.newCommentText = `${before}${insertion}${after}`;
    this.mentionQuery.set(null);

    setTimeout(() => {
      const newPos = (before + insertion).length;
      textarea.focus();
      textarea.setSelectionRange(newPos, newPos);
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseup', this.stopResize);
    this.previewSubscription?.unsubscribe();
    this.revokePdfBlobUrl();
    this.revokeImageBlobUrl();
  }

  @ViewChild('reviewPage')
 reviewPage?: ElementRef<HTMLDivElement>;

private readonly MIN_QUEUE = 250;
private readonly MAX_QUEUE = 600;
private readonly MIN_META = 300;
private readonly MAX_META = 600;

queueWidth = signal(300);
metadataWidth = signal(340);
resizing = signal<'left' | 'right' | null>(null);

startResize(event: MouseEvent, panel: 'left' | 'right'): void {
  event.preventDefault();
  this.resizing.set(panel);

  document.addEventListener('mousemove', this.onMouseMove);
  document.addEventListener('mouseup', this.stopResize);
  document.body.classList.add('resizing');
}

onMouseMove = (event: MouseEvent): void => {
  if (!this.resizing() || !this.reviewPage) {
    return;
  }

  const rect = this.reviewPage.nativeElement.getBoundingClientRect();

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

// add near editValues/editFields signals

private editFieldFilterMap = new Map<string, string>();
private editJustSelected = new Set<string>();

filterEditOptions(field: DynamicField, event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  this.editFieldFilterMap.set(field.fieldName, value.toLowerCase());
  this.setEditValue(field.fieldName, value);
}

getFilteredEditOptions(field: DynamicField): string[] {
  const query = this.editFieldFilterMap.get(field.fieldName) ?? '';
  if (!query) {
    return field.options ?? [];
  }
  return (field.options ?? []).filter(opt =>
    opt.toLowerCase().includes(query)
  );
}

onEditOptionSelected(field: DynamicField, value: string): void {
  this.editJustSelected.add(field.fieldName);
  this.editFieldFilterMap.delete(field.fieldName);
  this.setEditValue(field.fieldName, value);
}

readonly activeEditField = signal<string | null>(null);

onEditFieldBlur(field: DynamicField): void {
  setTimeout(() => {
    if (this.editJustSelected.has(field.fieldName)) {
      this.editJustSelected.delete(field.fieldName);
      this.activeEditField.set(null);
      return;
    }

    const value = this.getEditValue(field.fieldName);
    if (value && !(field.options ?? []).includes(value)) {
      this.setEditValue(field.fieldName, '');
      this.editFieldFilterMap.delete(field.fieldName);
    }

    this.activeEditField.set(null);
  }, 200);
}

hasStartWorkflowPermission(): boolean {
  if (!this.WORKFLOW) {
    return false;
  }
  const record = this.activeRecord();
  if (!record) {
    return false;
  }
  return this.documentService.canStartWorkflow(this.resolveDocTypeId(record));
}

openWorkflowAction(): void {

  if (!this.WORKFLOW) {
    console.warn('[DocumentReview] WORKFLOW feature is disabled.');
    return;
  }

  const record = this.activeRecord();

  if (!record) {
    this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.NO_DOCUMENT'));
    return;
  }

  if (!this.hasStartWorkflowPermission()) {
    this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.NO_WORKFLOW_PERMISSION'));
    return;
  }

  this.openAddWorkflow();
}

viewWorkflow(): void {

  if (!this.WORKFLOW) {
    console.warn('[DocumentReview] WORKFLOW feature is disabled.');
    return;
  }

  const record = this.activeRecord();

  if (!record) {
    return;
  }

  this.workflowPopupOpen.set(true);
  this.workflowViewLoading.set(true);
  this.workflowViewError.set(null);
  this.workflowList.set([]);
  this.selectedWorkflow.set(null);
  this.selectedWorkflowDefinition.set(null);

  this.api.getWorkflowByDocumentId(record.id).subscribe({
    next: (workflows: WorkflowInstance[]) => {
      const instances = Array.isArray(workflows) ? workflows : [];
      this.workflowList.set(instances);
      this.hasWorkflow.set(instances.length > 0);
      this.workflowViewLoading.set(false);
      if (instances.length === 1) {
        this.selectWorkflowForReview(instances[0]);
      } else if (instances.length === 0) {
        this.workflowViewError.set(this.t('DOCUMENT_REVIEW.ERRORS.NO_WORKFLOWS'));
      }
    },
    error: (error) => {
      console.error('Unable to load document workflows:', error);
      this.workflowViewLoading.set(false);
      this.workflowViewError.set(this.t('DOCUMENT_REVIEW.ERRORS.LOAD_WORKFLOW'));
    }
  });
}

private loadWorkflowInformation(documentId: string): void {

  if (!this.WORKFLOW) {
    this.hasWorkflow.set(false);
    this.workflowList.set([]);
    this.workflowLookupLoaded.set(false);
    this.workflowLookupError.set(null);
    this.workflowLoading.set(false);
    return;
  }

  this.workflowLookupLoaded.set(false);
  this.workflowLookupError.set(null);
  this.workflowLoading.set(true);
  this.workflowList.set([]);
  this.api.getWorkflowByDocumentId(documentId).subscribe({
    next: (workflows: WorkflowInstance[]) => {
      if (this.activeRecordId() !== documentId) return;
      const instances = Array.isArray(workflows) ? workflows : [];
      this.workflowList.set(instances);
      this.hasWorkflow.set(instances.length > 0);
      this.workflowLookupLoaded.set(true);
      this.workflowLoading.set(false);
    },
    error: (error) => {
      if (this.activeRecordId() !== documentId) return;
      console.error('Unable to check document workflows:', error);
      this.hasWorkflow.set(false);
  this.workflowLookupLoaded.set(false);
  this.workflowLookupError.set(this.t('DOCUMENT_REVIEW.ERRORS.CHECK_WORKFLOWS'));
      this.workflowLoading.set(false);
    }
  });
}

retryWorkflowLookup(): void {
  const record = this.activeRecord();
  if (record) this.loadWorkflowInformation(record.id);
}

selectWorkflowForReview(workflow: WorkflowInstance): void {
  this.selectedWorkflow.set(workflow);
  this.selectedWorkflowDefinition.set(null);
  this.workflowViewLoading.set(true);
  this.workflowViewError.set(null);

  this.api.getWorkflowDefinition(workflow.workflowName).subscribe({
    next: (definition) => {
      this.selectedWorkflowDefinition.set(definition);
      this.workflowViewLoading.set(false);
    },
    error: (error) => {
      console.error('Unable to load workflow definition:', error);
      this.workflowViewLoading.set(false);
      this.workflowViewError.set(this.t('DOCUMENT_REVIEW.ERRORS.LOAD_WORKFLOW_DEFINITION'));
    }
  });
}

backToWorkflowList(): void {
  this.selectedWorkflow.set(null);
  this.selectedWorkflowDefinition.set(null);
  this.workflowViewError.set(null);
}

closeWorkflowView(): void {
  this.workflowPopupOpen.set(false);
  this.workflowList.set([]);
  this.selectedWorkflow.set(null);
  this.selectedWorkflowDefinition.set(null);
  this.workflowViewError.set(null);
}

onWorkflowApproverInput(event: Event): void {
  const input = event.target as HTMLInputElement;

  this.workflowApproverText.set(input.value);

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

private normalizePermissionDocumentType(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return normalized === 'default_form' ? 'default' : normalized;
}

private hasReadDocumentPermission(response: GetAllPermissionsResponse | null, documentTypeName: string): boolean {
  const requested = this.normalizePermissionDocumentType(documentTypeName);
  return (response?.permissions?.['READ_DOC'] ?? []).some(value =>
    this.normalizePermissionDocumentType(String(value)) === requested
  );
}

private async loadWorkflowApproverPermissions(): Promise<void> {
  const requestId = ++this.workflowPermissionRequestId;

  const record = this.activeRecord();
  const documentTypeId = record
    ? this.resolveDocTypeId(record)
    : '';

  if (!record || !documentTypeId) {
    this.workflowApproverPermissions.set(new Set<string>());
    this.workflowApproverPermissionsLoading.set(false);
    return;
  }

  // Use cached permissions for this document type if available
  const cached = this.workflowReadableUsersByType.get(documentTypeId);

  if (cached) {
    this.workflowApproverPermissions.set(cached);
    this.workflowApproverPermissionsLoading.set(false);
    return;
  }

  // Get the actual document type name
  const docType = this.documentService.docTypes().find(
    type => String(type.id) === String(documentTypeId)
  );

  const typeName = docType?.name || record.docType;

  this.workflowApproverPermissions.set(null);
  this.workflowApproverPermissionsLoading.set(true);

  try {
    // ----------------------------------------------------------
    // 1. Load all users
    // ----------------------------------------------------------

    await this.mentionService.ensureMembersLoaded();

    const members = this.mentionService.getAllMembers();

    // ----------------------------------------------------------
    // 2. Load each user's group memberships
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
    // 4. Load DIRECT permissions
    //
    // IMPORTANT:
    // Keep userId together with the permission response.
    // Do not rely on array indexes.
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
    // IMPORTANT:
    // Keep groupId together with the permission response.
    // Do not rely on array indexes.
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
    // 6. Build maps using IDs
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
    // 7. Find users who have READ permission
    // ----------------------------------------------------------

    const readableUsers = new Set<string>();

    for (const member of members) {
      const userId = String(member.id);

      // Direct READ_DOC permission
      const direct = this.hasReadDocumentPermission(
        directPermissionsByUser.get(userId) ?? null,
        typeName
      );

      // READ_DOC permission inherited through groups
      const inherited = (
        groupsByUser.get(userId) ?? []
      ).some(groupId =>
        this.hasReadDocumentPermission(
          permissionsByGroup.get(groupId) ?? null,
          typeName
        )
      );

      if (direct || inherited) {
        readableUsers.add(userId);
      }
    }

    // ----------------------------------------------------------
    // 8. Cache permissions by document type
    // ----------------------------------------------------------

    this.workflowReadableUsersByType.set(
      documentTypeId,
      readableUsers
    );

    // ----------------------------------------------------------
    // 9. Only apply if the same document is still active
    // ----------------------------------------------------------

    const current = this.activeRecord();

    if (
      requestId === this.workflowPermissionRequestId &&
      current?.id === record.id &&
      this.resolveDocTypeId(current) === documentTypeId
    ) {
      this.workflowApproverPermissions.set(
        readableUsers
      );
    }

  } catch (error) {

    console.error(
      'Failed to load document review approver permissions',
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

onWorkflowApproverKeydown(
  event: KeyboardEvent
): void {

  const results =
    this.workflowMentionResults();

  if (
    this.workflowMentionQuery() === null ||
    !results.length
  ) {
    return;
  }

  if (event.key === 'ArrowDown') {

    event.preventDefault();

    this.workflowMentionActiveIndex.update(
      index =>
        Math.min(
          index + 1,
          results.length - 1
        )
    );

  } else if (event.key === 'ArrowUp') {

    event.preventDefault();

    this.workflowMentionActiveIndex.update(
      index =>
        Math.max(index - 1, 0)
    );

  } else if (
    event.key === 'Enter' ||
    event.key === 'Tab'
  ) {

    event.preventDefault();

    const member =
      results[
        this.workflowMentionActiveIndex()
      ];

    if (member) {
      this.selectWorkflowApprover(member);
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
  member: TeamMember
): void {

  const current =
    this.workflowApprovers();

  if (
    current.some(
      existing =>
        String(existing.id) ===
        String(member.id)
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
}

removeWorkflowApprover(
  index: number
): void {

  this.workflowApprovers.update(
    approvers =>
      approvers.filter(
        (_, i) => i !== index
      )
  );

  this.workflowCreateError.set(null);
}
private async loadWorkflowGroups(): Promise<void> {
  this.workflowGroupsLoading.set(true);
  this.workflowGroupMessage.set(null);

  try {
    const response = await firstValueFrom(
      this.api.getAllWorkflowGroups()
    );

    this.workflowGroups.set(
      (response ?? []).map((group: any) => ({
        id: String(group.id),
        groupName: group.groupName,
        description: group.description ?? ''
      }))
    );

    console.log(
      '[DocumentReview] Workflow groups loaded:',
      this.workflowGroups()
    );

  } catch (error) {
    console.error(
      '[DocumentReview] Failed to load workflow groups:',
      error
    );

    this.workflowGroups.set([]);

    this.workflowGroupMessage.set(
      this.t('DOCUMENT_REVIEW.ERRORS.LOAD_WORKFLOW_GROUPS')
    );

  } finally {
    this.workflowGroupsLoading.set(false);
  }
}
async addWorkflowGroupApprovers(): Promise<void> {

  const groupId = this.selectedWorkflowGroupId();

  if (!groupId) {
    this.workflowGroupMessage.set(
      this.t('DOCUMENT_REVIEW.ERRORS.SELECT_WORKFLOW_GROUP')
    );
    return;
  }

  if (this.workflowApproverPermissionsLoading()) {
    return;
  }

  const readableUsers = this.workflowApproverPermissions();

  if (!readableUsers) {
    this.workflowGroupMessage.set(
      this.t('DOCUMENT_REVIEW.ERRORS.PERMISSIONS_NOT_LOADED')
    );
    return;
  }

  this.workflowGroupMembersLoading.set(true);
  this.workflowGroupMessage.set(null);

  try {

    const userIds = await firstValueFrom(
      this.api.getWorkflowGroupUsers(groupId)
    );

    const uniqueUserIds = [
      ...new Set((userIds ?? []).map(id => String(id)))
    ];

    const allMembers = this.mentionService.getAllMembers();

    const existingIds = new Set(
      this.workflowApprovers().map(member => String(member.id))
    );

    // Keep only users who have READ_DOC permission.
    const eligibleIds = uniqueUserIds.filter(
      userId => readableUsers.has(userId)
    );

    // Convert user IDs into TeamMember objects.
    const eligibleMembers = eligibleIds
      .map(userId =>
        allMembers.find(member => String(member.id) === userId)
      )
      .filter(
        (member): member is TeamMember => !!member
      )
      .filter(
        member => !existingIds.has(String(member.id))
      );

    const alreadySelectedCount = uniqueUserIds.filter(
      userId => existingIds.has(userId)
    ).length;

    const skippedCount =
      uniqueUserIds.length -
      alreadySelectedCount -
      eligibleMembers.length;

    if (eligibleMembers.length === 0) {

      this.workflowGroupMessage.set(
        this.t('DOCUMENT_REVIEW.ERRORS.GROUP_NO_NEW_MEMBERS')
      );

      return;
    }

    // Add the eligible members to the existing approver list.
    this.workflowApprovers.update(current => [
      ...current,
      ...eligibleMembers
    ]);

    this.workflowCreateError.set(null);

    if (skippedCount > 0) {

      this.workflowGroupMessage.set(
        this.t('DOCUMENT_REVIEW.MESSAGES.APPROVERS_ADDED_SKIPPED', { added: eligibleMembers.length, skipped: skippedCount })
      );

    } else {

      this.workflowGroupMessage.set(
        this.t('DOCUMENT_REVIEW.MESSAGES.APPROVERS_ADDED', { added: eligibleMembers.length })
      );

    }

    console.log(
      '[DocumentReview] Group approvers added:',
      eligibleMembers
    );

  } catch (error) {

    console.error(
      '[DocumentReview] Failed to add group members:',
      error
    );

    this.workflowGroupMessage.set(
      this.t('DOCUMENT_REVIEW.ERRORS.LOAD_GROUP_MEMBERS')
    );

  } finally {

    this.workflowGroupMembersLoading.set(false);

  }
}
openAddWorkflow(): void {

  this.workflowCreateError.set(null);

  this.workflowType.set('SERIAL_APPROVAL_DYNAMIC');

  this.workflowApproverText.set('');

  this.workflowMentionQuery.set(null);

  this.workflowMentionActiveIndex.set(0);

  this.workflowApprovers.set([]);

  // Reset group selection
  this.workflowApproverSource.set('USER');
  this.workflowGroupSearch.set('');
  this.selectedWorkflowGroupId.set('');
  this.workflowGroupMessage.set(null);

  this.workflowActionOpen.set(true);

  // Load permissions and groups together
  void Promise.all([
    this.loadWorkflowApproverPermissions(),
    this.loadWorkflowGroups()
  ]);
}

closeWorkflowAction(): void {

  this.workflowActionOpen.set(false);

  this.workflowApproverText.set('');

  this.workflowMentionQuery.set(null);

  this.workflowCreateError.set(null);

  this.workflowApproverSource.set('USER');
  this.workflowGroupSearch.set('');
  this.selectedWorkflowGroupId.set('');
  this.workflowGroupMessage.set(null);
}

createWorkflowFromDocument(): void {
  const record = this.activeRecord();

  if (!record) {
    this.workflowCreateError.set(this.t('DOCUMENT_REVIEW.ERRORS.NO_DOCUMENT'));
    return;
  }

  if (!this.hasStartWorkflowPermission()) {
    this.workflowCreateError.set(
      this.t('DOCUMENT_REVIEW.ERRORS.NO_WORKFLOW_PERMISSION')
    );
    return;
  }
  
  const approvers = this.workflowApprovers();

  // At least one approver is required
  if (approvers.length < 1) {
    this.workflowCreateError.set(
      this.t('DOCUMENT_REVIEW.ERRORS.SELECT_APPROVER')
    );
    return;
  }

  /*
   * Make sure the selected approvers still have
   * READ permission for this document type.
   */
  const allowedUsers = this.workflowApproverPermissions();

  if (!allowedUsers) {
    this.workflowCreateError.set(
      this.t('DOCUMENT_REVIEW.ERRORS.PERMISSIONS_LOADING')
    );
    return;
  }

  const invalidApprover = approvers.find(
    approver => !allowedUsers.has(String(approver.id))
  );

  if (invalidApprover) {
    this.workflowCreateError.set(
      this.t('DOCUMENT_REVIEW.ERRORS.APPROVER_NO_ACCESS', { name: invalidApprover.name })
    );
    return;
  }

  /*
   * The document already exists in Document Review.
   * Therefore record.id is the document ID.
   */
  const documentId = Number(record.id);

  if (!documentId || Number.isNaN(documentId)) {
    this.workflowCreateError.set(
      this.t('DOCUMENT_REVIEW.ERRORS.INVALID_DOCUMENT_ID')
    );
    return;
  }

const variables: Record<string, any> = {
  approvers: approvers.map(approver => String(approver.id))
};
  console.log(
    'Starting workflow from Document Review:',
    {
      workflowName: this.workflowType(),
      businessKey: String(documentId),
      variables
    }
  );

  this.workflowLoading.set(true);
  this.workflowCreateError.set(null);

  this.api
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

        this.workflowLoading.set(false);

        /*
         * Close Add Workflow modal
         */
        this.closeWorkflowAction();

        /*
         * Reload workflows for this existing document
         */
        this.loadWorkflowInformation(
          String(documentId)
        );

        /*
         * Show success message
         */
        this.toast.success(
          this.t('DOCUMENT_REVIEW.MESSAGES.WORKFLOW_ADDED')
        );
      },

      error: (err) => {

        console.error(
          'Failed to start workflow:',
          err
        );

        this.workflowLoading.set(false);

        this.workflowCreateError.set(
          err?.error?.message ||
          this.t('DOCUMENT_REVIEW.ERRORS.ADD_WORKFLOW')
        );
      }

    });
}
openVersioningPopup(): void {
  const record = this.activeRecord();

  if (!record) {
    this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.SELECT_DOCUMENT_FIRST'));
    return;
  }

  this.versioningFile.set(null);
  this.versioningError.set(null);
  this.versioningFields.set([]);
  this.versioningValues.set({});
  this.versioningDocTypeId.set(null);

  // Get the original document type.
  const rawTypeId = this.resolveDocTypeId(record) || record.docType;

  if (!rawTypeId) {
    this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.IDENTIFY_DOCUMENT_TYPE'));
    return;
  }

  // Resolve document type ID from either ID or name.
  const matchedType = this.documentService.docTypes().find(
    type =>
      String(type.id) === String(rawTypeId) ||
      String(type.name).replace(/[_\s]+/g, '').toLowerCase() ===
      String(rawTypeId).replace(/[_\s]+/g, '').toLowerCase()
  );

  const documentTypeId = /^\d+$/.test(String(rawTypeId))
    ? Number(rawTypeId)
    : matchedType?.id;

  if (!documentTypeId) {
    this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.ORIGINAL_DOCUMENT_TYPE'));
    return;
  }

  this.versioningDocTypeId.set(documentTypeId);
  this.versioningPopupOpen.set(true);
  this.versioningLoadingFields.set(true);

  // Load metadata fields using the same service as Filing.
  this.documentService.loadFieldsForType(documentTypeId).subscribe({
    next: (fields) => {
      const values = this.normalizeEditValues(
        fields,
        this.dynamicFieldsSvc.seedValues(fields, record.metadata)
      );

      this.versioningFields.set(fields);
      this.versioningValues.set(values);
      this.versioningLoadingFields.set(false);
    },
    error: (err) => {
      console.error('Failed to load versioning metadata fields:', err);

      this.versioningFields.set([]);
      this.versioningValues.set({});
      this.versioningLoadingFields.set(false);
      this.versioningError.set(
        this.t('DOCUMENT_REVIEW.ERRORS.LOAD_METADATA_FIELDS')
      );
    }
  });
}

closeVersioningPopup(): void {
  if (this.versioningLoading()) {
    return;
  }

  this.versioningPopupOpen.set(false);
  this.versioningFile.set(null);
  this.versioningError.set(null);

  this.versioningFields.set([]);
  this.versioningValues.set({});
  this.versioningDocTypeId.set(null);

  this.versioningLoadingFields.set(false);
  this.versioningActiveField.set(null);
  this.versioningFieldFilterMap.clear();
}

onVersioningFileSelected(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;

  this.versioningFile.set(file);
  this.versioningError.set(null);
}

getVersioningValue(fieldName: string): any {
  return this.versioningValues()[fieldName] ?? '';
}

setVersioningValue(fieldName: string, value: any): void {
  this.versioningValues.update(values => ({
    ...values,
    [fieldName]: value
  }));
}

isVersioningCheckboxOn(field: DynamicField): boolean {
  return this.dynamicFieldsSvc.isCheckboxOn(
    field,
    this.getVersioningValue(field.fieldName)
  );
}

toggleVersioningCheckbox(field: DynamicField): void {
  const next = this.dynamicFieldsSvc.nextCheckboxValue(
    field,
    this.getVersioningValue(field.fieldName)
  );

  this.setVersioningValue(field.fieldName, next);
}

filterVersioningOptions(field: DynamicField, event: Event): void {
  const value = (event.target as HTMLInputElement).value;

  this.versioningFieldFilterMap.set(
    field.fieldName,
    value.toLowerCase()
  );

  this.setVersioningValue(field.fieldName, value);
  this.versioningActiveField.set(field.fieldName);
}

getFilteredVersioningOptions(field: DynamicField): string[] {
  const query = this.versioningFieldFilterMap.get(field.fieldName) ?? '';

  if (!query) {
    return field.options ?? [];
  }

  return (field.options ?? []).filter(option =>
    option.toLowerCase().includes(query)
  );
}

onVersioningOptionSelected(field: DynamicField, value: string): void {
  this.versioningFieldFilterMap.delete(field.fieldName);
  this.setVersioningValue(field.fieldName, value);
  this.versioningActiveField.set(null);
}

onVersioningFieldBlur(field: DynamicField): void {
  setTimeout(() => {
    const value = this.getVersioningValue(field.fieldName);

    if (value && !(field.options ?? []).includes(value)) {
      this.setVersioningValue(field.fieldName, '');
      this.versioningFieldFilterMap.delete(field.fieldName);
    }

    this.versioningActiveField.set(null);
  }, 150);
}

onVersioningPopupValueChange(field: DynamicField, value: string): void {
  this.setVersioningValue(field.fieldName, value);

  if (!value) {
    const clears = this.dynamicFieldsSvc.computeDependentClears(
      this.versioningFields(),
      field.fieldName
    );

    Object.entries(clears).forEach(([name, val]) => {
      this.setVersioningValue(name, val);
    });
  }
}

onVersioningPopupSelected(
  field: DynamicField,
  item: Record<string, any>
): void {
  const updates = this.dynamicFieldsSvc.computeDependentUpdates(
    this.versioningFields(),
    field.fieldName,
    item
  );

  Object.entries(updates).forEach(([name, value]) => {
    this.setVersioningValue(name, value);
  });
}

private buildVersioningMetadata(): Record<string, any> {
  const metadata: Record<string, any> = {};

  this.versioningFields().forEach(field => {
    const value = this.getVersioningValue(field.fieldName);

    if (value !== undefined && value !== null && value !== '') {
      metadata[field.fieldName] = value;
    }
  });

  return metadata;
}

private validateVersioningMetadata(): boolean {
  const missingFields = this.versioningFields()
    .filter(field => field.required)
    .filter(field => {
      const value = this.getVersioningValue(field.fieldName);

      return (
        value === undefined ||
        value === null ||
        value === ''
      );
    });

  if (missingFields.length > 0) {
    this.versioningError.set(
      this.t('DOCUMENT_REVIEW.ERRORS.REQUIRED_FIELDS', { fields: missingFields.map(field => field.label).join(', ') })
    );

    return false;
  }

  return true;
}

uploadNewVersion(): void {
  const record = this.activeRecord();
  const file = this.versioningFile();
  const documentTypeId = this.versioningDocTypeId();

  if (!record) {
    this.versioningError.set(this.t('DOCUMENT_REVIEW.NO_DOCUMENT_SELECTED'));
    return;
  }

  if (!file) {
    this.versioningError.set(this.t('DOCUMENT_REVIEW.ERRORS.SELECT_FILE'));
    return;
  }

  if (!documentTypeId) {
    this.versioningError.set(this.t('DOCUMENT_REVIEW.ERRORS.DOCUMENT_TYPE_MISSING'));
    return;
  }

  if (this.versioningLoadingFields()) {
    this.versioningError.set(this.t('DOCUMENT_REVIEW.ERRORS.WAIT_FOR_FIELDS'));
    return;
  }

  if (!this.validateVersioningMetadata()) {
    return;
  }

  const metadata = this.buildVersioningMetadata();

  const existingAiIndex = record.metadata?.['Y_AIINDEX'];

  const aiIndex =
    existingAiIndex === true ||
    String(existingAiIndex).toLowerCase() === 'true';

  this.versioningLoading.set(true);
  this.versioningError.set(null);

  
    // Get the version list before uploading.
    const lookupId = Number(record.id);

    console.log('[Versioning] Initial selected record ID:', lookupId);

    // This function uploads against the actual current document.
    const uploadUsingCurrentVersion = (currentVersion: any): void => {
      const currentDocumentId = Number(currentVersion.id);

      if (!currentDocumentId || Number.isNaN(currentDocumentId)) {
        this.versioningLoading.set(false);
        this.versioningError.set(this.t('DOCUMENT_REVIEW.ERRORS.INVALID_CURRENT_ID'));
        return;
      }

      console.log('[Versioning] Current document ID:', currentDocumentId);
      console.log('[Versioning] Current version:', currentVersion);

      const docInfo = {
        document_id: currentDocumentId,
        classifyType: String(documentTypeId),
        aiIndex,
        metadata
      };

      const formData = new FormData();

      formData.append('docInfo', JSON.stringify(docInfo));
      formData.append('file', file, file.name);

      console.log('[Versioning] Upload payload:', docInfo);

      this.api.injestNewVersion(formData).subscribe({

        next: (response: any) => {
          console.log('[Versioning] Upload successful:', response);
          console.log('[Versioning] Upload response:', response);
          console.log('[Versioning] Uploaded against document ID:', currentDocumentId);
          this.versioningLoading.set(false);
          this.closeVersioningPopup();

          // The service returns the newly created document ID as `id`.
          const uploadedDocumentId = Number(response?.id ?? response?.data?.id);
          if (Number.isSafeInteger(uploadedDocumentId) && uploadedDocumentId > 0) {
            this.reloadReviewForDocument(uploadedDocumentId);
            return;
          }

          // Retrieve the updated version history.
          this.api.getDocumentVersions(currentDocumentId).subscribe({
            next: (versions: any[]) => {
              console.log('[Versioning] Updated version history:', versions);
              console.table(
                versions.map(v => ({
                  id: v.id,
                  versionNo: v.versionNo,
                  isCurrent: v.isCurrent,
                  currentDocumentId: v.currentDocumentId,
                  filename: v.filename
                }))
              );
              // The upload creates the next version number. Some responses can
              // still mark the previous row as current, so use the highest
              // version number to choose the document to display.
              const newCurrentVersion = [...versions].sort(
                (a, b) => Number(b.versionNo) - Number(a.versionNo)
              )[0];

              if (!newCurrentVersion?.id) {
                console.error('[Versioning] New current version not found:', versions);
                this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.UPLOADED_NO_CURRENT'));
                return;
              }

              const newDocumentId = Number(newCurrentVersion.id);

              console.log('[Versioning] Switching review to new document:', newDocumentId);

              // Reinitialize the entire review page against the newly created
              // document so every panel and document detail is fetched fresh.
              this.reloadReviewForDocument(newDocumentId);
            },

            error: (err) => {
              console.error('[Versioning] Failed to refresh version history:', err);
              this.toast.error(this.t('DOCUMENT_REVIEW.ERRORS.UPLOADED_NO_REFRESH'));
            }
          });
        },


        error: (err: any) => {
          console.error('[Versioning] Upload failed:', err);

          this.versioningLoading.set(false);

          this.versioningError.set(
            err?.error?.message ||
            this.t('DOCUMENT_REVIEW.ERRORS.UPLOAD_VERSION')
          );
        }
      });
    };

    // First, request versions using the selected document ID.
    this.api.getDocumentVersions(lookupId).subscribe({
      next: (versions: any[]) => {
        console.log('[Versioning] Initial version response:', versions);

        // Case 1: The API already returned the current version.
        const currentVersion = versions.find(
          version => version.isCurrent === true
        );

        if (currentVersion) {
          uploadUsingCurrentVersion(currentVersion);
          return;
        }

        // Case 2: The selected document is an older version.
        // Find the ID of the document it points to.
        const linkedCurrentId = versions.find(
          version => Number(version.currentDocumentId) > 0
        )?.currentDocumentId;

        if (!linkedCurrentId) {
          console.error(
            '[Versioning] No current version or linked current document ID:',
            versions
          );

          this.versioningLoading.set(false);
          this.versioningError.set(
            this.t('DOCUMENT_REVIEW.ERRORS.FIND_CURRENT_DOCUMENT')
          );
          return;
        }

        console.log(
          '[Versioning] Following currentDocumentId:',
          linkedCurrentId
        );

        // Request the version history again using the linked current document ID.
        this.api.getDocumentVersions(Number(linkedCurrentId)).subscribe({
          next: (latestVersions: any[]) => {
            console.log(
              '[Versioning] Version response using linked current ID:',
              latestVersions
            );

            const latestCurrentVersion = latestVersions.find(
              version => version.isCurrent === true
            );

            if (!latestCurrentVersion) {
              console.error(
                '[Versioning] Current version not found in linked response:',
                latestVersions
              );

              this.versioningLoading.set(false);
              this.versioningError.set(
                this.t('DOCUMENT_REVIEW.ERRORS.IDENTIFY_LATEST_VERSION')
              );
              return;
            }

            // Upload against the latest version.
            uploadUsingCurrentVersion(latestCurrentVersion);
          },

          error: (err: any) => {
            console.error(
              '[Versioning] Failed to retrieve linked version history:',
              err
            );

            this.versioningLoading.set(false);
            this.versioningError.set(
              this.t('DOCUMENT_REVIEW.ERRORS.RETRIEVE_LATEST_VERSION')
            );
          }
        });
      },

      error: (err: any) => {
        console.error(
          '[Versioning] Could not retrieve document versions:',
          err
        );

        this.versioningLoading.set(false);
        this.versioningError.set(
          this.t('DOCUMENT_REVIEW.ERRORS.RETRIEVE_VERSION_INFO')
        );
      }
    });

}

private reloadReviewForDocument(documentId: number): void {
  const reviewRoute = this.router.serializeUrl(
    this.router.createUrlTree(['/document-review'], {
      queryParams: { docId: documentId }
    })
  );
  const reviewUrl = `${window.location.origin}/#${reviewRoute}`;

  // Updating only the hash changes Angular's route but does not reload the
  // browser document. Set the new route first, then force a full page reload.
  window.history.replaceState(null, '', reviewUrl);
  window.location.reload();
}

loadVersionsAgain(): void {
  this.versionsLoadedFor = null;
  this.loadDocumentVersions();
}
}
