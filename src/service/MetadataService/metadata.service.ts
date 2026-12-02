import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment.development';

export type MetaFieldType = 'string' | 'date' | 'lookup'| 'toggle';
export type SourceType = 'DATABASE' | 'EXCEL';

export type CharKind = 'numbers' | 'letters' | 'alphanumeric';
export type LetterCase = 'upper' | 'lower' | 'mixed';

/** UI state of the advanced regex builder (kept so the field can be re-opened in the same builder) */
export interface FieldRules {
  enabled: boolean;
  mode: 'visual' | 'custom';
  charKind: CharKind;
  letterCase: LetterCase;
  specials: string[];
  other: string;
  custom: string;
}

export interface MetaField {
  fieldName: string;
  fieldLabel: string;
  fieldType: MetaFieldType;
  lookupType?: string;
  referenceId?: number;
  sourceType?: SourceType;
  displayOrder?: number;
  childFieldName?: string;
  required?: boolean;   // UI only (not stored): read back from the regex
  minLen?: number;      // UI only (not stored): built into the regex on Save
  maxLen?: number;      // UI only (not stored): built into the regex on Save
  regex?: string;
  rules?: FieldRules;
  onLabel?: string;     
  offLabel?: string;
}

export interface MetaDocumentType {
  formName: string;
  name: string;
  status?: 'A' | 'I';
  fields: MetaField[];
  created?: string;
  updated?: string;
}

export interface ReferenceData {
  id?: number;
  name: string;
  description?: string;
  sourceType: SourceType;
  keyColumn: string;
  displayColumn: string;
}

export interface ReferenceColumn {
  id?: number;
  referenceDataId?: number;
  columnName: string;
  columnLabel: string;
  columnType: string;
  searchable: boolean;
  displayOrder: number;
}

export interface ReferenceValue {
  id?: number;
  referenceDataId?: number;
  lookupKey: string;
  displayValue: string;
  /** JSON STRING, not an object — use parseRowData() */
  rowData: string;
}

export interface UploadResult {
  referenceDataId: number;
  inserted: number;
  updated: number;
  imported: number;
  columns: string[];
}

@Injectable({ providedIn: 'root' })
export class MetadataService {
  private readonly http = inject(HttpClient);
  private readonly BASE = `${environment.baseUrl}/im-services/secure/mdmanagement/external`;

  // ---------- Document types ----------
  getDocumentTypes(): Observable<MetaDocumentType[]> {
    return this.http.get<MetaDocumentType[]>(`${this.BASE}/document-types`);
  }
  getDocumentType(formName: string): Observable<MetaDocumentType> {
    return this.http.get<MetaDocumentType>(`${this.BASE}/document-types/${encodeURIComponent(formName)}`);
  }
  createDocumentType(body: MetaDocumentType): Observable<MetaDocumentType> {
    return this.http.post<MetaDocumentType>(`${this.BASE}/document-types`, body);
  }
  /** replaces name + the ENTIRE fields array */
  updateDocumentType(formName: string, body: MetaDocumentType): Observable<MetaDocumentType> {
    return this.http.put<MetaDocumentType>(`${this.BASE}/document-types/${encodeURIComponent(formName)}`, body);
  }
  /** soft delete (A -> I) */
  deactivateDocumentType(formName: string): Observable<{ formName: string; status: string; message: string }> {
    return this.http.delete<{ formName: string; status: string; message: string }>(
      `${this.BASE}/document-types/${encodeURIComponent(formName)}`);
  }

  // ---------- Reference data ----------
  getReferenceData(): Observable<ReferenceData[]> {
    return this.http.get<ReferenceData[]>(`${this.BASE}/reference-data`);
  }
  getReferenceDataById(id: number): Observable<ReferenceData> {
    return this.http.get<ReferenceData>(`${this.BASE}/reference-data/${id}`);
  }
  createReferenceData(body: ReferenceData): Observable<ReferenceData> {
    return this.http.post<ReferenceData>(`${this.BASE}/reference-data`, body);
  }
  updateReferenceData(id: number, body: ReferenceData): Observable<ReferenceData> {
    return this.http.put<ReferenceData>(`${this.BASE}/reference-data/${id}`, body);
  }
  /** physical delete — cascades to columns + values */
  deleteReferenceData(id: number): Observable<{ message: string; id: number }> {
    return this.http.delete<{ message: string; id: number }>(`${this.BASE}/reference-data/${id}`);
  }

  // ---------- Columns ----------
  getColumns(id: number): Observable<ReferenceColumn[]> {
    return this.http.get<ReferenceColumn[]>(`${this.BASE}/reference-data/${id}/columns`);
  }
  /** replaces ALL column definitions; displayOrder is taken from array index by the server */
  saveColumns(id: number, columns: ReferenceColumn[]): Observable<ReferenceColumn[]> {
    const body = columns.map((c, i) => ({
      columnName: c.columnName,
      columnLabel: c.columnLabel,
      columnType: c.columnType,
      searchable: c.searchable,
      displayOrder: i
    }));
    return this.http.put<ReferenceColumn[]>(`${this.BASE}/reference-data/${id}/columns`, body);
  }

  // ---------- Values ----------
  getValues(id: number): Observable<ReferenceValue[]> {
    return this.http.get<ReferenceValue[]>(`${this.BASE}/reference-data/${id}/values`);
  }
  createValue(id: number, body: ReferenceValue): Observable<ReferenceValue> {
    return this.http.post<ReferenceValue>(`${this.BASE}/reference-data/${id}/values`, body);
  }
  updateValue(id: number, valueId: number, body: ReferenceValue): Observable<ReferenceValue> {
    return this.http.put<ReferenceValue>(`${this.BASE}/reference-data/${id}/values/${valueId}`, body);
  }
  deleteValue(id: number, valueId: number): Observable<{ message: string; id: number }> {
    return this.http.delete<{ message: string; id: number }>(`${this.BASE}/reference-data/${id}/values/${valueId}`);
  }
  /** limit must be 1-500; empty q returns first values ordered by displayValue */
  searchValues(id: number, q = '', limit = 50): Observable<ReferenceValue[]> {
    const params = new HttpParams().set('q', q).set('limit', Math.min(500, Math.max(1, limit)));
    return this.http.get<ReferenceValue[]>(`${this.BASE}/reference-data/${id}/search`, { params });
  }

  // ---------- Excel upload ----------
  /** multipart field must be named "file"; do NOT set Content-Type manually */
  uploadExcel(id: number, file: File): Observable<UploadResult> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<UploadResult>(`${this.BASE}/reference-data/${id}/upload`, form);
  }

  // ---------- helpers ----------
  parseRowData(v: ReferenceValue): Record<string, any> {
    try { return v.rowData ? JSON.parse(v.rowData) : {}; } catch { return {}; }
  }
  errorMessage(err: any, fallback = 'Something went wrong'): string {
    return err?.error?.error || err?.error?.message || fallback;
  }
}