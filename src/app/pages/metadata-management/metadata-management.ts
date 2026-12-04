import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule, Plus, Upload, Save, Trash2, X, BookText, Pencil, ArrowUp, ArrowDown } from 'lucide-angular';
import { forkJoin } from 'rxjs';
import { ToastService } from '../../../service/ToastService/toast-service';
import {
  MetadataService, MetaDocumentType, MetaField, MetaFieldType, FieldRules,
  ReferenceData, ReferenceColumn, ReferenceValue, SourceType
} from '../../../service/MetadataService/metadata.service';
import { DocumentService } from '../../../service/DocumentService/document-service';

type View = 'docTypes' | 'docFields' | 'refList' | 'refConfig' | 'dbLookup' | 'lookup';
type FieldTarget = 'draft' | 'doc';

/** One row of the "Metadata Dictionary" popup: a field that already exists in at least one document type. */
interface DictionaryField {
  fieldName: string;
  fieldLabel: string;
  fieldType: MetaFieldType;
  lookupType?: string;
  docTypeNames: string[];
  referenceId?: number;
  regex?: string;
  rules?: FieldRules;
  onLabel?: string;
  offLabel?: string;
}

@Component({
  selector: 'app-metadata-management',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, LucideAngularModule],
  templateUrl: './metadata-management.html',
  styleUrl: './metadata-management.scss'
})
export class MetadataManagement implements OnInit {
  readonly Plus = Plus; readonly Upload = Upload; readonly Save = Save;
  readonly Trash2 = Trash2; readonly X = X; readonly BookText = BookText;
  readonly Pencil = Pencil; readonly ArrowUp = ArrowUp; readonly ArrowDown = ArrowDown;

  private readonly api = inject(MetadataService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly documentService = inject(DocumentService);
  private readonly translate = inject(TranslateService);

  /** Shortcut for translate.instant — used for toasts and messages built in code. */
  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }

  readonly fieldTypes: MetaFieldType[] = ['string', 'date', 'lookup','toggle'];
  readonly sourceTypes: SourceType[] = ['EXCEL', 'DATABASE'];

  view = signal<View>('docTypes');

  // ================= Document types =================
  docTypes = signal<MetaDocumentType[]>([]);
  selectedDoc = signal<MetaDocumentType | null>(null);
  draft = signal<MetaDocumentType | null>(null);
  editName = '';
  fieldEdit = signal<{ target: FieldTarget; index: number; f: MetaField } | null>(null);
  fieldStep = signal<1 | 2>(1);
  advancedOpen = signal(false);
  testInput = '';
  readonly specialChars: { v: string; labelKey?: string }[] = [
    { v: '-' }, { v: '_' }, { v: '?' }, { v: '.' },
    { v: '@' }, { v: '/' }, { v: ' ', labelKey: 'METADATA_MANAGEMENT.FIELD_MODAL.SPACE' }, { v: '#' },
    { v: '&' }, { v: '+' }, { v: '(' }, { v: ')' }
  ];



    // "has child field" checkbox state in the Add/Edit Field pop-up
  childEnabled = signal(false);

  /** fields that can be the child: lookup fields of this document type with the same reference,
   *  not the field itself, not a parent, and not already the child of another field */
  childCandidates(): MetaField[] {
    const e = this.fieldEdit(); if (!e) return [];
    const list = this.fieldsOf(e.target);
    const ref = (e.f.lookupType ?? '').trim().toLowerCase();
    const takenAsChild = new Set(
      list.filter(x => x.childFieldName && x.fieldName !== e.f.fieldName).map(x => x.childFieldName!)
    );
    return list.filter(x =>
      x.fieldType === 'lookup' &&
      x.fieldName !== e.f.fieldName &&
      !x.childFieldName &&
      (x.lookupType ?? '').trim().toLowerCase() === ref &&
      !takenAsChild.has(x.fieldName)
    );
  }

  onChildToggle(e: { f: MetaField }, checked: boolean): void {
    this.childEnabled.set(checked);
    if (!checked) delete e.f.childFieldName;
  }

  /** changing the reference invalidates the chosen child */
  onReferenceChange(f: MetaField): void {
    delete f.childFieldName;
    this.childEnabled.set(false);
  }



  // ================= Reference data =================
  refList = signal<ReferenceData[]>([]);
  refCounts = signal<Record<number, number | undefined>>({});
  refNames = computed(() => this.refList().map(r => r.name));
  dbRefs = computed(() => this.refList().filter(r => r.sourceType === 'DATABASE'));
  selectedRef = signal<ReferenceData | null>(null);
  columns = signal<ReferenceColumn[]>([]);
  values = signal<ReferenceValue[]>([]);
  refEditing = signal<ReferenceData | null>(null);
  cfgKey = '';
  cfgDisplay = '';
  uploading = signal(false);

