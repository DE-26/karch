import {
  Component,
  OnDestroy,
  OnInit,
  ViewChild,
  ElementRef,
  inject,
  signal,
  computed
} from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../core/language.service';

import {
  CommonModule
} from '@angular/common';

import {
  FormsModule
} from '@angular/forms';

import {
  ActivatedRoute,
  Router
} from '@angular/router';

import {
  NgxExtendedPdfViewerComponent,
  NgxExtendedPdfViewerModule
} from 'ngx-extended-pdf-viewer';

import {
  LucideAngularModule,
  Check,
  X,
  Download,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Maximize2,
  List,
  Search,
  Hand,
  Type,
  RefreshCw,
  Clock,
  FileText,
  Folder,
  KeyRound,
  Tag,
  Workflow,
  User,
  CheckCircle2,
  XCircle,
  AlertCircle
} from 'lucide-angular';

import {
  CoreApiService,
  WorkflowInboxTask,
  WorkflowInstance,
  WorkflowDefinition,
  MetaDataType
} from '../../../service/CoreApiService/core-api-service';

import {
  ToastService
} from '../../../service/ToastService/toast-service';

import {
  formatToDDMMYYYY,
  formatDocTypeLabel
} from '../../shared/utils';

import {
  Subscription
} from 'rxjs';
import { WorkflowDiagramComponent } from '../../shared/workflow-diagram/workflow-diagram.component';
import { AppDatePipe } from '../../shared/app-date.pipe';
import { MentionService, TeamMember } from '../../../service/MentionService/mention-service';
import { NotificationService } from '../../../service/NotificationService/notification-service';

interface TaskDocument {
  id: string;
  fileName: string;
  docType: string;
  metadata: Record<string, any>;
}


interface MetadataDisplayField {
  label: string;
  value: string;
}

interface HistoryLogEntry {
  created: number;
  user: string;
  action: string;
  summary: string;
  fields: {
    key: string;
    value: string;
  }[];
}

@Component({
  selector: 'app-tasks',
  standalone: true,

  imports: [
    CommonModule,
    FormsModule,
    NgxExtendedPdfViewerModule,
    LucideAngularModule,
    WorkflowDiagramComponent,
    TranslateModule,
    AppDatePipe
  ],

  templateUrl: './tasks.html',
  styleUrl: './tasks.scss'
})
export class Tasks implements OnInit, OnDestroy {

  private readonly api = inject(CoreApiService);
  private readonly toast = inject(ToastService);
  readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly mentionService = inject(MentionService);
  private readonly notificationService = inject(NotificationService);
  private readonly translate = inject(TranslateService);
  readonly lang = inject(LanguageService);

  /** Shortcut for translate.instant — used for toasts and error messages built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }
  private readViewCounter = 0;
  private currentDocumentId: number | null = null;

  readonly Check = Check;
  readonly X = X;
  readonly Download = Download;
  readonly ChevronLeft = ChevronLeft;
  readonly ChevronRight = ChevronRight;
  readonly RotateCw = RotateCw;
  readonly Maximize2 = Maximize2;
  readonly List = List;
  readonly Search = Search;
  readonly Hand = Hand;
  readonly Type = Type;
  readonly RefreshCw = RefreshCw;
  readonly Clock = Clock;
  readonly FileText = FileText;
  readonly Folder = Folder;
  readonly KeyRound = KeyRound;
  readonly Tag = Tag;
  readonly Workflow = Workflow;
  readonly User = User;
  readonly CheckCircle2 = CheckCircle2;
  readonly XCircle = XCircle;
  readonly AlertCircle = AlertCircle;


  /* ==========================================================
     TASK QUEUE
     ========================================================== */

  readonly tasks = signal<WorkflowInboxTask[]>([]);

  readonly loadingTasks = signal(false);

  readonly taskError = signal<string | null>(null);

  readonly activeTaskId =
    signal<string | null>(null);

  readonly activeTask =
    computed<WorkflowInboxTask | null>(() => {

      const id = this.activeTaskId();

      if (!id) {
        return null;
      }

      return (
        this.tasks().find(
          task =>
            String(task.taskId) === String(id)
        ) ?? null
      );

    });


  /* ==========================================================
     WORKFLOW INSTANCE
     ========================================================== */

  readonly workflow =
    signal<WorkflowInstance | null>(null);

  readonly loadingWorkflow =
    signal(false);

  readonly workflowPopupOpen = signal(false);
  readonly documentWorkflows = signal<WorkflowInstance[]>([]);
  readonly selectedWorkflowForView = signal<WorkflowInstance | null>(null);
  readonly selectedWorkflowDefinition = signal<WorkflowDefinition | null>(null);
  readonly workflowViewLoading = signal(false);
  readonly workflowViewError = signal<string | null>(null);


