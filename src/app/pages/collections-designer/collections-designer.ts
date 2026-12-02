import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  LucideAngularModule, ArrowLeft, Plus
} from 'lucide-angular';
import { ToastService } from '../../../service/ToastService/toast-service';
import {
  DEFAULT_NODE_SOLR_QUERY,
  CollectionAdminService, MetadataFieldOption, VirtualCollectionDetail,
  VirtualCollectionSaveRequest, VirtualCollectionSummary
} from '../../../service/CollectionService/collection-admin.service';
import {
  CollectionGroupDraft,
  CollectionGroupDraftStore,
  isCollectionGroupDraft
} from '../collection-group/collection-group-draft';

/** One GROUP level in the editor. `key` is only for stable rendering while reordering. */
interface GroupRow { key: number; name: string; groupField: string; }

@Component({
  selector: 'app-collections-designer',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  templateUrl: './collections-designer.html',
  styleUrl: './collections-designer.scss'
})
export class CollectionsDesigner implements OnInit {
  readonly ArrowLeft = ArrowLeft;
  readonly Plus = Plus;

  private readonly api = inject(CollectionAdminService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly groupDraftStore = inject(CollectionGroupDraftStore);

  private keySeq = 0;
  private sortOrder = 10; // collection-level sortOrder (kept from server, default 10 for new)

  // left panel
  collections = signal<VirtualCollectionSummary[]>([]);
  listLoading = signal(false);

  // editor state
  selectedId = signal<number | null>(null);
  isNew = signal(false);
  editorOpen = computed(() => this.isNew() || this.selectedId() !== null);
  editorLoading = signal(false);
  saving = signal(false);
  confirmingDelete = signal(false);
  private savedSnapshot = signal<string | null>(null);
  hasChanges = computed(() => {
    const snapshot = this.savedSnapshot();
    return snapshot !== null && JSON.stringify(this.buildRequest()) !== snapshot;
  });

  name = signal('');
  description = signal('');
  active = signal(true);
  solrQuery = signal('');
  groups = signal<GroupRow[]>([]);

  // dropdown data
  fields = signal<MetadataFieldOption[]>([]);
  /** Keeps a saved groupField selectable even if it is not in the currently loaded field list. */
  fieldOptions = computed<MetadataFieldOption[]>(() => {
    const list = this.fields().filter(f =>
      typeof f.facetable === 'boolean' ? f.facetable : f.fieldType?.toLowerCase() === 'string'
    );
    const missing = [...new Set(this.groups().map(g => g.groupField))]
      .filter(f => f && !list.some(x => x.fieldName === f));
    return [...list, ...missing.map(f => ({ fieldName: f, fieldLabel: f, fieldType: 'string' }))];
  });

  // messages
  errors = signal<Record<string, string>>({});
  formError = signal('');

  ngOnInit(): void {
    const navigationState = this.router.getCurrentNavigation()?.extras.state;
    const stateDraft = navigationState?.['collectionDraft']
      ?? window.history.state?.collectionDraft
      ?? this.groupDraftStore.take();
    const draft = isCollectionGroupDraft(stateDraft) ? stateDraft : null;
    if (draft) {
      this.restoreDraft(draft);
      this.groupDraftStore.clear();
    }
    this.loadList();
    this.loadFields(draft ? this.formFromQuery(draft.body.solrQuery) : undefined);
  }

  goBack(): void {
    this.router.navigate(['/settings']);
  }

  manageGroups(): void {
    const collectionDraft: CollectionGroupDraft = {
      collectionId: this.selectedId(),
      isNew: this.isNew(),
      body: this.buildRequest(),
      savedSnapshot: this.savedSnapshot()
    };
    this.groupDraftStore.set(collectionDraft);
    this.router.navigate(['/collections-designer/manage-groups'], {
      state: { collectionDraft }
    });
  }

  private restoreDraft(draft: CollectionGroupDraft): void {
    this.selectedId.set(draft.collectionId);
    this.isNew.set(draft.isNew);
    this.name.set(draft.body.name);
    this.description.set(draft.body.description);
    this.solrQuery.set(draft.body.solrQuery);
    this.active.set(draft.body.active);
    this.sortOrder = draft.body.sortOrder;
    this.groups.set(
      draft.body.nodes
        .filter(node => node.nodeType === 'GROUP')
        .map(node => this.row(node.name, node.groupField ?? ''))
    );
    this.savedSnapshot.set(draft.savedSnapshot);
  }

  // ---------- loading ----------
  private loadList(after?: () => void): void {
    this.listLoading.set(true);
    this.api.list().subscribe({
      next: list => { this.collections.set(list); this.listLoading.set(false); after?.(); },
      error: e => { this.listLoading.set(false); this.httpError(e, 'Unable to load collections.'); }
    });
  }

  private loadFields(formName?: string): void {
    this.api.metadataFields(formName).subscribe({
      next: f => this.fields.set(f ?? []),
      error: e => this.httpError(e, 'Unable to load metadata fields.')
    });
  }

  select(c: VirtualCollectionSummary): void {
    this.clearMessages();
    this.isNew.set(false);
    this.selectedId.set(c.id);
    this.editorLoading.set(true);
    this.savedSnapshot.set(null);
    this.api.get(c.id).subscribe({
      next: d => { this.apply(d); this.editorLoading.set(false); },
      error: e => { this.editorLoading.set(false); this.httpError(e, 'Unable to load the collection.'); }
    });
  }

  private apply(d: VirtualCollectionDetail): void {
    this.name.set(d.name);
    this.description.set(d.description);
    this.active.set(d.active);
    this.solrQuery.set(d.solrQuery);
    this.sortOrder = d.sortOrder;
    this.groups.set(
      d.nodes.filter(n => n.nodeType === 'GROUP').map(n => this.row(n.name, n.groupField ?? ''))
    );
    this.savedSnapshot.set(JSON.stringify(this.buildRequest()));
    this.loadFields(this.formFromQuery(d.solrQuery));
  }

  newCollection(): void {
    this.clearMessages();
    this.selectedId.set(null);
    this.isNew.set(true);
    this.name.set('');
    this.description.set('');
    this.active.set(true);
    this.solrQuery.set('');
    this.sortOrder = 10;
    this.groups.set([]);
    this.savedSnapshot.set(null);
    this.loadFields();
  }

  /** Y_METADATA_FORM:"Invoices" -> "Invoices"; anything else -> undefined (cross-form). */
  private formFromQuery(q: string): string | undefined {
    return /Y_METADATA_FORM\s*:\s*"([^"]+)"/.exec(q ?? '')?.[1];
  }

  onSolrBlur(): void {
    this.loadFields(this.formFromQuery(this.solrQuery()));
  }

  // ---------- hierarchy editing (local only, no API call until Save) ----------
  private row(name: string, groupField: string): GroupRow {
    return { key: ++this.keySeq, name, groupField };
  }

  addGroup(): void {
    this.groups.update(g => [...g, this.row('', '')]);
    this.clearGroupErrors();
  }

  removeGroup(i: number): void {
    this.groups.update(g => g.filter((_, idx) => idx !== i));
    this.clearGroupErrors();
  }

  move(i: number, dir: -1 | 1): void {
    const j = i + dir;
    this.groups.update(g => {
      if (j < 0 || j >= g.length) return g;
      const copy = [...g];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
    this.clearGroupErrors();
  }

  updateGroup(i: number, patch: Partial<GroupRow>): void {
    this.groups.update(g => g.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
    this.clearGroupErrors();
  }

  onFieldPicked(i: number, fieldName: string): void {
    const option = this.fieldOptions().find(f => f.fieldName === fieldName);
    const label = option?.fieldLabel || fieldName;
    const patch: Partial<GroupRow> = { groupField: fieldName };
    if (!this.groups()[i].name.trim()) patch.name = label; // default the level name from the field label
    this.updateGroup(i, patch);
  }

  // ---------- validation + save ----------
  private validate(): boolean {
    const e: Record<string, string> = {};
    if (!this.name().trim()) e['name'] = 'Collection name is required.';
    const queryError = this.validateSolrQuery(this.solrQuery());
    if (queryError) e['solrQuery'] = queryError;

    const seenGroupFields = new Set<string>();
    this.groups().forEach((group, index) => {
      const groupName = group.name.trim();
      const groupField = group.groupField.trim();
      if (!groupName) e[`g${index}.name`] = 'Grouping level name is required.';
      if (!groupField) {
        e[`g${index}.field`] = 'Select a grouping field.';
      } else if (seenGroupFields.has(groupField)) {
        e[`g${index}.field`] = 'This grouping field is already used in another level.';
      } else {
        seenGroupFields.add(groupField);
      }
    });

    this.errors.set(e);
    return Object.keys(e).length === 0;
  }

  /** Client-side structural checks; the API remains the authority on Solr query validity. */
  private validateSolrQuery(value: string): string {
    const query = value.trim();
    if (!query) return 'Base Solr query is required.';
    if (/[\r\n\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(query)) return 'Base Solr query contains invalid characters.';
    if (!/^Y_METADATA_FORM:"(?:\\.|[^"\\])+"$/.test(query)) {
      return 'Use the format Y_METADATA_FORM:"Invoices".';
    }
    let quoted = false;
    let escaped = false;
    let depth = 0;
    for (const char of query) {
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (char === '"') { quoted = !quoted; continue; }
      if (quoted) continue;
      if (char === '(') depth++;
      if (char === ')' && --depth < 0) return 'Base Solr query has an unmatched closing parenthesis.';
    }
    if (quoted) return 'Base Solr query has an unmatched quote.';
    if (depth !== 0) return 'Base Solr query has unmatched parentheses.';
    if (/\b(?:AND|OR|NOT)\s*$/i.test(query) || /:\s*$/.test(query)) return 'Base Solr query appears incomplete.';
    return '';
  }

  private buildRequest(): VirtualCollectionSaveRequest {
    const groupNodes = this.groups().map((g, i) => ({
      name: g.name.trim(),
      nodeType: 'GROUP' as const,
      solrQuery: DEFAULT_NODE_SOLR_QUERY,
      groupField: g.groupField,
      sortOrder: i + 1,
      active: true
    }));
    return {
      name: this.name().trim(),
      description: this.description().trim(),
      solrQuery: this.solrQuery().trim(),
      active: this.active(),
      sortOrder: this.sortOrder,
      nodes: [
        ...groupNodes,
        {
          name: 'Documents',
          nodeType: 'DOCUMENTS',
          solrQuery: DEFAULT_NODE_SOLR_QUERY,
          sortOrder: groupNodes.length + 1,
          active: true
        }
      ]
    };
  }

  save(): void {
    this.formError.set('');
    if (!this.validate()) return;

    const body = this.buildRequest();
    const id = this.selectedId();
    const creating = this.isNew() || id === null;
    const request$ = creating ? this.api.create(body) : this.api.update(id!, body);

    this.saving.set(true);
    request$.subscribe({
      next: res => {
        this.saving.set(false);
        this.toast.success('Collection saved.');
        this.savedSnapshot.set(JSON.stringify(body));
        const savedId: number | null = creating ? (res?.id ?? res?.collection?.id ?? null) : id;
        this.isNew.set(false);
        this.loadList(() => {
          const match = this.collections().find(c => c.id === savedId)
            ?? this.collections().find(c => c.name === body.name);
          if (match) this.select(match);   // re-fetch: node IDs change after every save
          else this.selectedId.set(null);
        });
      },
      error: e => { this.saving.set(false); this.saveError(e); } // edits stay on screen
    });
  }

  confirmDelete(): void {
    const id = this.selectedId();
    if (id === null) return;
    this.api.delete(id).subscribe({
      next: () => {
        this.confirmingDelete.set(false);
        this.toast.success('Collection deleted.');
        this.selectedId.set(null);
        this.isNew.set(false);
        this.loadList();
      },
      error: e => { this.confirmingDelete.set(false); this.httpError(e, 'Failed to delete the collection.'); }
    });
  }

  // ---------- errors ----------
  private clearMessages(): void {
    this.errors.set({});
    this.formError.set('');
    this.confirmingDelete.set(false);
  }

  private httpError(e: HttpErrorResponse, fallback: string): void {
    if (e.status === 401) return; // auth interceptor already shows "Session expired"
    this.toast.error(e.status === 403 ? 'You do not have permission to do this.' : fallback);
  }

  private saveError(e: HttpErrorResponse): void {
    if (e.status === 401 || e.status === 403) { this.httpError(e, ''); return; }
    const mappedErrors: Record<string, string> = {};
    const unassignedErrors: string[] = [];
    for (const [field, message] of this.extractValidationErrors(e.error)) {
      const editorField = this.editorFieldForApiField(field);
      if (editorField) mappedErrors[editorField] = message;
      else unassignedErrors.push(message);
    }
    this.errors.set(mappedErrors);
    const responseMessage = this.isRecord(e.error)
      ? this.firstMessage(e.error['message']) ?? this.firstMessage(e.error['error'])
      : undefined;
    this.formError.set(
      unassignedErrors.join(' ') || responseMessage || 'Failed to save the collection.'
    );
  }

  private extractValidationErrors(body: unknown): Array<[string, string]> {
    if (!this.isRecord(body)) return [];
    const entries: Array<[string, string]> = [];
    const errorMap = body['errors'];
    if (this.isRecord(errorMap)) {
      for (const [field, value] of Object.entries(errorMap)) {
        const message = this.firstMessage(value);
        if (message) entries.push([field, message]);
      }
    } else if (Array.isArray(errorMap)) {
      this.appendViolationErrors(entries, errorMap);
    }
    for (const key of ['fieldErrors', 'violations']) {
      const violations = body[key];
      if (Array.isArray(violations)) this.appendViolationErrors(entries, violations);
    }
    return entries;
  }

  private appendViolationErrors(entries: Array<[string, string]>, violations: unknown[]): void {
    for (const violation of violations) {
      if (!this.isRecord(violation)) continue;
      const field = this.firstMessage(violation['field'])
        ?? this.firstMessage(violation['propertyPath']);
      const message = this.firstMessage(violation['defaultMessage'])
        ?? this.firstMessage(violation['message']);
      if (field && message) entries.push([field, message]);
    }
  }

  private editorFieldForApiField(field: string): string | undefined {
    const normalized = field.replace(/\[(\d+)\]/g, '.$1').toLowerCase();
    if (['name', 'collectionname'].includes(normalized)) return 'name';
    if (['solrquery', 'basesolrquery'].includes(normalized)) return 'solrQuery';
    return undefined;
  }

  private firstMessage(value: unknown): string | undefined {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) {
      return value.map(item => this.firstMessage(item)).filter((message): message is string => !!message).join(' ');
    }
    if (this.isRecord(value)) {
      return this.firstMessage(value['defaultMessage'])
        ?? this.firstMessage(value['message'])
        ?? this.firstMessage(value['detail']);
    }
    return undefined;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private clearGroupErrors(): void {
    const remaining = Object.fromEntries(
      Object.entries(this.errors()).filter(([field]) => !/^g\d+\.(name|field)$/.test(field))
    );
    this.errors.set(remaining);
  }

  clearEditorError(field: string): void {
    this.formError.set('');
    const remaining = { ...this.errors() };
    delete remaining[field];
    this.errors.set(remaining);
  }
}
