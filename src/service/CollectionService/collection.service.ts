import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment.development';

export interface CollectionSummary {
  id: number;
  name: string;
  description?: string;
}

/** One clickable group (a "collection") returned when type = FOLDERS */
export interface NavFolder {
  nodeId: number;
  name: string;
  /** number of DOCUMENTS in the group (not number of sub-collections) */
  count: number;
  level: number;
  /** metadata field this level groups by, e.g. INV_Department */
  field: string;
}

/** A Solr document object returned when type = DOCUMENTS. Fields vary per collection. */
export type NavDocument = Record<string, any>;

export interface NavigateResponse {
  type: 'FOLDERS' | 'DOCUMENTS';
  level: number;
  items: Array<NavFolder | NavDocument>;
  total?: number;
  start?: number;
  rows?: number;
}

export interface NavigateRequest {
  collectionId: number;
  /** last selected grouping node; omit at collection root */
  nodeId?: number | null;
  /** selected names, ordered root -> leaf */
  values?: string[];
  start?: number;
  rows?: number;
}

@Injectable({ providedIn: 'root' })
export class CollectionService {
  private readonly http = inject(HttpClient);
  private readonly BASE = `${environment.baseUrl}/im-services/secure/collections/external`;

  /** GET /secure/collections/external */
  getCollections(): Observable<CollectionSummary[]> {
    return this.http.get<any>(this.BASE).pipe(
      map(res => {
        const list: any[] = Array.isArray(res) ? res : (res?.items ?? res?.collections ?? []);
        return list
          .map(c => ({
            id: c.id ?? c.collectionId,
            name: c.name ?? c.collectionName ?? c.title ?? `Collection ${c.id ?? c.collectionId}`,
            description: c.description
          } as CollectionSummary))
          .filter(c => c.id !== undefined && c.id !== null);
      })
    );
  }

  /** GET /secure/collections/external/navigate  (values is repeated once per selected level) */
  navigate(req: NavigateRequest): Observable<NavigateResponse> {
    let params = new HttpParams().set('collectionId', req.collectionId);
    if (req.nodeId !== null && req.nodeId !== undefined) params = params.set('nodeId', req.nodeId);
    for (const v of req.values ?? []) params = params.append('values', v);
    params = params.set('start', req.start ?? 0).set('rows', req.rows ?? 20);
    return this.http.get<NavigateResponse>(`${this.BASE}/navigate`, { params });
  }
}