  previewRows = computed(() => this.values().slice(0, 5));
  lookupSearch = signal('');
  picked = signal<ReferenceValue | null>(null);
  lookupRows = computed(() => {
    const q = this.lookupSearch().trim().toLowerCase();
    const all = this.values();
    if (!q) return all;
    return all.filter(v =>
      v.lookupKey.toLowerCase().includes(q) ||
      v.displayValue.toLowerCase().includes(q) ||
      Object.values(this.api.parseRowData(v)).some(x => String(x ?? '').toLowerCase().includes(q)));
  });

  ngOnInit(): void {
    this.loadDocTypes();
    this.loadRefList();
    if (this.route.snapshot.queryParamMap.get('tab') === 'refData') this.view.set('refList');
  }

  goSettings(): void { this.router.navigate(['/settings']); }

  // ----- small confirm popup (replaces window.confirm) -----
  confirmState = signal<{ title: string; message: string; confirmLabel: string; onConfirm: () => void } | null>(null);

  askConfirm(opts: { title: string; message: string; confirmLabel?: string; onConfirm: () => void }): void {
    this.confirmState.set({
      title: opts.title,
      message: opts.message,
      confirmLabel: opts.confirmLabel ?? this.t('COMMON.DELETE'),
      onConfirm: opts.onConfirm
    });
  }

  confirmYes(): void {
    const c = this.confirmState();
    this.confirmState.set(null);
    c?.onConfirm();
  }

  confirmNo(): void { this.confirmState.set(null); }

  /** `fallbackKey` is a translation key; the backend message is used when there is one. */
  private fail(err: any, fallbackKey: string): void {
    // 404 / 500 already popped by authInterceptor
    if (err?.status === 400 || err?.status === 409) this.toast.error(this.api.errorMessage(err, this.t(fallbackKey)));
  }

  // =====================================================================
  // Document types (screens 1, 2, 3)
  // =====================================================================
  loadDocTypes(selectFormName?: string, openFields = false): void {
    this.api.getDocumentTypes().subscribe({
      next: list => {
        this.docTypes.set(list ?? []);
        const keep = selectFormName ?? this.selectedDoc()?.formName;
        const found = (list ?? []).find(d => d.formName === keep);
        if (found) { this.selectedDoc.set(this.copyDoc(found)); this.editName = this.toNameInput(found.name); if (openFields) this.view.set('docFields'); }
      },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.DOCTYPES_LOAD_FAILED')
    });
  }

  selectDoc(d: MetaDocumentType): void {
    this.draft.set(null);
    this.selectedDoc.set(this.copyDoc(d));
    this.editName = this.toNameInput(d.name);
    this.view.set('docFields');   // go straight to the Metadata Fields screen
  }

  backToDocTypes(): void {
    this.fieldEdit.set(null);
    this.selectedDoc.set(null);
    this.view.set('docTypes');
  }

  newDoc(): void {
    this.selectedDoc.set(null);
    this.draft.set({ formName: '', name: '', fields: [] });
  }

  cancelDraft(): void { this.draft.set(null); }

  updateDraftFormName(d: MetaDocumentType, formName: string): void {
    this.draft.set({
      ...d,
      formName,
      name: formName.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
    });
  }

  canSaveDraft(): boolean {
    const d = this.draft();
    if (!d) return false;
    const formName = d.formName.trim();
    const name = d.name.trim();
    return this.isValidNameInput(formName) &&
      formName.length <= 32 && !!name && name.length <= 32 && d.fields.length > 0 &&
      !this.hasDuplicateNameInput(formName);
  }

  canSaveDocName(): boolean {
    const current = this.selectedDoc();
    return !!current && this.isValidNameInput(this.editName.trim()) && this.editName.trim().length <= 32 &&
      !this.hasDuplicateNameInput(this.editName, current.formName);
  }

  hasDuplicateNameInput(value: string, currentFormName?: string): boolean {
    const formName = value.trim().toLowerCase();
    if (!formName) return false;
    const displayName = this.toDisplayName(value).toLowerCase();
    return this.docTypes().some(d => d.formName !== currentFormName &&
      (d.formName.trim().toLowerCase() === formName || d.name.trim().toLowerCase() === displayName));
  }

  /** Field Name rule (same as the document type name): every word starts with a capital letter, words are joined with underscores, e.g. Contract_Number */
  isValidFieldName(value: string | undefined): boolean {
    return this.isValidNameInput((value ?? '').trim());
  }

  private isValidNameInput(value: string): boolean {
    return /^[A-Z][A-Za-z0-9]*(?:_[A-Z][A-Za-z0-9]*)*$/.test(value);
  }

  private toNameInput(name: string): string {
    return name.trim().replace(/\s+/g, '_');
  }

  private toDisplayName(nameInput: string): string {
    return nameInput.trim().replace(/_/g, ' ');
  }

  saveDocName(): void {
    const d = this.selectedDoc(); if (!d) return;
    if (this.hasDuplicateNameInput(this.editName, d.formName)) {
      this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.DOCTYPE_EXISTS'));
      return;
    }
    if (!this.canSaveDocName()) {
      this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.NAME_FORMAT'));
      return;
    }
    this.api.updateDocumentType(d.formName, { ...d, name: this.toDisplayName(this.editName) }).subscribe({
      next: () => {this.documentService.clearFieldsCache(); this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.DOCTYPE_SAVED')); this.loadDocTypes(d.formName); },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.DOCTYPE_SAVE_FAILED')
    });
  }

