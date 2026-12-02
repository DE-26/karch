import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { CoreApiService } from '../CoreApiService/core-api-service';
import { DocumentService } from '../DocumentService/document-service';
import { DynamicFieldsService } from '../DynamicFieldsService/dynamic-fields.service';
import { DynamicField } from '../../models/document.model';

export interface AutoFilingRequest {
  /** id returned by upload_pending */
  pendingId: string;
  /** the original file (still readable from disk) */
  file: File;
  /** document type chosen on the watcher — classification is NOT needed */
  documentType: { id: number; name: string };
}

export type AutoFilingResult =
  | { status: 'filed'; documentId: number | null }
  /** The pending document stays in the Filing queue so a user can fix it. */
  | { status: 'needs-review'; reason: string };

/**
 * Headless version of the Filing page's "AI index -> validate -> File record" flow,
 * used by filesystem watchers so the user never has to open the Filing page.
 * It never throws: every failure becomes `needs-review`, and the pending document
 * (already uploaded) simply stays in the Filing queue.
 */
@Injectable({ providedIn: 'root' })
export class AutoFilingService {
  private readonly coreApi = inject(CoreApiService);
  private readonly documentService = inject(DocumentService);
  private readonly dynamicFieldsSvc = inject(DynamicFieldsService);

  private groqIndexing: boolean | null = null;

  async fileUploaded(req: AutoFilingRequest): Promise<AutoFilingResult> {
    try {
      const fields = await firstValueFrom(this.documentService.loadFieldsForType(req.documentType.id));
      if (!fields?.length) {
        return this.review('No metadata fields found for this document type.');
      }

      // 1) AI extraction
      const extracted = await this.extractValues(req, fields);

      // 2) normalise + validate
      const values = this.buildValues(fields, extracted);
      const problems = this.findRequiredProblems(fields, values);
      const metadata = this.buildMetadata(fields, values);

      if (problems.length) {
        // keep whatever AI found, so the Filing page opens pre-filled
        await this.saveDraftToPending(req, metadata);
        return this.review(`Required field problems: ${problems.join(', ')}`);
      }

      // 3) file the record
      try {
        const res = await firstValueFrom(this.coreApi.injestPendingDocument({
          pending_id: req.pendingId,
          classifyType: String(req.documentType.id),
          aiIndex: true,
          metadata,
        }));
        const documentId = Number(res?.id);
        return { status: 'filed', documentId: Number.isFinite(documentId) ? documentId : null };
      } catch (err: any) {
        // empty 2xx body can surface as a JSON parse error although the record was filed
        if (err?.status > 0 && err.status < 400) {
          return { status: 'filed', documentId: null };
        }
        throw err;
      }
    } catch (err: any) {
      console.error('[Auto Filing] failed', req.file.name, err);
      return this.review(err?.message || 'Auto-filing failed.');
    }
  }

  /*==================================================
  EXTRACTION
  ==================================================*/

  private review(reason: string): AutoFilingResult {
    return { status: 'needs-review', reason };
  }

  /**
   * Loads the feature flags from the backend (GET <CONFIG>/getFeature), the same call the
   * Filing page makes in its ngOnInit. Call it when the Add Content page opens.
   */
  async refreshFeatures(): Promise<void> {
    try {
      const res = await firstValueFrom(this.coreApi.getFeature());
      this.groqIndexing = typeof res?.GROQ_INDEXING === 'boolean'
        ? res.GROQ_INDEXING
        : String(res?.GROQ_INDEXING).toLowerCase() === 'true';
      console.info('[Auto Filing] GROQ_INDEXING =', this.groqIndexing);
    } catch (err) {
      // keep whatever we had before; isGroqIndexing() will try again on the next file
      console.warn('[Auto Filing] Failed to load feature configuration', err);
    }
  }

  private async isGroqIndexing(): Promise<boolean> {
    if (this.groqIndexing === null) {
      await this.refreshFeatures(); // not loaded yet (or the page-open call failed)
    }
    return this.groqIndexing ?? false;
  }

