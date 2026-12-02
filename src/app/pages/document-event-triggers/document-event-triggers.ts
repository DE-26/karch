import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LucideAngularModule, Plus, RefreshCw, Search, ChevronRight, Info } from 'lucide-angular';
import { ToastService } from '../../../service/ToastService/toast-service';
import { MetadataService } from '../../../service/MetadataService/metadata.service';
import {
  DocumentEventTrigger,
  DocumentEventTriggerRequest,
  DocumentEventTriggerService,
  TRIGGER_EVENT_TYPES,
  TriggerEventType
} from '../../../service/DocumentEventTriggerService/document-event-trigger.service';

interface FormTypeOption { value: string; label: string; }
interface TriggerEditorValues {
  name: string;
  formName: string;
  eventType: TriggerEventType | '';
  endpointPath: string;
  httpMethod: 'POST';
  timeoutMs: number | null;
}

const DEFAULT_TIMEOUT_MS = 10000;
const DUPLICATE_MESSAGE = 'A trigger already exists for this form and event type.';

@Component({
  selector: 'app-document-event-triggers',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  templateUrl: './document-event-triggers.html',
  styleUrl: './document-event-triggers.scss'
})
export class DocumentEventTriggers implements OnInit {
  readonly Plus = Plus;
  readonly RefreshCw = RefreshCw;
  readonly Search = Search;
  readonly ChevronRight = ChevronRight;
  readonly Info = Info;

  readonly eventTypes = TRIGGER_EVENT_TYPES;