  hasDocChanges(): boolean {
    const current = this.selectedDoc();
    if (!current) return false;
    const saved = this.docTypes().find(d => d.formName === current.formName);
    return !!saved && (this.toDisplayName(this.editName) !== saved.name || JSON.stringify(current.fields) !== JSON.stringify(saved.fields));
  }

  discardDocChanges(): void {
    const current = this.selectedDoc();
    if (!current) return;
    const saved = this.docTypes().find(d => d.formName === current.formName);
    if (!saved) return;
    this.selectedDoc.set(this.copyDoc(saved));
    this.editName = this.toNameInput(saved.name);
    this.fieldEdit.set(null);
  }

  deactivateDoc(): void {
    const d = this.selectedDoc(); if (!d) return;
    this.askConfirm({
      title: this.t('METADATA_MANAGEMENT.CONFIRM.DEACTIVATE_TITLE'),
      message: this.t('METADATA_MANAGEMENT.CONFIRM.DEACTIVATE_MESSAGE', { name: d.name }),
      confirmLabel: this.t('METADATA_MANAGEMENT.CONFIRM.DEACTIVATE'),
      onConfirm: () => this.api.deactivateDocumentType(d.formName).subscribe({
        next: r => { this.toast.success(r?.message || this.t('METADATA_MANAGEMENT.MESSAGES.DEACTIVATED')); this.selectedDoc.set(null); this.view.set('docTypes'); this.loadDocTypes(); },
        error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.DEACTIVATE_FAILED')
      })
    });
  }

  saveDraft(): void {
    const d = this.draft(); if (!d) return;
    const formName = d.formName.trim();
    const name = d.name.trim();
    if (!/^[A-Z][A-Za-z0-9]*(?:_[A-Z][A-Za-z0-9]*)*$/.test(formName)) {
      this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.FORM_NAME_FORMAT'));
      return;
    }
    if (formName.length > 32) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.FORM_NAME_MAX')); return; }
    if (!name || name.length > 32) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.NAME_REQUIRED_MAX')); return; }
    if (this.hasDuplicateNameInput(formName)) {
      this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.DOCTYPE_EXISTS'));
      return;
    }
    if (!d.fields.length) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.ADD_ONE_FIELD')); return; }
    this.api.createDocumentType({ ...d, formName, name }).subscribe({
      next: () => {this.documentService.clearFieldsCache();
        this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.DOCTYPE_CREATED'));
        this.draft.set(null);
        this.loadDocTypes(formName, true);
      },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.DOCTYPE_CREATE_FAILED')
    });
  }

  // ----- fields (changes stay local until the document type is saved) -----
  fieldsOf(t: FieldTarget): MetaField[] {
    return (t === 'draft' ? this.draft() : this.selectedDoc())?.fields ?? [];
  }

  private applyFields(t: FieldTarget, next: MetaField[], onDone?: () => void): void {
    if (t === 'draft') {
      const d = this.draft(); if (!d) return;
      this.draft.set({ ...d, fields: next });
      onDone?.();
      return;
    }
    const d = this.selectedDoc(); if (!d) return;
    this.selectedDoc.set({ ...d, fields: next });
    onDone?.();
  }

  private copyDoc(d: MetaDocumentType): MetaDocumentType {
    return { ...d, fields: d.fields.map(field => ({ ...field })) };
  }

  private defaultRules(): FieldRules {
    return { enabled: false, mode: 'visual', charKind: 'alphanumeric', letterCase: 'mixed', specials: [], other: '', custom: '' };
  }

  // ---------- display order ----------
  /** next free order = highest existing order + 1 (a field without a stored order counts as its position) */
  nextDisplayOrder(t: FieldTarget): number {
    return this.fieldsOf(t).reduce((max, f, i) => Math.max(max, f.displayOrder ?? i + 1), 0) + 1;
  }

  /** after Up/Down/remove: order follows the list position again (1, 2, 3 ...) */
  private renumber(list: MetaField[]): MetaField[] {
    return list.map((f, i) => ({ ...f, displayOrder: i + 1 }));
  }