  private async extractValues(req: AutoFilingRequest, fields: DynamicField[]): Promise<Record<string, any>> {
    return (await this.isGroqIndexing())
      ? this.extractWithGroq(req, fields)
      : this.extractWithClassifier(req, fields);
  }

  /** Same classify-file + extract-file calls as the Filing page, but the type is already known. */
  private async extractWithClassifier(req: AutoFilingRequest, fields: DynamicField[]): Promise<Record<string, any>> {
    const classify = await firstValueFrom(
      this.coreApi.classifyFile(req.file, [{ id: 1, name: String(req.documentType.id) }]),
    );

    const cacheUuid = classify?.cache_uuid;
    if (!cacheUuid) {
      throw new Error('Classification did not return a cache UUID.');
    }

    const extract = await firstValueFrom(this.coreApi.extractFile(
      String(cacheUuid),
      classify?.documentTypeId ?? 1,
      classify?.documentTypeName ?? String(req.documentType.id),
      fields,
    ));

    const extracted = extract?.fields;
    return extracted && typeof extracted === 'object' && !Array.isArray(extracted) ? extracted : {};
  }

  /** Groq path: OCR / text -> LLM, with the schema of ONLY the watcher's document type. */
  private async extractWithGroq(req: AutoFilingRequest, fields: DynamicField[]): Promise<Record<string, any>> {
    const text = await this.getDocumentText(req.file);
    if (!text.trim()) {
      throw new Error('No readable text was extracted from this document.');
    }

    const schema = JSON.stringify([{
      id: req.documentType.id,
      name: req.documentType.name,
      fields: fields.map(f => ({
        fieldName: f.fieldName,
        label: f.label,
        fieldType: f.fieldType,
        required: f.required,
        options: f.options ?? [],
      })),
    }]);

    const response = await firstValueFrom(this.coreApi.parseMetadataWithAI(text, schema));
    const aiText = response?.choices?.[0]?.message?.content;
    if (typeof aiText !== 'string' || !aiText.trim()) {
      throw new Error('Groq returned an empty response.');
    }

    let parsed: any;
    try {
      parsed = JSON.parse(aiText);
    } catch {
      throw new Error('Groq returned invalid JSON metadata.');
    }

    if (!parsed?.fields || typeof parsed.fields !== 'object' || Array.isArray(parsed.fields)) {
      throw new Error('Groq returned an invalid metadata structure.');
    }
    return parsed.fields;
  }

  private getExtension(name: string): string {
    const lower = name.toLowerCase();
    const dot = lower.lastIndexOf('.');
    return dot >= 0 ? lower.substring(dot + 1) : '';
  }

  private async getDocumentText(file: File): Promise<string> {
    const ext = this.getExtension(file.name);

    if (ext === 'pdf') {
      return this.extractOcrText(await firstValueFrom(this.coreApi.parsePdfWithOcr(file)));
    }

    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff'].includes(ext)) {
      const type = ['jpg', 'jpeg'].includes(ext) ? 'JPG' : ext.toUpperCase();
      return this.extractOcrText(await firstValueFrom(this.coreApi.parsePdfWithOcr(file, type)));
    }

    const arrayBuffer = await file.arrayBuffer();

    if (ext === 'doc' || ext === 'docx') {
      const mammoth = await import('mammoth');
      return (await mammoth.extractRawText({ arrayBuffer })).value.trim();
    }

    if (ext === 'xls' || ext === 'xlsx') {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      return workbook.SheetNames
        .map(name => XLSX.utils.sheet_to_csv(workbook.Sheets[name]))
        .join('\n')
        .trim();
    }