  private readonly api = inject(DocumentEventTriggerService);
  private readonly metadata = inject(MetadataService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  // ---- left panel ----
  formTypes = signal<FormTypeOption[]>([]);
  selectedForm = signal('');
  triggers = signal<DocumentEventTrigger[]>([]);
  search = signal('');
  listLoading = signal(false);
  listError = signal('');

  filteredTriggers = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return this.triggers();
    return this.triggers().filter(t =>
      [t.name, t.eventType].some(v => (v ?? '').toLowerCase().includes(q))
    );
  });

  // ---- right panel (editor) ----
  selectedId = signal<string | null>(null);
  isNew = computed(() => this.selectedId() === null);
  private savedEditorValues = signal<TriggerEditorValues | null>(null);
  hasChanges = computed(() => {
    const saved = this.savedEditorValues();
    return !!saved && (
      this.name() !== saved.name ||
      this.formName() !== saved.formName ||
      this.eventType() !== saved.eventType ||
      this.endpointPath() !== saved.endpointPath ||
      this.httpMethod() !== saved.httpMethod ||
      this.timeoutMs() !== saved.timeoutMs
    );
  });
  editorLoading = signal(false);
  saving = signal(false);
  togglingEnabled = signal(false);
  confirmingDelete = signal(false);
  formError = signal('');
  errors = signal<Record<string, string>>({});

  name = signal('');
  formName = signal('');
  eventType = signal<TriggerEventType | ''>('');
  endpointPath = signal('');
  httpMethod = signal<'POST'>('POST');
  timeoutMs = signal<number | null>(DEFAULT_TIMEOUT_MS);
  enabled = signal(true);

  ngOnInit(): void {
    this.loadFormTypes();
  }

  goBack(): void {
    this.router.navigate(['/settings']);
  }

  // ===================== load =====================

  /** Form types come from the existing metadata service – nothing is hardcoded. */
  private loadFormTypes(): void {
    this.listLoading.set(true);
    this.metadata.getDocumentTypes().subscribe({
      next: types => {
        const options = (types ?? [])
          .filter(t => t.status !== 'I')
          .map(t => ({ value: t.formName, label: t.name || t.formName }));
        this.formTypes.set(options);
        if (options.length) {
          this.selectedForm.set(options[0].value);
          this.formName.set(options[0].value);
          this.loadTriggers();
        } else {
          this.listLoading.set(false);
        }
      },
      error: e => {
        this.listLoading.set(false);
        this.listError.set('Unable to load form types. Please try again.');
        this.httpError(e, '');
      }
    });
  }

  loadTriggers(): void {
    const form = this.selectedForm();
    if (!form) { this.triggers.set([]); return; }
    this.listLoading.set(true);
    this.listError.set('');
    this.api.list(form).subscribe({
      next: list => { this.triggers.set(list ?? []); this.listLoading.set(false); },
      error: e => {
        this.triggers.set([]);
        this.listLoading.set(false);
        this.listError.set('Unable to load triggers. Please refresh and try again.');
        this.httpError(e, '');
      }
    });
  }

  onFormFilterChange(form: string): void {
    this.selectedForm.set(form);
    this.search.set('');
    this.resetEditor();
    this.loadTriggers();
  }

  // ===================== editor =====================

  /** New / Clear: blank editor, keeping the currently selected form. */
  newTrigger(): void {
    this.resetEditor();
  }

  select(t: DocumentEventTrigger): void {
    if (t.id === this.selectedId()) return;
    this.editorLoading.set(true);
    this.formError.set('');
    this.errors.set({});
    this.api.get(t.id).subscribe({
      next: d => {
        this.editorLoading.set(false);
        this.selectedId.set(d.id);
        this.populate(d);
      },
      error: e => {
        this.editorLoading.set(false);
        if (e.status === 404) {
          this.toast.error('Trigger not found. The list has been refreshed.');
          if (this.selectedId() === t.id) this.resetEditor();
          this.loadTriggers();
        } else {
          this.httpError(e, 'Failed to load the trigger.');
        }
      }
    });
  }

  private resetEditor(): void {
    this.selectedId.set(null);
    this.savedEditorValues.set(null);
    this.name.set('');
    this.formName.set(this.selectedForm());
    this.eventType.set('');
    this.endpointPath.set('');
    this.httpMethod.set('POST');
    this.timeoutMs.set(DEFAULT_TIMEOUT_MS);
    this.enabled.set(true);
    this.errors.set({});
    this.formError.set('');
    this.confirmingDelete.set(false);
  }

  private populate(t: DocumentEventTrigger): void {
    this.name.set(t.name ?? '');
    this.formName.set(t.formName ?? '');
    this.eventType.set(t.eventType ?? '');
    this.endpointPath.set(t.endpointPath ?? '');
    this.httpMethod.set('POST');
    this.timeoutMs.set(t.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    this.enabled.set(!!t.enabled);
    this.savedEditorValues.set(this.editorValues());
    this.errors.set({});
    this.formError.set('');
  }

  private editorValues(): TriggerEditorValues {
    return {
      name: this.name(),
      formName: this.formName(),
      eventType: this.eventType(),
      endpointPath: this.endpointPath(),
      httpMethod: this.httpMethod(),
      timeoutMs: this.timeoutMs()
    };
  }

  clearError(field: string): void {
    if (!this.errors()[field]) return;
    const next = { ...this.errors() };
    delete next[field];
    this.errors.set(next);
  }

  // ===================== save =====================

  private buildRequest(): DocumentEventTriggerRequest {
    return {
      name: this.name().trim(),
      eventType: this.eventType() as TriggerEventType,
      formName: this.formName(),
      endpointPath: this.endpointPath().trim(),
      httpMethod: 'POST',
      timeoutMs: Number(this.timeoutMs()),
      enabled: this.enabled()
    };
  }

  private validate(): boolean {
    const e: Record<string, string> = {};

    const name = this.name().trim();
    if (!name) e['name'] = 'Name is required.';
    else if (name.length > 150) e['name'] = 'Name must be 150 characters or fewer.';

    if (!this.formName()) e['formName'] = 'Form type is required.';
    if (!this.eventType()) e['eventType'] = 'Event type is required.';

    const path = this.endpointPath().trim();
    if (!path) e['endpointPath'] = 'Endpoint path is required.';
    else if (!path.startsWith('/') || path.startsWith('//')) {
      e['endpointPath'] = 'Enter a relative path beginning with / (no external URL).';
    }

    const t = this.timeoutMs();
    if (t === null || !Number.isInteger(t) || t <= 0) {
      e['timeoutMs'] = 'Timeout must be a positive whole number.';
    }

    this.errors.set(e);
    return Object.keys(e).length === 0;
  }

  save(): void {
    if (this.saving() || this.editorLoading()) return;
    this.formError.set('');
    if (!this.validate()) return;

    const id = this.selectedId();
    const body = this.buildRequest();
    const request$ = id ? this.api.update(id, body) : this.api.create(body);

    this.saving.set(true);
    request$.subscribe({
      next: saved => {
        this.saving.set(false);
        this.toast.success(id ? 'Trigger updated.' : 'Trigger created.');
        this.selectedId.set(saved.id);
        this.populate(saved);
        this.selectedForm.set(saved.formName);
        this.loadTriggers();
      },
      error: e => { this.saving.set(false); this.saveError(e); }
    });
  }

  // ===================== enable / disable =====================

  /** Existing trigger: POST to /enabled immediately. New trigger: local only until Save. */
  onEnabledChange(value: boolean): void {
    const id = this.selectedId();
    if (!id) { this.enabled.set(value); return; }

    const previous = this.enabled();
    this.enabled.set(value);
    this.togglingEnabled.set(true);
    this.api.setEnabled(id, value).subscribe({
      next: t => {
        this.togglingEnabled.set(false);
        this.enabled.set(!!t.enabled); // only the toggle – other unsaved edits are untouched
        this.triggers.update(list => list.map(x => (x.id === t.id ? { ...x, enabled: t.enabled, updatedAt: t.updatedAt } : x)));
        this.toast.success(t.enabled ? 'Trigger enabled.' : 'Trigger disabled.');
      },
      error: e => {
        this.togglingEnabled.set(false);
        this.enabled.set(previous);
        this.apiError(e, 'Failed to update the trigger status.');
      }
    });
  }

  // ===================== delete =====================

  confirmDelete(): void {
    const id = this.selectedId();
    if (!id) { this.confirmingDelete.set(false); return; }
    this.api.delete(id).subscribe({
      next: () => {
        this.confirmingDelete.set(false);
        this.toast.success('Trigger deleted.');
        this.triggers.update(list => list.filter(x => x.id !== id));
        this.resetEditor();
        this.loadTriggers();
      },
      error: e => {
        this.confirmingDelete.set(false);
        if (e.status === 404) {
          this.toast.error('Trigger not found. The list has been refreshed.');
          this.resetEditor();
          this.loadTriggers();
        } else {
          this.apiError(e, 'Failed to delete the trigger.');
        }
      }
    });
  }

  // ===================== error handling =====================

  private httpError(e: HttpErrorResponse, fallback: string): void {
    if (e.status === 401) return; // auth interceptor already shows "Session expired"
    if (e.status === 403) { this.toast.error('You do not have permission to do this.'); return; }
    if (fallback) this.toast.error(fallback);
  }

  /** Non-save failures (toggle, delete): editor stays as it is. */
  private apiError(e: HttpErrorResponse, fallback: string): void {
    if (e.status === 401) return;
    if (e.status === 403) { this.toast.error('You do not have permission to do this.'); return; }
    if (e.status === 409) { this.toast.error(DUPLICATE_MESSAGE); return; }
    if (e.status >= 500) { this.toast.error('Unexpected server error. Please try again.'); return; }
    this.toast.error(this.serverMessage(e.error, fallback));
  }

  /** Save failures: show the message inside the editor and keep every unsaved edit. */
  private saveError(e: HttpErrorResponse): void {
    if (e.status === 401) return;
    if (e.status === 403) { this.toast.error('You do not have permission to do this.'); return; }
    if (e.status === 409) { this.formError.set(DUPLICATE_MESSAGE); return; }
    if (e.status === 404) {
      this.formError.set('This trigger no longer exists. Your changes are kept – save to create it again.');
      this.selectedId.set(null);
      this.loadTriggers();
      return;
    }
    if (e.status >= 500) {
      this.formError.set('Unexpected server error. Your changes are kept – please try again.');
      return;
    }
    this.formError.set(this.serverMessage(e.error, 'The request was invalid. Please check the fields and try again.'));
  }

  private serverMessage(body: any, fallback: string): string {
    if (!body) return fallback;
    if (typeof body === 'string') return body;
    if (Array.isArray(body.errors)) {
      const text = body.errors
        .map((x: any) => (typeof x === 'string' ? x : x?.defaultMessage ?? x?.message ?? ''))
        .filter(Boolean)
        .join(' ');
      if (text) return text;
    }
    return body.message || body.error || fallback;
  }
}