  /* ==========================================================
     DOCUMENT
     ========================================================== */

  readonly document =
    signal<TaskDocument | null>(null);

  readonly loadingDocument =
    signal(false);

  readonly documentError =
    signal<string | null>(null);


  readonly documentTitle =
    computed(() => {

      const doc = this.document();

      return doc?.fileName ??
        'Task Review';

    });


  readonly documentType =
    computed(() => {

      return this.document()?.docType ?? '';

    });


  /* ==========================================================
     METADATA
     ========================================================== */

  readonly metadataFieldDefs =
    signal<MetaDataType[]>([]);

  readonly metadataFields =
    computed<MetadataDisplayField[]>(() => {

      const doc = this.document();

      if (!doc) {
        return [];
      }

      return this.metadataFieldDefs()
        .map(field => {

          const raw =
            doc.metadata?.[field.fieldName];

          return {
            label: field.fieldLabel,
            value:
              this.formatMetadataValue(
                raw,
                (field as any).fieldType
              )
          };

        });

    });

/* ==========================================================
   HISTORY
   Same history implementation as Document Review
   ========================================================== */

readonly logs =
  signal<any[]>([]);

readonly processedLogs =
  signal<HistoryLogEntry[]>([]);

readonly loadingHistory =
  signal(false);

private historyLoadedFor: string | null = null;
  readonly loadingMetadata =
    signal(false);


  /* ==========================================================
     DECISION
     ========================================================== */

  readonly decisionComments =
    signal('');

  readonly submittingDecision =
    signal(false);

  readonly decisionError =
    signal<string | null>(null);

/* ==========================================================
   DECISION COMMENT @MENTIONS
   ========================================================== */

@ViewChild('decisionCommentInput')
decisionCommentInputRef?: ElementRef<HTMLTextAreaElement>;

readonly decisionMentionQuery = signal<string | null>(null);
readonly decisionMentionActiveIndex = signal(0);

readonly decisionMentionResults = computed<TeamMember[]>(() => {
  const query = this.decisionMentionQuery();

  if (query === null) {
    return [];
  }

  return this.mentionService.searchMembers(query);
});

onDecisionCommentInput(event: Event): void {
  const textarea = event.target as HTMLTextAreaElement;
  const cursorPos = textarea.selectionStart ?? textarea.value.length;
  const textUpToCursor = textarea.value.substring(0, cursorPos);

  // Supports names containing spaces, e.g. @Maya Chen
  const atMatch = textUpToCursor.match(/@([^\n@]*)$/);

  if (atMatch) {
    this.decisionMentionQuery.set(atMatch[1]);
    this.decisionMentionActiveIndex.set(0);
  } else {
    this.decisionMentionQuery.set(null);
  }
}

onDecisionCommentKeydown(event: KeyboardEvent): void {
  const results = this.decisionMentionResults();

  if (this.decisionMentionQuery() === null || results.length === 0) {
    return;
  }

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault();
      this.decisionMentionActiveIndex.update(index =>
        Math.min(index + 1, results.length - 1)
      );
      break;

    case 'ArrowUp':
      event.preventDefault();
      this.decisionMentionActiveIndex.update(index =>
        Math.max(index - 1, 0)
      );
      break;

    case 'Enter':
    case 'Tab': {
      event.preventDefault();

      const member = results[this.decisionMentionActiveIndex()];

      if (member) {
        this.selectDecisionMention(member);
      }
      break;
    }

    case 'Escape':
      event.preventDefault();
      this.decisionMentionQuery.set(null);
      break;
  }
}

onDecisionCommentBlur(): void {
  // Allow a mouse click on a suggestion before closing the dropdown.
  setTimeout(() => this.decisionMentionQuery.set(null), 150);
}