    return ''; // video / pptx / eml: no reliable client-side text extraction
  }

  private extractOcrText(ocrResult: any): string {
    if (!ocrResult || ocrResult.IsErroredOnProcessing) {
      return '';
    }
    return (ocrResult.ParsedResults ?? []).map((r: any) => r.ParsedText ?? '').join('\n').trim();
  }

  /*==================================================
  VALUES + VALIDATION (mirrors filing.ts validateField / isValid)
  ==================================================*/

  private buildValues(fields: DynamicField[], extracted: Record<string, any>): Record<string, any> {
    const values: Record<string, any> = {};

    fields.forEach(field => {
      const raw = extracted?.[field.fieldName];
      if (raw === undefined || raw === null || raw === '') {
        return;
      }

      const value = this.normalizeValue(field, raw);
      if (value === undefined || value === null || value === '') {
        return;
      }

      // a wrong AI guess in an OPTIONAL field is dropped instead of being filed
      if (!field.required && this.validateField(field, value)) {
        return;
      }
      values[field.fieldName] = value;
    });

    // checkbox fields default to their "off" label, exactly like the Filing page
    return { ...this.dynamicFieldsSvc.seedValues(fields, values), ...values };
  }

  private buildMetadata(fields: DynamicField[], values: Record<string, any>): Record<string, any> {
    const metadata: Record<string, any> = {};
    fields.forEach(field => {
      const value = values[field.fieldName];
      if (value !== undefined && value !== null && value !== '') {
        metadata[field.fieldName] = value;
      }
    });
    return metadata;
  }

  private findRequiredProblems(fields: DynamicField[], values: Record<string, any>): string[] {
    return fields
      .filter(field => field.required && this.validateField(field, values[field.fieldName]))
      .map(field => field.label || field.fieldName);
  }

  private validateField(field: DynamicField, value: any): string | null {
    const isEmpty = field.fieldType === 'checkbox'
      ? (value === undefined || value === null)
      : (value === undefined || value === null || value === '');

    if (field.required && isEmpty) {
      return `${field.label} is required.`;
    }
    if (isEmpty) {
      return null;
    }

    if (field.fieldType === 'text') {
      if (field.maxLen && String(value).length > field.maxLen) {
        return `Maximum ${field.maxLen} characters allowed.`;
      }
    }

    if (field.fieldType === 'number') {
      const numVal = Number(value);
      if (Number.isNaN(numVal)) {
        return `${field.label} must be a number.`;
      }
      if (field.maxLen === 4) {
        if (numVal < 1000 || numVal > 9999) {
          return `${field.label} must be a 4-digit number.`;
        }
      } else if (field.maxLen) {
        const max = Math.pow(10, field.maxLen) - 1;
        if (numVal < 0 || numVal > max) {
          return `${field.label} must be between 0 and ${max}.`;
        }
      }
    }

    if (field.fieldType === 'select') {
      if (!(field.options ?? []).includes(value)) {
        return 'Please select a value from the list.';
      }
    }

    return null;
  }

  private normalizeValue(field: DynamicField, value: any): any {
    // select: accept a different letter case from the AI
    if (field.fieldType === 'select' && typeof value === 'string') {
      const match = (field.options ?? []).find(option => option.trim().toLowerCase() === value.trim().toLowerCase());
      return match ?? value;
    }

    const isDateField = field.fieldType === 'date' || /date|sep/i.test(field.fieldName);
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
        september: '09', october: '10', november: '11', december: '12',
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
      String(parsedDate.getDate()).padStart(2, '0'),
    ].join('-');
  }

  /** Saves partial AI results on the pending document so the Filing page is pre-filled. */
  private async saveDraftToPending(req: AutoFilingRequest, metadata: Record<string, any>): Promise<void> {
    try {
      await firstValueFrom(this.coreApi.updatePendingDocument({
        pending_id: req.pendingId,
        classifyType: String(req.documentType.id),
        aiIndex: true,
        metadata,
      }));
    } catch (err: any) {
      // empty 2xx body shows up as a parse error even though it saved
      if (!(err?.status > 0 && err.status < 400)) {
        console.error('[Auto Filing] update_pending failed', err);
      }
    }
  }
}