  openField(t: FieldTarget, index = -1): void {
    const f: MetaField = index >= 0
      ? { ...this.fieldsOf(t)[index] }
      : { fieldName: '', fieldLabel: '', fieldType: 'string', required: false };
    // "required" is not stored for any field type, it is read from the regex (a regex that accepts an empty value = not required)
    if (f.regex) f.required = !this.acceptsEmpty(f.regex);
    // Min/Max length boxes always open empty (they are not stored in the payload); a value typed there is built into the regex on Save
    f.minLen = undefined;
    f.maxLen = undefined;
    // rules: copy (never share the object with the saved field); regex without rules => open as custom regex
    if (f.rules) f.rules = { ...this.defaultRules(), ...f.rules, specials: [...(f.rules.specials ?? [])] };
    else if (f.regex) f.rules = { ...this.defaultRules(), enabled: true, mode: 'custom', custom: f.regex };
    else f.rules = this.defaultRules();
    // min/max are not stored: read them back from the saved regex (^...{min,max}$) so Edit does not ask for them again
    if (f.fieldType === 'string' && f.regex && !(f.rules.enabled && f.rules.mode === 'custom')) {
      const m = /\{(\d+),(\d*)\}\)?\??\$$/.exec(f.regex);
      if (m) {
        f.minLen = Number(m[1]);
        f.maxLen = m[2] === '' ? undefined : Number(m[2]);
      }
    }
    if (f.fieldType === 'toggle') { f.onLabel = f.onLabel ?? ''; f.offLabel = f.offLabel ?? ''; }
    this.fieldStep.set(1);
    this.advancedOpen.set(!!f.rules.enabled);
    this.testInput = '';
    this.fieldEdit.set({ target: t, index, f });
    this.childEnabled.set(!!f.childFieldName);
    this.dictionaryOpen.set(false);
  }

  // ---------- step 1 -> 2 ----------
  /** Next is enabled when every mandatory step 1 value is filled in */
  canGoNext(): boolean {
    const e = this.fieldEdit(); if (!e) return false;
    const f = e.f;
    if (!f.fieldLabel?.trim() || !f.fieldName?.trim() || !f.fieldType) return false;
    if (!this.isValidFieldName(f.fieldName)) return false;
    if (this.hasDuplicateField('fieldLabel') || this.hasDuplicateField('fieldName')) return false;
    if (f.fieldType === 'lookup') {
      if (!f.lookupType?.trim()) return false;
      if (this.childEnabled() && !f.childFieldName) return false;
    }
    if (f.fieldType === 'toggle' && (!f.onLabel?.trim() || !f.offLabel?.trim())) return false;
    return true;
  }

  nextFieldStep(): void {
    const e = this.fieldEdit(); if (!e) return;
    const f = e.f;
    if (!f.fieldLabel.trim() || !f.fieldName.trim()) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.FIELD_REQUIRED')); return; }
    if (!this.isValidFieldName(f.fieldName)) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.FIELD_NAME_FORMAT')); return; }
    if (this.hasDuplicateField('fieldLabel') || this.hasDuplicateField('fieldName')) return;
    if (f.fieldType === 'lookup' && !f.lookupType?.trim()) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.SELECT_REFERENCE')); return; }
    if (f.fieldType === 'lookup' && this.childEnabled() && !f.childFieldName) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.SELECT_CHILD')); return; }
    if (f.fieldType === 'toggle' && (!f.onLabel?.trim() || !f.offLabel?.trim())) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.TOGGLE_LABELS')); return; }
    this.fieldStep.set(2);
  }

  // ---------- validation / regex builder ----------
  private num(v: unknown): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.floor(n) : null;
  }

  private escapeClass(ch: string): string {
    return ch.replace(/[\\\]\[^-]/g, '\\$&');
  }

  toggleSpecial(f: MetaField, ch: string): void {
    const r = f.rules!;
    r.specials = r.specials.includes(ch) ? r.specials.filter(c => c !== ch) : [...r.specials, ch];
  }

  buildRegex(f: MetaField): string {
    const r = f.rules;
    if (!r) return '';
    if (r.enabled && r.mode === 'custom') return r.custom.trim();   // a typed regex wins, length boxes are ignored
    const min = this.num(f.minLen), max = this.num(f.maxLen);
    // a required field must not accept an empty value, so its minimum is at least 1
    const lo = f.required ? Math.max(min ?? 0, 1) : (min ?? 0);
    const q = min === null && max === null ? '+' : `{${lo},${max ?? ''}}`;
    if (!r.enabled) {
      // regex builder off: only length / required (any characters). Not required + empty boxes = no regex
      if (min === null && max === null) return f.required ? '^.+$' : '';
      return f.required ? `^.${q}$` : `^(?:.${q})?$`;
    }
    const letters = r.letterCase === 'upper' ? 'A-Z' : r.letterCase === 'lower' ? 'a-z' : 'A-Za-z';
    const base = r.charKind === 'numbers' ? '0-9' : r.charKind === 'letters' ? letters : letters + '0-9';
    const extra = Array.from(new Set([...r.specials, ...Array.from((r.other ?? '').replace(/\s/g, ''))]));
    const cls = base + extra.map(c => this.escapeClass(c)).join('');
    const core = `[${cls}]${q}`;
    return f.required ? `^${core}$` : `^(?:${core})?$`;
  }

  // NOTE: regexError / step2Error / testResult are called from the template, so their
  // translated messages update automatically when the language changes.
  regexError(f: MetaField): string {
    const rx = this.buildRegex(f);
    if (!rx) return f.rules?.enabled && f.rules.mode === 'custom' ? this.t('METADATA_MANAGEMENT.VALIDATION.ENTER_REGEX') : '';
    try { new RegExp(rx); return ''; } catch { return this.t('METADATA_MANAGEMENT.VALIDATION.INVALID_REGEX'); }
  }

  step2Error(f: MetaField): string {
    if (f.fieldType !== 'string') return '';
    if (!this.lengthsLocked(f)) {
      const min = this.num(f.minLen), max = this.num(f.maxLen);
      if (min === null) return this.t('METADATA_MANAGEMENT.VALIDATION.MIN_REQUIRED');
      if (max === null) return this.t('METADATA_MANAGEMENT.VALIDATION.MAX_REQUIRED');
      if (min < 0) return this.t('METADATA_MANAGEMENT.VALIDATION.MIN_NEGATIVE');
      if (max < 1) return this.t('METADATA_MANAGEMENT.VALIDATION.MAX_AT_LEAST_ONE');
      if (min > max) return this.t('METADATA_MANAGEMENT.VALIDATION.MIN_GT_MAX');
    }
    const regexErr = this.regexError(f);
    if (regexErr) return regexErr;
    const rx = this.buildRegex(f);
    if (rx) {
      const empty = this.acceptsEmpty(rx);
      if (f.required && empty) return this.t('METADATA_MANAGEMENT.VALIDATION.REGEX_EMPTY_REQUIRED');
      if (!f.required && !empty) return this.t('METADATA_MANAGEMENT.VALIDATION.REGEX_NEEDS_VALUE');
    }
    return '';
  }

  /** true when the regex matches an empty value = the field is NOT required */
  private acceptsEmpty(rx: string): boolean {
    try { return new RegExp(rx).test(''); } catch { return true; }
  }

  /** custom regex mode: the typed regex decides, so the Min/Max length boxes are greyed out */
  lengthsLocked(f: MetaField): boolean {
    return !!f.rules?.enabled && f.rules.mode === 'custom';
  }

  testResult(f: MetaField): { ok: boolean; msg: string } | null {
    const v = this.testInput;
    if (!v) return null;
    const rx = this.buildRegex(f);
    if (rx) {
      try { if (!new RegExp(rx).test(v)) return { ok: false, msg: this.t('METADATA_MANAGEMENT.VALIDATION.NO_MATCH') }; }
      catch { return { ok: false, msg: this.t('METADATA_MANAGEMENT.VALIDATION.INVALID_REGEX') }; }
    }
    return { ok: true, msg: this.t('METADATA_MANAGEMENT.VALIDATION.MATCHES') };
  }

  copyRegex(f: MetaField): void {
    const rx = this.buildRegex(f); if (!rx) return;
    navigator.clipboard?.writeText(rx).then(() => this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.REGEX_COPIED')), () => {});
  }

  // ----- "Metadata Dictionary" of the Add Field popup: reuse a field that already exists in another document type -----
  dictionaryOpen = signal(false);
  dictionaryQuery = signal('');

  // Every field across all document types, de-duplicated by field name (same approach as the Records page
  // "By Fields" list), minus the fields the current document type already has.
  dictionaryFields = computed<DictionaryField[]>(() => {
    const edit = this.fieldEdit();
    const taken = edit ? this.fieldsOf(edit.target) : [];
    const takenNames = new Set(taken.map(f => f.fieldName.trim().toLowerCase()));
    const map = new Map<string, DictionaryField>();

    this.docTypes().forEach(dt => {
      (dt.fields ?? []).forEach(f => {
        if (!f?.fieldName) return;
        const key = f.fieldName.trim().toLowerCase();
        const existing = map.get(key);
        if (existing) {
          if (!existing.docTypeNames.includes(dt.name)) existing.docTypeNames.push(dt.name);
        } else {
          map.set(key, {
            fieldName: f.fieldName, fieldLabel: f.fieldLabel || f.fieldName, fieldType: f.fieldType,
            lookupType: f.lookupType, referenceId: f.referenceId, regex: f.regex, rules: f.rules,
            onLabel: f.onLabel, offLabel: f.offLabel, docTypeNames: [dt.name]
          });
        }
      });
    });

    return Array.from(map.values())
      .filter(f => !takenNames.has(f.fieldName.trim().toLowerCase()))
      .sort((a, b) => a.fieldLabel.localeCompare(b.fieldLabel));
  });

  dictionaryRows = computed<DictionaryField[]>(() => {
    const q = this.dictionaryQuery().trim().toLowerCase();
    const all = this.dictionaryFields();
    if (!q) return all;
    return all.filter(f =>
      f.fieldLabel.toLowerCase().includes(q) ||
      f.fieldName.toLowerCase().includes(q) ||
      f.fieldType.toLowerCase().includes(q) ||
      (f.lookupType ?? '').toLowerCase().includes(q) ||
      f.docTypeNames.some(n => n.toLowerCase().includes(q)));
  });

  openDictionary(): void { this.dictionaryQuery.set(''); this.dictionaryOpen.set(true); }

  // Picking a field adds it straight to the table (no Save click needed). Like every other field change,
  // it stays local until the document type itself is saved.
  pickDictionaryField(f: DictionaryField): void {
    const e = this.fieldEdit(); if (!e) return;
    const clean: MetaField = {
      fieldName: f.fieldName, fieldLabel: f.fieldLabel, fieldType: f.fieldType,
      displayOrder: this.nextDisplayOrder(e.target),
      ...(f.fieldType === 'lookup' && f.lookupType
        ? { lookupType: f.lookupType, ...(f.referenceId != null ? { referenceId: f.referenceId } : {}) }
        : {}),
      ...(f.fieldType === 'toggle' ? { onLabel: f.onLabel, offLabel: f.offLabel } : {}),
      // keep the validation of the reused field (regex + the builder state so it can be re-opened)
      // keep the validation of the reused field (regex + the builder state so it can be re-opened)
      ...(f.regex ? { regex: f.regex, ...(f.rules ? { rules: { ...f.rules, specials: [...(f.rules.specials ?? [])] } } : {}) } : {})
    };
    this.applyFields(e.target, [...this.fieldsOf(e.target), clean], () => {
      this.dictionaryOpen.set(false);
      this.fieldEdit.set(null);
    });
  }

  hasDuplicateField(field: 'fieldLabel' | 'fieldName'): boolean {
    const edit = this.fieldEdit();
    if (!edit) return false;
    const value = edit.f[field].trim().toLowerCase();
    if (!value) return false;
    return this.fieldsOf(edit.target).some((existing, index) =>
      index !== edit.index && existing[field].trim().toLowerCase() === value
    );
  }

  /** Save (step 2) is enabled when step 1 is complete and the validation rules have no error */
  canSaveField(): boolean {
    const e = this.fieldEdit(); if (!e) return false;
    return this.canGoNext() && !this.step2Error(e.f);
  }

  onFieldTypeChange(f: MetaField): void {
    if (f.fieldType !== 'lookup') { delete f.lookupType; delete f.referenceId; delete f.sourceType; delete f.childFieldName; this.childEnabled.set(false); }
    else f.lookupType = f.lookupType ?? '';
    if (f.fieldType === 'toggle') { f.onLabel = f.onLabel ?? ''; f.offLabel = f.offLabel ?? ''; }
    else { delete f.onLabel; delete f.offLabel; }
  }

  saveField(): void {
    const e = this.fieldEdit(); if (!e) return;
    const f = e.f;
    if (!f.fieldLabel.trim() || !f.fieldName.trim()) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.FIELD_REQUIRED')); return; }
    if (!this.isValidFieldName(f.fieldName)) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.FIELD_NAME_FORMAT')); return; }
    if (this.hasDuplicateField('fieldLabel') || this.hasDuplicateField('fieldName')) return;
    if (f.fieldType === 'lookup' && !f.lookupType?.trim()) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.SELECT_REFERENCE')); return; }
    if (f.fieldType === 'lookup' && this.childEnabled() && !f.childFieldName) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.SELECT_CHILD')); return; }
    const err = this.step2Error(f);
    if (err) { this.toast.warning(err); return; }

    // find the chosen reference list so its id is saved with the field
    const lookupName = f.lookupType?.trim() ?? '';
    const ref = f.fieldType === 'lookup'
      ? this.refList().find(r => r.name.trim().toLowerCase() === lookupName.toLowerCase())
      : undefined;

    const isStr = f.fieldType === 'string';
    // string: built from the popup; date / lookup: "^.+$" (not empty) when required, no regex when optional
    const regex = isStr ? this.buildRegex(f) : (f.required ? '^.+$' : '');
    // add: the order shown in the box (next free number by default); edit: keep the stored order (Up/Down changes it)
    const displayOrder = e.index >= 0
      ? (this.fieldsOf(e.target)[e.index].displayOrder ?? e.index + 1)
      : this.nextDisplayOrder(e.target);

    const clean: MetaField = {
      fieldName: f.fieldName.trim(), fieldLabel: f.fieldLabel.trim(), fieldType: f.fieldType,
      displayOrder,
      ...(f.fieldType === 'lookup'
        ? { lookupType: lookupName, ...(ref?.id != null ? { referenceId: ref.id } : {}), ...(this.childEnabled() && f.childFieldName ? { childFieldName: f.childFieldName } : {}) }
        : {}),
      ...(f.fieldType === 'toggle' ? { onLabel: f.onLabel!.trim(), offLabel: f.offLabel!.trim() } : {}),
      ...(regex ? { regex, ...(isStr ? { rules: { ...f.rules!, specials: [...f.rules!.specials] } } : {}) } : {})
    };

    const list = [...this.fieldsOf(e.target)];
    if (e.index >= 0) {
      // drop the old optional keys first so a cleared regex / child / reference does not stay in the payload
      const { referenceId, sourceType, lookupType, childFieldName, onLabel, offLabel, regex: _oldRegex, rules: _oldRules, ...rest } = list[e.index];
      list[e.index] = { ...rest, ...clean };
    } else {
      list.push(clean);
    }
    this.applyFields(e.target, list, () => this.fieldEdit.set(null));
  }

  moveField(t: FieldTarget, i: number, dir: -1 | 1): void {
    const list = [...this.fieldsOf(t)]; const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.applyFields(t, this.renumber(list));
  }

  removeField(t: FieldTarget, i: number): void {
    const list = this.fieldsOf(t);
    if (t === 'doc' && list.length <= 1) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.ONE_FIELD_MIN')); return; }
    this.askConfirm({
      title: this.t('METADATA_MANAGEMENT.CONFIRM.REMOVE_FIELD_TITLE'),
      message: this.t('METADATA_MANAGEMENT.CONFIRM.REMOVE_FIELD_MESSAGE', { label: list[i].fieldLabel }),
      confirmLabel: this.t('METADATA_MANAGEMENT.CONFIRM.REMOVE'),
      onConfirm: () => this.applyFields(t, this.renumber(list.filter((_, idx) => idx !== i).map(x => x.childFieldName === list[i].fieldName ? { ...x, childFieldName: undefined } : x)))
    });
  }

  // =====================================================================
  // Reference data (screens 4, 5, 6)
  // =====================================================================
  loadRefList(): void {
    this.api.getReferenceData().subscribe({
      next: list => {
        this.refList.set(list ?? []);
        const withId = (list ?? []).filter(r => r.id);
        if (!withId.length) return;
        forkJoin(withId.map(r => this.api.getValues(r.id!))).subscribe({
          next: all => {
            const m: Record<number, number | undefined> = {};
            withId.forEach((r, i) => m[r.id!] = all[i]?.length ?? 0);
            this.refCounts.set(m);
          }
        });
      },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.REF_LOAD_FAILED')
    });
  }

  showRefList(): void { this.selectedRef.set(null); this.view.set('refList'); this.loadRefList(); }

  newRef(): void {
    this.refEditing.set({ name: '', description: '', sourceType: 'EXCEL', keyColumn: '', displayColumn: '' });
  }

    /** Create is enabled only when every required value is filled in */
  canCreateRef(): boolean {
    const r = this.refEditing(); if (!r) return false;
    if (!r.sourceType) return false;
    if (!r.name?.trim() || !r.description?.trim()) return false;
    if (r.sourceType === 'EXCEL' && (!r.keyColumn?.trim() || !r.displayColumn?.trim())) return false;
    return true;
  }

  createRef(): void {
    const r = this.refEditing(); if (!r) return;
    const name = r.name.trim();
    const isDb = r.sourceType === 'DATABASE';
    // DATABASE: user doesn't type column names, so fixed defaults are sent (backend requires non-empty)
    const key = isDb ? 'key' : r.keyColumn.trim();
    const display = isDb ? 'value' : r.displayColumn.trim();

    if (!name) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.REF_NAME_REQUIRED')); return; }
    if (!r.description?.trim()) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.DESCRIPTION_REQUIRED')); return; }
    if (!key) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.KEY_COLUMN_REQUIRED')); return; }
    if (!display) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.DISPLAY_COLUMN_REQUIRED')); return; }
    if (this.refList().some(x => x.name.toLowerCase() === name.toLowerCase())) {
      this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.REF_EXISTS', { name })); return;
    }

    this.api.createReferenceData({
      name, description: r.description?.trim() ?? '', sourceType: r.sourceType,
      keyColumn: key, displayColumn: display
    }).subscribe({
      next: saved => {
        this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.REF_CREATED'));
        this.refEditing.set(null);
        this.loadRefList();
        this.openRef(saved);
      },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.REF_CREATE_FAILED')
    });
  }

  openRef(r: ReferenceData): void {
    this.selectedRef.set(r);
    this.cfgKey = r.keyColumn; this.cfgDisplay = r.displayColumn;
    this.columns.set([]); this.values.set([]);
    // DATABASE -> Database Lookup Editor, EXCEL -> Excel config screen
    this.view.set(r.sourceType === 'DATABASE' ? 'dbLookup' : 'refConfig');
    this.reloadRefDetail();
  }

  selectDbRef(id: number): void {
    const r = this.refList().find(x => x.id === id);
    if (r) this.openRef(r);
  }

  private reloadRefDetail(): void {
    const r = this.selectedRef(); if (!r?.id) return;
    forkJoin({ cols: this.api.getColumns(r.id), vals: this.api.getValues(r.id) }).subscribe({
      next: ({ cols, vals }) => {
        this.columns.set((cols ?? []).sort((a, b) => a.displayOrder - b.displayOrder));
        this.values.set(vals ?? []);
      },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.REF_DETAIL_FAILED')
    });
  }

  // called from the template, so it updates automatically when the language changes
  fileInfo(): string {
    return this.t('METADATA_MANAGEMENT.REFERENCE.FILE_INFO', { columns: this.columns().length, rows: this.values().length });
  }

  onFileSelected(ev: Event): void {
    const r = this.selectedRef();
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!r?.id || !file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.FILE_TYPE')); return; }
    this.uploading.set(true);
    this.api.uploadExcel(r.id, file).subscribe({
      next: res => {
        this.documentService.clearFieldsCache();
        this.uploading.set(false);
        this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.IMPORTED', { imported: res.imported, inserted: res.inserted, updated: res.updated }));
        this.reloadRefDetail();
      },
      error: e => { this.uploading.set(false); this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.IMPORT_FAILED'); }
    });
  }

  saveConfig(): void {
    const r = this.selectedRef(); if (!r?.id) return;
    if (!this.cfgKey.trim() || !this.cfgDisplay.trim()) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.COLUMNS_REQUIRED')); return; }
    const body: ReferenceData = { ...r, keyColumn: this.cfgKey.trim(), displayColumn: this.cfgDisplay.trim() };
    this.api.updateReferenceData(r.id, body).subscribe({
      next: saved => {
        this.documentService.clearFieldsCache();
        this.selectedRef.set({ ...r, ...saved });
        const done = () => { this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.CONFIG_SAVED')); this.loadRefList(); };
        if (!this.columns().length) { done(); return; }
        this.api.saveColumns(r.id!, this.columns()).subscribe({
          next: () => { done(); this.reloadRefDetail(); },
          error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.COLUMNS_SAVE_FAILED')
        });
      },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.CONFIG_SAVE_FAILED')
    });
  }

  deleteRef(): void {
    const r = this.selectedRef(); if (!r?.id) return;
    this.askConfirm({
      title: this.t('METADATA_MANAGEMENT.CONFIRM.DELETE_REF_TITLE'),
      message: this.t('METADATA_MANAGEMENT.CONFIRM.DELETE_REF_MESSAGE', { name: r.name }),
      onConfirm: () => this.api.deleteReferenceData(r.id!).subscribe({
        next: res => {this.documentService.clearFieldsCache(); this.toast.success(res?.message || this.t('METADATA_MANAGEMENT.MESSAGES.DELETED')); this.showRefList(); },
        error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.DELETE_FAILED')
      })
    });
  }

  cell(v: ReferenceValue, col: string): string {
    const val = this.api.parseRowData(v)[col];
    return val === undefined || val === null ? '' : String(val);
  }

  // ----- manual values (DATABASE lookups) -----
  valueEditing = signal<ReferenceValue | null>(null);

  newValue(): void { this.valueEditing.set({ lookupKey: '', displayValue: '', rowData: '{}' }); }
  editValue(v: ReferenceValue): void { this.valueEditing.set({ ...v }); }

  hasDuplicateKey(v: ReferenceValue): boolean {
    const key = v.lookupKey.trim().toLowerCase();
    if (!key) return false;
    return this.values().some(x => x.id !== v.id && x.lookupKey.trim().toLowerCase() === key);
  }

  saveValue(): void {
    const r = this.selectedRef(); const v = this.valueEditing();
    if (!r?.id || !v) return;
    const key = v.lookupKey.trim();
    const display = v.displayValue.trim();
    if (!key || !display) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.VALUE_REQUIRED')); return; }
    if (this.hasDuplicateKey(v)) { this.toast.warning(this.t('METADATA_MANAGEMENT.MESSAGES.KEY_EXISTS', { key })); return; }

    // rowData is a JSON STRING built from the reference's key/display columns
    const row = { ...this.api.parseRowData(v), [r.keyColumn]: key, [r.displayColumn]: display };
    const body: ReferenceValue = { lookupKey: key, displayValue: display, rowData: JSON.stringify(row) };

    const req = v.id ? this.api.updateValue(r.id, v.id, body) : this.api.createValue(r.id, body);
    req.subscribe({
      next: () => {
        this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.VALUE_SAVED'));
        this.valueEditing.set(null);
        this.reloadRefDetail();
        this.loadRefList();
      },
      error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.VALUE_SAVE_FAILED')
    });
  }

  deleteValue(v: ReferenceValue): void {
    const r = this.selectedRef();
    if (!r?.id || !v.id) return;
    this.askConfirm({
      title: this.t('METADATA_MANAGEMENT.CONFIRM.DELETE_VALUE_TITLE'),
      message: this.t('METADATA_MANAGEMENT.CONFIRM.DELETE_VALUE_MESSAGE', { display: v.displayValue, key: v.lookupKey }),
      onConfirm: () => this.api.deleteValue(r.id!, v.id!).subscribe({
        next: () => { this.toast.success(this.t('METADATA_MANAGEMENT.MESSAGES.VALUE_DELETED')); this.reloadRefDetail(); this.loadRefList(); },
        error: e => this.fail(e, 'METADATA_MANAGEMENT.MESSAGES.VALUE_DELETE_FAILED')
      })
    });
  }

  // ----- lookup selection (screen 6) -----
  openLookup(): void { this.lookupSearch.set(''); this.picked.set(null); this.view.set('lookup'); }
  pick(v: ReferenceValue): void { this.picked.set(v); }
  backToConfig(): void { this.view.set('refConfig'); }
}