selectDecisionMention(member: TeamMember): void {
  const textarea = this.decisionCommentInputRef?.nativeElement;

  if (!textarea) {
    return;
  }

  const currentText = textarea.value;
  const cursorPos = textarea.selectionStart ?? currentText.length;
  const textUpToCursor = currentText.substring(0, cursorPos);
  const atIndex = textUpToCursor.lastIndexOf('@');

  if (atIndex === -1) {
    return;
  }

  const before = currentText.substring(0, atIndex);
  const after = currentText.substring(cursorPos);
  const insertion = `@${member.name} `;
  const updatedText = `${before}${insertion}${after}`;

  this.decisionComments.set(updatedText);
  this.decisionMentionQuery.set(null);
  this.decisionMentionActiveIndex.set(0);

  setTimeout(() => {
    const newPos = (before + insertion).length;
    textarea.focus();
    textarea.setSelectionRange(newPos, newPos);
  });
}
  /* ==========================================================
     PDF / IMAGE PREVIEW
     ========================================================== */

  @ViewChild(
    NgxExtendedPdfViewerComponent
  )
  pdfViewer?: NgxExtendedPdfViewerComponent;


  readonly loadingPdf =
    signal(false);

  readonly pdfError =
    signal<string | null>(null);

  readonly pdfSrc =
    signal<string | null>(null);

  readonly pdfHttpHeaders =
    signal<Record<string, string>>({});

  readonly imagePreviewUrl =
    signal<string | null>(null);


  private previewSubscription?: Subscription;

  private imageBlobUrl: string | null = null;


  readonly currentPage =
    signal(1);

  readonly totalPages =
    signal(1);

  readonly zoom =
    signal<number | 'auto'>('auto');

  readonly rotation =
    signal<0 | 90 | 180 | 270>(0);

  readonly handToolActive =
    signal(true);

  readonly fitActive =
    signal(true);


  /* ==========================================================
     PANEL RESIZING
     ========================================================== */

  @ViewChild('taskPage')
  taskPage?: ElementRef<HTMLDivElement>;


  // Phone only: which panel is visible (same idea as the Filing page)
  readonly mobileTab =
    signal<'queue' | 'review'>('queue');

  readonly queueWidth =
    signal(300);

  readonly metadataWidth =
    signal(360);


  readonly resizing =
    signal<'left' | 'right' | null>(null);


  private readonly MIN_QUEUE = 250;
  private readonly MAX_QUEUE = 500;

  private readonly MIN_META = 300;
  private readonly MAX_META = 550;

/* ==========================================================
   REVIEW TABS
   ========================================================== */
readonly activeReviewTab =
  signal<'metadata' | 'history'>('metadata');

