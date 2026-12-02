import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment.development';

export type NodeType = 'GROUP' | 'DOCUMENTS';

export const DEFAULT_NODE_SOLR_QUERY = '*:*';

export interface VirtualCollectionNode {
  id?: number;
  name: string;
  nodeType: NodeType;
  solrQuery: string;
  groupField?: string;
  sortOrder: number;
  active: boolean;
}

export interface VirtualCollectionSummary {
  id: number;
  name: string;
  description?: string;
  active?: boolean;
}

export interface VirtualCollectionDetail {
  id: number;
  name: string;
  description: string;
  solrQuery: string;
  active: boolean;
  sortOrder: number;
  nodes: VirtualCollectionNode[];
}

/** Body for POST /admin and POST /admin/{id}. Verify names against VirtualCollectionSaveRequest. */
export interface VirtualCollectionSaveRequest {
  name: string;
  description: string;
  solrQuery: string;
  active: boolean;
  sortOrder: number;
  nodes: VirtualCollectionNode[];
}

export interface MetadataFieldOption {
  fieldName: string;   // saved value
  fieldLabel: string;  // shown in dropdown
  fieldType: string;
  /** Present when the metadata endpoint exposes target-schema facet support. */
  facetable?: boolean;
}

@Injectable({ providedIn: 'root' })
export class CollectionAdminService {
  private readonly http = inject(HttpClient);
  private readonly BASE = `${environment.baseUrl}/im-services/secure/collections/admin`;

  /** GET /admin */
  list(): Observable<VirtualCollectionSummary[]> {
    return this.http.get<any>(this.BASE).pipe(
      map(res => {
        const list: any[] = Array.isArray(res) ? res : (res?.items ?? res?.collections ?? []);
        return list
          .map(c => ({
            id: c.id ?? c.collectionId,
            name: c.name ?? c.collectionName ?? `Collection ${c.id ?? c.collectionId}`,
            description: c.description,
            active: c.active
          } as VirtualCollectionSummary))
          .filter(c => c.id !== undefined && c.id !== null);
      })
    );
  }

  /** GET /admin/{id}  -> collection + ordered nodes */
  get(id: number): Observable<VirtualCollectionDetail> {
    return this.http.get<any>(`${this.BASE}/${id}`).pipe(
      map(res => {
        // Defensive: handles { collection, nodes } or a flat object with nodes inside.
        const c = res?.collection ?? res ?? {};
        const nodes: any[] = res?.nodes ?? c.nodes ?? [];
        return {
          id: c.id ?? id,
          name: c.name ?? '',
          description: c.description ?? '',
          solrQuery: c.solrQuery ?? c.baseSolrQuery ?? '',
          active: c.active ?? true,
          sortOrder: c.sortOrder ?? 10,
          nodes: nodes
            .map(n => ({
              id: n.id,
              name: n.name,
              nodeType: n.nodeType,
              solrQuery: n.solrQuery ?? DEFAULT_NODE_SOLR_QUERY,
              groupField: n.groupField,
              sortOrder: n.sortOrder ?? 0,
              active: n.active ?? true
            } as VirtualCollectionNode))
            .sort((a, b) => a.sortOrder - b.sortOrder)
        } as VirtualCollectionDetail;
      })
    );
  }

  /** GET /admin/metadata-fields[?formName=...]  (omit formName = all active forms) */
  metadataFields(formName?: string): Observable<MetadataFieldOption[]> {
    let params = new HttpParams();
    if (formName) params = params.set('formName', formName);
    return this.http.get<MetadataFieldOption[]>(`${this.BASE}/metadata-fields`, { params });
  }

  /** POST /admin */
  create(body: VirtualCollectionSaveRequest): Observable<any> {
    return this.http.post<any>(this.BASE, body);
  }

  /** POST /admin/{id}  — NOTE: POST, not PUT. Replaces the whole node list. */
  update(id: number, body: VirtualCollectionSaveRequest): Observable<any> {
    return this.http.post<any>(`${this.BASE}/${id}`, body);
  }

  /** DELETE /admin/{id} */
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.BASE}/${id}`);
  }
}
