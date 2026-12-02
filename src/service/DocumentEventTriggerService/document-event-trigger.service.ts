import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment.development';

export type TriggerEventType =
  | 'BEFORE_INGEST'
  | 'AFTER_INGEST'
  | 'BEFORE_UPDATE_MD'
  | 'AFTER_UPDATE_MD';

export const TRIGGER_EVENT_TYPES: TriggerEventType[] = [
  'BEFORE_INGEST',
  'AFTER_INGEST',
  'BEFORE_UPDATE_MD',
  'AFTER_UPDATE_MD'
];

/** Shape returned by the list / get / create / update / enabled endpoints. */
export interface DocumentEventTrigger {
  id: string; // UUID – never append text to it
  name: string;
  eventType: TriggerEventType;
  formName: string;
  endpointPath: string;
  httpMethod: 'POST';
  timeoutMs: number;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** Body for create and update. Always send the full object. conditionJson is NOT sent by the UI. */
export interface DocumentEventTriggerRequest {
  name: string;
  eventType: TriggerEventType;
  formName: string;
  endpointPath: string;
  httpMethod: 'POST';
  timeoutMs: number;
  enabled: boolean;
}

@Injectable({ providedIn: 'root' })
export class DocumentEventTriggerService {
  private readonly http = inject(HttpClient);
  private readonly BASE = `${environment.baseUrl}/im-services/secure/document-event-triggers`;

  /** GET /secure/document-event-triggers?formName=...&search=... */
  list(formName?: string, search?: string): Observable<DocumentEventTrigger[]> {
    let params = new HttpParams();
    if (formName) params = params.set('formName', formName);
    if (search) params = params.set('search', search);
    return this.http.get<DocumentEventTrigger[]>(this.BASE, { params });
  }

  /** GET /secure/document-event-triggers/{id} */
  get(id: string): Observable<DocumentEventTrigger> {
    return this.http.get<DocumentEventTrigger>(`${this.BASE}/${id}`);
  }

  /** POST /secure/document-event-triggers */
  create(body: DocumentEventTriggerRequest): Observable<DocumentEventTrigger> {
    return this.http.post<DocumentEventTrigger>(this.BASE, body);
  }

  /** POST /secure/document-event-triggers/{id}  — POST, not PUT/PATCH. */
  update(id: string, body: DocumentEventTriggerRequest): Observable<DocumentEventTrigger> {
    return this.http.post<DocumentEventTrigger>(`${this.BASE}/${id}`, body);
  }

  /** POST /secure/document-event-triggers/{id}/enabled  — POST, not PUT/PATCH. */
  setEnabled(id: string, enabled: boolean): Observable<DocumentEventTrigger> {
    return this.http.post<DocumentEventTrigger>(`${this.BASE}/${id}/enabled`, { enabled });
  }

  /** DELETE /secure/document-event-triggers/{id}  — 200 with empty body. */
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.BASE}/${id}`);
  }
}