setReviewTab(
  tab: 'metadata' | 'history'
): void {

  this.activeReviewTab.set(tab);

  if (tab === 'history') {
    this.loadHistory();
  }

}
  /* ==========================================================
     INIT
     ========================================================== */

  ngOnInit(): void {
    void this.mentionService.ensureMembersLoaded();
    this.loadTasks();
  }

  /* ==========================================================
     LOAD TASKS
     ========================================================== */

  loadTasks(
    selectTaskId?: string
  ): void {

    this.loadingTasks.set(true);

    this.taskError.set(null);

    this.api
      .getWorkflowInbox()
      .subscribe({

        next: (tasks) => {

          const pendingTasks =
            Array.isArray(tasks)
              ? tasks
                  .filter(
                    task =>
                      String(task.status)
                        .toUpperCase() === 'PENDING'
                  )
                  .sort(
                    (a, b) =>
                      new Date(b.createdAt).getTime() -
                      new Date(a.createdAt).getTime()
                  )
              : [];

          this.tasks.set(
            pendingTasks
          );


          this.loadingTasks.set(false);


          /*
           * If a task ID was provided through
           * the route, try to select it.
           */

          const routeTaskId =
            selectTaskId ??
            this.route.snapshot
              .queryParamMap
              .get('taskId');


          if (routeTaskId) {

            const found =
              pendingTasks.find(
                task =>
                  String(task.taskId) ===
                  String(routeTaskId)
              );

            if (found) {

              this.selectTask(found);

              return;

            }

          }


          /*
           * Keep current task if it still exists.
           */

          const current =
            this.activeTaskId();


          if (
            current &&
            pendingTasks.some(
              task =>
                String(task.taskId) ===
                String(current)
            )
          ) {

            const currentTask =
              pendingTasks.find(
                task =>
                  String(task.taskId) ===
                  String(current)
              );

            if (currentTask) {
              this.selectTask(
                currentTask,
                false
              );
            }

            return;

          }


          /*
           * Otherwise select first task.
           */

          if (pendingTasks.length > 0) {

            this.selectTask(
              pendingTasks[0]
            );

          } else {

            this.clearActiveTask();

          }

        },


        error: (error) => {

          console.error(
            'Failed to load workflow inbox:',
            error
          );

          this.tasks.set([]);

          this.loadingTasks.set(false);

          this.taskError.set(
            this.t('TASKS.ERRORS.LOAD_TASKS')
          );

        }

      });

  }


  /* ==========================================================
     SELECT TASK
     ========================================================== */

  selectTask(
    task: WorkflowInboxTask,
    updateUrl = true
  ): void {

    if (!task) {
      return;
    }


    this.activeTaskId.set(
      String(task.taskId)
    );


    this.workflow.set(null);

    this.document.set(null);

    this.metadataFieldDefs.set([]);

    this.documentError.set(null);

    this.historyLoadedFor = null;

    this.logs.set([]);

    this.processedLogs.set([]);

    this.loadingHistory.set(false);
    
    this.pdfError.set(null);

    this.decisionComments.set('');

    this.decisionError.set(null);


    if (updateUrl) {

      this.router.navigate(
        [],
        {
          relativeTo: this.route,
          queryParams: {
            taskId: task.taskId
          },
          queryParamsHandling: 'merge',
          replaceUrl: true
        }
      );

    }


    this.loadWorkflow(task);

    this.loadTaskDocument(task);

  }


  /* ==========================================================
     LOAD WORKFLOW INSTANCE
     ========================================================== */

  private loadWorkflow(
    task: WorkflowInboxTask
  ): void {

    if (!task.workflowId) {
      return;
    }


    this.loadingWorkflow.set(true);


    this.api
      .getWorkflow(
        String(task.workflowId)
      )
      .subscribe({

        next: workflow => {

          this.workflow.set(
            workflow
          );

          this.loadingWorkflow.set(
            false
          );

        },

        error: error => {

          console.error(
            'Failed to load workflow:',
            error
          );

          this.workflow.set(null);

          this.loadingWorkflow.set(
            false
          );

        }

      });

  }

  openDocumentWorkflow(): void {
    const documentId = this.document()?.id;
    if (!documentId) return;

    this.workflowPopupOpen.set(true);
    this.workflowViewLoading.set(true);
    this.workflowViewError.set(null);
    this.documentWorkflows.set([]);
    this.selectedWorkflowForView.set(null);
    this.selectedWorkflowDefinition.set(null);

    this.api.getWorkflowByDocumentId(documentId).subscribe({
      next: workflows => {
        const list = Array.isArray(workflows) ? workflows : [];
        this.documentWorkflows.set(list);
        this.workflowViewLoading.set(false);
        if (!list.length) {
          this.workflowViewError.set(this.t('TASKS.ERRORS.NO_WORKFLOWS'));
        } else if (list.length === 1) {
          this.selectWorkflowForView(list[0]);
        }
      },
      error: error => {
        console.error('Unable to load workflows for task document:', error);
        this.workflowViewLoading.set(false);
        this.workflowViewError.set(this.t('TASKS.ERRORS.LOAD_WORKFLOW'));
      }
    });
  }

  selectWorkflowForView(workflow: WorkflowInstance): void {
    this.selectedWorkflowForView.set(workflow);
    this.selectedWorkflowDefinition.set(null);
    this.workflowViewLoading.set(true);
    this.workflowViewError.set(null);
    this.api.getWorkflowDefinition(workflow.workflowName).subscribe({
      next: definition => {
        this.selectedWorkflowDefinition.set(definition);
        this.workflowViewLoading.set(false);
      },
      error: error => {
        console.error('Unable to load task workflow definition:', error);
        this.workflowViewLoading.set(false);
        this.workflowViewError.set(this.t('TASKS.ERRORS.LOAD_WORKFLOW_DEFINITION'));
      }
    });
  }

  backToWorkflowList(): void {
    this.selectedWorkflowForView.set(null);
    this.selectedWorkflowDefinition.set(null);
    this.workflowViewError.set(null);
  }

  closeWorkflowView(): void {
    this.workflowPopupOpen.set(false);
    this.documentWorkflows.set([]);
    this.selectedWorkflowForView.set(null);
    this.selectedWorkflowDefinition.set(null);
    this.workflowViewError.set(null);
  }

  /* ==========================================================
     LOAD DOCUMENT
     ========================================================== */

  private loadTaskDocument(
    task: WorkflowInboxTask
  ): void {

    const documentId =
      Number(task.businessKey);


    if (
      !task.businessKey ||
      Number.isNaN(documentId)
    ) {

      this.documentError.set(
        this.t('TASKS.ERRORS.INVALID_TASK_DOCUMENT')
      );

      return;

    }


    this.loadingDocument.set(true);


    this.api
      .getDocumentById(documentId)
      .subscribe({

        next: (doc: any) => {

          if (!doc) {

            this.documentError.set(
              this.t('TASKS.ERRORS.DOCUMENT_NOT_FOUND')
            );

            this.loadingDocument.set(false);

            return;

          }


          const record: TaskDocument = {

            id: String(
              doc.id ??
              doc.Y_DOCUMENT_ID ??
              task.businessKey
            ),

            fileName:
              doc.Y_FILENAME ??
              'Untitled document',

            docType:
              formatDocTypeLabel(
                doc.Y_METADATA_FORM ??
                ''
              ),

            metadata:
              doc

          };


          this.document.set(
            record
          );


          this.loadingDocument.set(
            false
          );


          this.loadMetadataFields(
            record
          );


          this.loadDocumentPreview(
            record
          );

        },


        error: error => {

          console.error(
            'Failed to load task document:',
            error
          );

          this.document.set(null);

          this.documentError.set(
            this.t('TASKS.ERRORS.LOAD_DOCUMENT')
          );

          this.loadingDocument.set(
            false
          );

        }

      });

  }


  /* ==========================================================
     METADATA
     ========================================================== */

  private loadMetadataFields(
    document: TaskDocument
  ): void {

    const documentTypeId =
      String(
        document.metadata?.[
          'Y_METADATA_FORM_ID'
        ] ??
        document.metadata?.[
          'Y_METADATA_FORM'
        ] ??
        ''
      );


    if (!documentTypeId) {

      this.metadataFieldDefs.set([]);

      return;

    }


    this.loadingMetadata.set(true);


    this.api
      .getMetaDataTypes(
        documentTypeId
      )
      .subscribe({

        next: fields => {

          this.metadataFieldDefs.set(
            fields ?? []
          );

          this.loadingMetadata.set(
            false
          );

        },

        error: error => {

          console.error(
            'Failed to load metadata:',
            error
          );

          this.metadataFieldDefs.set([]);

          this.loadingMetadata.set(
            false
          );

        }

      });

  }


  private formatMetadataValue(
    value: unknown,
    fieldType?: string
  ): string {

    const raw =
      Array.isArray(value)
        ? value[0]
        : value;


    if (
      raw === undefined ||
      raw === null ||
      raw === ''
    ) {

      return '—';

    }


    if (
      fieldType === 'date'
    ) {

      return this.formatMetadataDate(
        raw
      );

    }


    return String(raw);

  }


  private formatMetadataDate(
    value: unknown
  ): string {

    if (value instanceof Date) {

      return Number.isNaN(
        value.getTime()
      )
        ? '—'
        : formatToDDMMYYYY(value);

    }


    if (
      typeof value !== 'string'
    ) {

      return String(value ?? '—');

    }


    const compactMatch =
      value
        .trim()
        .match(
          /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/
        );


    const parsedDate =
      compactMatch
        ? new Date(
            Date.UTC(
              Number(compactMatch[1]),
              Number(compactMatch[2]) - 1,
              Number(compactMatch[3]),
              Number(compactMatch[4]),
              Number(compactMatch[5]),
              Number(compactMatch[6])
            )
          )
        : new Date(value);


    return Number.isNaN(
      parsedDate.getTime()
    )
      ? value
      : formatToDDMMYYYY(
          parsedDate
        );

  }


  /* ==========================================================
     DOCUMENT TYPE
     ========================================================== */

  fileKind():
    'pdf' |
    'image' |
    'unsupported' {

    const fileName =
      this.document()?.fileName
        ?.toLowerCase() ?? '';


    if (
      fileName.endsWith('.pdf')
    ) {

      return 'pdf';

    }


    if (
      fileName.endsWith('.png') ||
      fileName.endsWith('.jpg') ||
      fileName.endsWith('.jpeg') ||
      fileName.endsWith('.gif') ||
      fileName.endsWith('.webp') ||
      fileName.endsWith('.bmp') ||
      fileName.endsWith('.tif') ||
      fileName.endsWith('.tiff')
    ) {

      return 'image';

    }


    return 'unsupported';

  }


  /* ==========================================================
     DOCUMENT PREVIEW
     ========================================================== */

  private loadDocumentPreview(
    document: TaskDocument
  ): void {

    const documentId =
      Number(document.id);


    this.revokeImageBlobUrl();


    this.previewSubscription
      ?.unsubscribe();


    this.pdfSrc.set(null);

    this.imagePreviewUrl.set(null);

    this.pdfError.set(null);


    this.currentPage.set(1);

    this.totalPages.set(1);

    this.zoom.set('auto');

    this.rotation.set(0);

    this.fitActive.set(true);


    if (
      !documentId ||
      Number.isNaN(documentId)
    ) {

      this.pdfError.set(
        this.t('TASKS.ERRORS.NO_VALID_DOCUMENT_ID')
      );

      return;

    }


    const kind =
      this.fileKind();


    if (
      kind === 'unsupported'
    ) {

      this.pdfError.set(
        this.t('TASKS.ERRORS.CANNOT_PREVIEW')
      );

      return;

    }


    this.loadingPdf.set(true);


    if (
      kind === 'pdf'
    ) {

      this.pdfHttpHeaders.set(
        this.api.getPdfHttpHeaders()
      );

      this.readViewCounter = 0;
			this.currentDocumentId = documentId; 
      this.readViewCounter++;
        if (this.readViewCounter === 1) {
          this.api.logDocumentRead(documentId).subscribe({
            error: err => console.error('Failed to log document read', err)
          });
        }


      this.pdfSrc.set(
        this.api.getDocumentStreamV2Url(
          documentId
        )
      );


      return;

    }


    this.previewSubscription =
      this.api
        .getDocumentStream(
          documentId
        )
        .subscribe({

          next: blob => {

            const url =
              URL.createObjectURL(
                blob
              );


            this.imageBlobUrl =
              url;


            this.imagePreviewUrl.set(
              url
            );


            this.loadingPdf.set(
              false
            );

          },

          error: error => {

            console.error(
              'Failed to load document preview:',
              error
            );

            this.pdfError.set(
              this.t('TASKS.ERRORS.LOAD_PREVIEW')
            );

            this.loadingPdf.set(
              false
            );

          }

        });

  }


  /* ==========================================================
     PDF EVENTS
     ========================================================== */

  pdfLoaded(
    event: any
  ): void {

    if (
      event?.pagesCount
    ) {

      this.totalPages.set(
        event.pagesCount
      );

     

    }


    this.loadingPdf.set(
      false
    );

  }


  onPageRendered(
    event: any
  ): void {

    this.loadingPdf.set(
      false
    );

  }


  /* ==========================================================
     PDF CONTROLS
     ========================================================== */

  setHandTool(
    active: boolean
  ): void {

    this.handToolActive.set(
      active
    );

  }


  zoomIn(): void {

    this.fitActive.set(false);


    const current =
      typeof this.zoom() === 'number'
        ? this.zoom() as number
        : 100;


    this.zoom.set(
      Math.min(
        current + 10,
        500
      )
    );

  }


  zoomOut(): void {

    this.fitActive.set(false);


    const current =
      typeof this.zoom() === 'number'
        ? this.zoom() as number
        : 100;


    this.zoom.set(
      Math.max(
        current - 10,
        20
      )
    );

  }


  fitWidth(): void {

    this.fitActive.set(
      true
    );

    this.zoom.set(
      'auto'
    );

  }


  previousPage(): void {

    if (
      this.currentPage() > 1
    ) {

      this.currentPage.update(
        value => value - 1
      );

    }

  }


  nextPage(): void {

    if (
      this.currentPage() <
      this.totalPages()
    ) {

      this.currentPage.update(
        value => value + 1
      );

    }

  }


  goToPage(
    event: Event
  ): void {

    const input =
      event.target as HTMLInputElement;

    const value =
      Number(input.value);


    if (
      !Number.isNaN(value) &&
      value >= 1 &&
      value <= this.totalPages()
    ) {

      this.currentPage.set(
        value
      );

    }

  }


  rotate(): void {

    const next: Record<
      0 | 90 | 180 | 270,
      0 | 90 | 180 | 270
    > = {

      0: 90,

      90: 180,

      180: 270,

      270: 0

    };


    this.rotation.set(
      next[this.rotation()]
    );

  }


  /* ==========================================================
     DOWNLOAD
     ========================================================== */

  downloadDocument(): void {

    const documentId =
      Number(
        this.document()?.id
      );


    if (
      !documentId ||
      Number.isNaN(documentId)
    ) {

      this.toast.error(
        this.t('TASKS.ERRORS.DOWNLOAD_INVALID')
      );

      return;

    }


    this.api
      .getDocumentStream(
        documentId,
        'downloadDoc'
      )
      .subscribe({

        next: blob => {

          const url =
            URL.createObjectURL(
              blob
            );


          const link =
            document.createElement(
              'a'
            );


          link.href = url;

          link.download =
            this.document()?.fileName ??
            `document-${documentId}`;


          document.body.appendChild(
            link
          );


          link.click();

          link.remove();


          URL.revokeObjectURL(
            url
          );

        },

        error: error => {

          console.error(
            'Download failed:',
            error
          );

          this.toast.error(
            this.t('TASKS.ERRORS.DOWNLOAD_FAILED')
          );

        }

      });

  }


  /* ==========================================================
     APPROVE / REJECT
     ========================================================== */

  approveTask(): void {

    this.submitDecision(
      'APPROVED'
    );

  }


  rejectTask(): void {

    this.submitDecision(
      'REJECTED'
    );

  }


  private submitDecision(
  decision: 'APPROVED' | 'REJECTED'
): void {
  const task = this.activeTask();

  if (!task || this.submittingDecision()) {
    return;
  }

  const comments = this.decisionComments().trim();
  const documentId = Number(task.businessKey);

  if (comments && (!documentId || Number.isNaN(documentId))) {
    this.decisionError.set(
      this.t('TASKS.ERRORS.COMMENT_NO_DOCUMENT')
    );
    return;
  }

  this.submittingDecision.set(true);
  this.decisionError.set(null);

  const submitWorkflowDecision = (): void => {
    this.api
      .submitWorkflowDecision(task.taskId, decision, comments)
      .subscribe({
        next: response => {
          console.log('Workflow decision submitted:', response);

          this.submittingDecision.set(false);

          this.toast.success(
            decision === 'APPROVED'
              ? this.t('TASKS.MESSAGES.APPROVED')
              : this.t('TASKS.MESSAGES.REJECTED')
          );

          this.activeTaskId.set(null);
          this.workflow.set(null);
          this.document.set(null);
          this.decisionComments.set('');

          this.loadTasks();
        },

        error: error => {
          console.error('Failed to submit workflow decision:', error);

          this.submittingDecision.set(false);

          this.decisionError.set(
            error?.error?.message ??
            this.t('TASKS.ERRORS.SUBMIT_DECISION')
          );

          this.toast.error(this.t('TASKS.ERRORS.SUBMIT_DECISION_SHORT'));
        }
      });
  };

  // No comment was entered: submit the decision normally.
  if (!comments) {
    submitWorkflowDecision();
    return;
  }

  const currentUserName = this.mentionService.currentUserName();

  const mentionedIds = [
    ...new Set(
      this.mentionService
        .extractMentions(comments)
        .map(member => String(member.id))
    )
  ];

  
if (mentionedIds.length === 0) {
  this.submittingDecision.set(false);

  this.decisionError.set(
    this.t('TASKS.ERRORS.MENTION_REQUIRED')
  );

  this.toast.error(
    this.t('TASKS.ERRORS.MENTION_REQUIRED_SHORT')
  );

  return;
}

  // Save the comment using the same API as Document Review.
  this.api.addWorkflowComment(
      documentId,
      mentionedIds,
      currentUserName,
      comments
    )
    .subscribe({
      next: () => {
        this.notificationService.refresh();

        // Only submit the decision after the comment API succeeds.
        submitWorkflowDecision();
      },

      error: error => {
        console.error('Failed to save workflow decision comment:', error);

        this.submittingDecision.set(false);

        this.decisionError.set(
          this.t('TASKS.ERRORS.COMMENT_SAVE')
        );

        this.toast.error(this.t('TASKS.ERRORS.COMMENT_SAVE_SHORT'));
      }
    });
}

