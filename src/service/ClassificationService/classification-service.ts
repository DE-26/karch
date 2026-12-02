import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { environment } from '../../environments/environment.development';
import { CoreApiService } from '../CoreApiService/core-api-service';

export interface ClassificationDocType {
  id: string;
  name: string;
}

export interface DrillDownLevel {
  documentType: string;
  level: number;
  field: string;
  finalLevel: boolean;
  values: string[];
}

export interface DrillDownDocuments {
  count: number;
  docs: any[];
}

@Injectable({ providedIn: 'root' })
export class ClassificationService {

  private readonly http = inject(HttpClient);
  private readonly api = inject(CoreApiService);

  private readonly IM = `${environment.baseUrl}/im-services/secure/document/external`;

  private authHeaders(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${this.api.getToken()}` });
  }

  /** Step 1 — only document types where the user has READ_DOC */
  getReadableDocumentTypes(): Observable<ClassificationDocType[]> {
    return this.api.getDocumentTypes().pipe(
      map(types =>
        (types ?? [])
          .filter(t =>
            String(t.permissions ?? '')
              .split(/\s+/)
              .filter(Boolean)
              .includes('READ_DOC')
          )
          .map(t => ({ id: String(t.id), name: t.name }))
      )
    );
  }

  /** Step 2 / 3 — get values for the next level. level = selections.length */
  getLevel(documentType: string, selections: string[]): Observable<DrillDownLevel> {
    let params = new HttpParams()
      .set('documentType', documentType)
      .set('level', String(selections.length));

    selections.forEach(s => (params = params.append('selection', s)));

    return this.http.get<DrillDownLevel>(`${this.IM}/drillDownDocuments`, {
      headers: this.authHeaders(),
      params
    });
  }

  /** Final step — finalLevel was true, so same endpoint returns paginated documents */
  getDocuments(
    documentType: string,
    selections: string[],
    start = 0,
    rows = 10,
    sort = 'Y_FILED_DATE desc'
  ): Observable<DrillDownDocuments> {
    let params = new HttpParams()
      .set('documentType', documentType)
      .set('level', String(selections.length));

    selections.forEach(s => (params = params.append('selection', s)));

    params = params
      .set('start', String(start))
      .set('rows', String(rows))
      .set('sort', sort);

    return this.http
      .get<any>(`${this.IM}/drillDownDocuments`, {
        headers: this.authHeaders(),
        params
      })
      .pipe(
        map(res => {
          const docs = res?.response?.docs ?? res?.docs ?? (Array.isArray(res) ? res : []);
          const count = res?.response?.numFound ?? res?.numFound ?? docs.length;
          return { count, docs };
        })
      );
  }
}