/* ==========================================================
   HISTORY TAB
   Reuses the same history API/processing as Document Review
   ========================================================== */

private loadHistory(): void {

  const task = this.activeTask();

  if (!task) {
    return;
  }

  const documentId =
    Number(task.businessKey);

  if (
    !documentId ||
    Number.isNaN(documentId)
  ) {
    return;
  }

  /*
   * Don't reload history every time
   * the user switches between tabs.
   */

  if (
    this.historyLoadedFor ===
    String(documentId)
  ) {
    return;
  }

  this.loadingHistory.set(true);

  this.api
    .getHistoryByDocumentIdPPIM(documentId)
    .subscribe({

      next: (history) => {

        this.logs.set(
          history ?? []
        );

        this.processedLogs.set(

          this.logs().map(
            entry => ({

              created:
                entry.created,

              user:
                entry.user,

              action:
                entry.action,

              summary:
                entry.summary,

              fields:
                this.getEntryFields(entry)

            })
          )

        );

        this.historyLoadedFor =
          String(documentId);

        this.loadingHistory.set(false);

      },

      error: (error) => {

        console.error(
          'Failed to load history:',
          error
        );

        this.logs.set([]);

        this.processedLogs.set([]);

        this.loadingHistory.set(false);

      }

    });

}


private getEntryFields(
  entry: any
): {
  key: string;
  value: string;
}[] {

  if (!entry?.entry) {
    return [];
  }

  try {

    const parsed =
      JSON.parse(entry.entry);

    return Object.keys(parsed)
      .map(key => ({

        key,

        value:
          String(
            parsed[key] ?? ''
          )

      }));

  } catch (error) {

    console.error(
      'Failed to parse history entry:',
      error
    );

    return [];

  }

}


badgeClass(
  action: string
): string {

  switch (action) {

    case 'injestDoc':
      return 'badge-create';

    case 'updateMetaData':
      return 'badge-update';

    case 'readDoc':
      return 'badge-read';

    case 'downloadDoc':
      return 'badge-download';

    default:
      return 'badge-default';

  }

}


badgeLabel(
  action: string
): string {

  switch (action) {

    case 'injestDoc':
      return 'COMMON.HISTORY_ACTIONS.INGESTED';

    case 'updateMetaData':
      return 'COMMON.HISTORY_ACTIONS.UPDATED';

    case 'readDoc':
      return 'COMMON.HISTORY_ACTIONS.READ';

    case 'downloadDoc':
      return 'COMMON.HISTORY_ACTIONS.DOWNLOADED';

    default:
      // returns a translation key; the HTML translates it (unknown actions are shown as they are)
      return action || 'COMMON.HISTORY_ACTIONS.ACTIVITY';

  }

}
  /* ==========================================================
     TASK HELPERS
     ========================================================== */

  taskStatusClass(
    task: WorkflowInboxTask
  ): string {

    return String(
      task.status ?? ''
    )
      .toLowerCase();

  }


  formatTaskDate(
    value: string
  ): string {

    if (!value) {
      return '';
    }


    const date =
      new Date(value);


    if (
      Number.isNaN(
        date.getTime()
      )
    ) {

      return value;

    }


    return date.toLocaleDateString(
      'en-US',
      {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      }
    );

  }


  formatTaskTime(
    value: string
  ): string {

    if (!value) {
      return '';
    }


    const date =
      new Date(value);


    if (
      Number.isNaN(
        date.getTime()
      )
    ) {

      return '';

    }


    return date.toLocaleTimeString(
      'en-US',
      {
        hour: 'numeric',
        minute: '2-digit'
      }
    );

  }


  /* ==========================================================
     RESIZING
     ========================================================== */

  startResize(
    event: MouseEvent,
    panel:
      'left' |
      'right'
  ): void {

    event.preventDefault();

    this.resizing.set(
      panel
    );


    document.addEventListener(
      'mousemove',
      this.onMouseMove
    );


    document.addEventListener(
      'mouseup',
      this.stopResize
    );


    document.body.classList.add(
      'resizing'
    );

  }


  onMouseMove =
    (event: MouseEvent): void => {

      if (
        !this.resizing() ||
        !this.taskPage
      ) {

        return;

      }


      const rect =
        this.taskPage
          .nativeElement
          .getBoundingClientRect();


      if (
        this.resizing() ===
        'left'
      ) {

        const width =
          event.clientX -
          rect.left;


        this.queueWidth.set(
          Math.max(
            this.MIN_QUEUE,
            Math.min(
              this.MAX_QUEUE,
              width
            )
          )
        );

      } else {

        const width =
          rect.right -
          event.clientX;


        this.metadataWidth.set(
          Math.max(
            this.MIN_META,
            Math.min(
              this.MAX_META,
              width
            )
          )
        );

      }

    };


  stopResize =
    (): void => {

      document.body.classList.remove(
        'resizing'
      );


      this.resizing.set(
        null
      );


      document.removeEventListener(
        'mousemove',
        this.onMouseMove
      );


      document.removeEventListener(
        'mouseup',
        this.stopResize
      );

    };


  /* ==========================================================
     CLEAR
     ========================================================== */

  private clearActiveTask(): void {

    this.activeTaskId.set(
      null
    );

    this.workflow.set(
      null
    );

    this.document.set(
      null
    );

    this.metadataFieldDefs.set([]);

    this.pdfSrc.set(null);

    this.imagePreviewUrl.set(null);

    this.decisionComments.set('');

  }


  /* ==========================================================
     DESTROY
     ========================================================== */

  ngOnDestroy(): void {

    this.previewSubscription
      ?.unsubscribe();


    this.revokeImageBlobUrl();


    document.removeEventListener(
      'mousemove',
      this.onMouseMove
    );


    document.removeEventListener(
      'mouseup',
      this.stopResize
    );


    document.body.classList.remove(
      'resizing'
    );

  }


  private revokeImageBlobUrl(): void {

    if (
      this.imageBlobUrl
    ) {

      URL.revokeObjectURL(
        this.imageBlobUrl
      );

      this.imageBlobUrl = null;

    }


    this.imagePreviewUrl.set(
      null
    );

  }

}
