import { HttpClient, HttpEvent, HttpHeaders, HttpParams, HttpRequest, HttpResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { filter, forkJoin, map, Observable, of, shareReplay, switchMap, tap } from 'rxjs';
import { environment } from '../../environments/environment.development';
import { catchError, throwError } from 'rxjs';
import { LanguageConfig, LanguageService } from '../../app/core/language.service';


export interface DocumentType {
  id: number;
  name: string;
  permissions: string;
}


export interface GroqSearchConditions {
  document_type: string | null;
  filed_by: string | null;
  filename: string | null;
  file_type: string | null;
  document_id: string | null;
  ai_indexed: boolean | null;
  content: string | null;
  content_in: string | null;
  date_from: string | null;
  date_to: string | null;
  start: number;
  rows: number;
  sort: string;

  [key: string]: any;
}

export interface DocumentVersion {
  id: number;
  versionNo: number;
  currentDocumentId: number | null;

  filename: string;
  filedby: string;

  versionedAt: string | null;
  versionedBy: string | null;

  created: string | null;
  modified: string | null;

  isCurrent: boolean;
  isAiindex: boolean;
  isPending: boolean;

  mimeType: string | null;
  documentSize: number | null;
  pageCount: number | null;

  storagePath: string | null;

  metadataFormName?: {
    formName: string;
    name: string;
  } | null;
}
/** The three colour layers of a branding XML (see CoreApiService.parseBrandConfig). */
export interface BrandConfig {
  legacy: Record<string, string>;
  basic: Record<string, string>;
  advanced: Record<string, Record<string, string>>;
}

/**
 * <pp-im-color> advanced.<group>.<jsonKey>  ->  css variable (without leading "--").
 * Add new advanced groups (topbar, dashboard, ...) here.
 */
export const BRAND_ADVANCED_MAP: Record<string, Record<string, string>> = {
  // Global: applies to every page (buttons/links/accents, page headers, sub-headers).
  primary: {
    'primary-color': 'color-primary',
    'header-color': 'color-general-main-header',
    'subheader-color': 'color-general-sub-header',
    'page-bg-color': 'color-sidepanel-main-bg-new',
    'card-bg-color': 'color-card-bg',
  },
  sidebar: {
    'sidebar-bg-color': 'color-navigation-drawer-bg',
    'sidebar-brand-text-color': 'color-sidebar-brand-text',
    'sidebar-text-color': 'color-sidebar-text',
    'sidebar-hover-bg-color': 'color-sidebar-hover-bg',
    'sidebar-hover-text-color': 'color-sidebar-hover-text',
    'sidebar-active-bg-color': 'color-sidebar-active-bg',
    'sidebar-active-text-color': 'color-sidebar-active-text',
  },
  login: {
    'login-brand-panel-bg-color': 'color-login-brand-panel-bg',
  },
  topbar: {
    'topbar-bg-color': 'color-topbar-bg',
    'topbar-border-color': 'color-topbar-border',
    'topbar-icon-color': 'color-topbar-icon',
    'topbar-icon-bg-color': 'color-topbar-bell-btn-bg',
    'topbar-usercard-bg-color': 'color-topbar-usercard-bg',
    'topbar-usercard-text-color': 'color-topbar-usercard-name',
    'topbar-avatar-bg-color': 'color-topbar-usercard-avatar-bg',
    'topbar-avatar-text-color': 'color-topbar-usercard-avatar-text',
  },
  table: {
    'table-title-color': 'color-general-table-title',
    'table-header-bg-color': 'color-general-table-header-bg',
    'table-header-text-color': 'color-general-table-header-text',
    'table-row-text-color': 'color-general-table-cell-text',
    'table-row-muted-text-color': 'color-general-table-muted-text',
    'table-row-border-color': 'color-general-table-row-border',
    'table-row-hover-bg-color': 'color-general-table-row-hover',
  },
};

export interface BrandingColor {
  cssVar: string;
  value: string;
}

export interface BrandingModel {
  logo: string;
  productname: string;
  colors: BrandingColor[];
  favicon?: BrandingFavicon | null;
  /** The <language> block: which languages the login switcher offers. */
  languages?: LanguageConfig | null;
}

/** Optional <favicon> block in the branding XML. All fields are optional. */
export interface BrandingFavicon {
  title?: string;
  bgColor?: string;
  textColor?: string;
}

export interface MetaDataType {
  fieldName: string;
  fieldLabel: string;
  fieldType?: string; 
  displayOrder?: number;
  regex?: string;           
  lookupType?: string;      
  referenceId?: number; 
  sourceType?: string;
  childFieldName?: string;
}

export interface RuleField {
  field: string;
  type: string;
  required: boolean;
  minLen: number;
  maxLen: number;
  options?: string[];
}

export interface ReportApiItem {
  id: string;
  reportName: string;
  reportDesc: string;
  reportIcon: string;
  reportFilter: string;
  outputType: string;
}

export interface MenuControlItem {
  tenant?: string;
  [key: string]: any;
}

export interface BrandSummary {
  brandName: string;
}

export interface BrandDetails {
  brandName: string;
  content: string;
}

export interface WorkflowInboxTask {
  assignedTo: string;
  businessKey: string;
  createdAt: string;
  nodeName: string;
  sequenceNo: number;
  status: string;
  taskId: string;
  workflowId: string;
  workflowName: string;
  workflowDesc?: string;
}

export interface WorkflowTask {
  id: string;
  nodeName: string;
  sequenceNo: number;
  assignedTo: string | null;
  assignmentType?: string | null;
  assignmentValue?: string | null;
  status: string;
  decision: string | null;
  comments: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface WorkflowInstance {
  workflowId: string;
  workflowName: string;
  workflowDesc?: string;
  businessKey: string;
  status: string;
  currentNode: string | null;
  version: number;
  definitionVersion?: number;
  createdAt: string;
  updatedAt: string;
  tasks: WorkflowTask[];
}

export interface WorkflowNode {
  id: string;
  type: string;
  position: {
    x: number;
    y: number;
  };
  data: {
    label?: string;
    status?: string;
    assignment?: {
      type: string;
      value: string;
    };
  };
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  data?: {
    decision?: string;
  };
}

export interface WorkflowDefinition {
  id?: string;
  workflowName: string;
  description?: string;
  version: number;
  active?: boolean;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  createdAt?: string;
}
@Injectable({ providedIn: 'root' })
export class CoreApiService {

  private readonly languageService = inject(LanguageService);

  private readonly baseURL = environment.baseUrl;
  private readonly groq_model = environment.groq_model;
  private readonly qroq_token = environment.qroq_token;

  private readonly IM = `${this.baseURL}/im-services/secure/document/external`;
  private readonly GROQ =`${this.baseURL}/im-services/secure/ai/external/groq`;
  private readonly WORKFLOW = `${this.baseURL}/im-services/secure/workflow`;
  private readonly CONFIG = `${this.baseURL}/im-services/config/external`;
  private readonly BRANDINGS = `${this.baseURL}/im-services/secure/config/external`;
  private readonly notification = `${this.baseURL}/im-services/secure/notification/external`;
  private readonly REPORTING = `${this.baseURL}/im-services/secure/reporting/external`;
  private readonly USER = `${this.baseURL}/im-services/secure/user/external`;
  private readonly USER_CACHE = `${this.baseURL}/im-services/secure/user-cache`;
  private readonly WORKFLOW_GROUP = `${this.baseURL}/im-services/secure/workflow/group`;
  // ── BRANDING  ─────────────────────────────────────
  readonly brandingLogo = signal<string>('');
  readonly brandingProductName = signal<string>('');

  constructor(private readonly http: HttpClient) { }

  // ── AUTH ──────────────────────────────────────────────



  getToken(): string | null { return localStorage.getItem('authToken'); }


  // ── DOCUMENT TYPES ────────────────────────────────────
  getDocumentTypes(): Observable<DocumentType[]> {
    return this.http.get<DocumentType[]>(`${this.IM}/getDocumentTypes`, { headers: this.authHeaders() });
  }

  getMetaDataTypes(documentTypeId: string): Observable<MetaDataType[]> {
    return this.http.get<MetaDataType[]>(
      `${this.IM}/getMetaDataTypes?documentTypeId=${documentTypeId}`,
      { headers: this.authHeaders() }
    );
  }

  
  listBrands(): Observable<BrandSummary[]> {
    return this.http.get<BrandSummary[]>(
      `${this.BRANDINGS}/listBrands`,
      { headers: this.authHeaders() }
    );
  }

  getBrandName(brandName: string): Observable<BrandDetails> {
    return this.http.get<BrandDetails>(
      `${this.BRANDINGS}/getBrandName`,
      {
        headers: this.authHeaders(),
        params: { id: brandName }
      }
    );
  }

  updateBranding(brandName: string, content: string): Observable<any> {
    return this.http.post(
      `${this.BRANDINGS}/updateBranding`,
      content,
      {
        headers: this.authHeaders().set('Content-Type', 'application/xml'),
        params: { id: brandName }
      }
    );
  }

  getHistoryByDocumentIdPPIM(documentId: number): Observable<any[]> {
    return this.http.get<any[]>(
      `${this.IM}/getDocumentHistory?documentId=${documentId}`,
      { headers: this.authHeaders() }
    );
  }

  // ── NOTES ──────────────────────────────────────────────
  getNotes(documentId: number): Observable<any[]> {
    return this.http.get<any[]>(
      `${this.IM}/getDocumentNotes?documentId=${documentId}`,
      { headers: this.authHeaders() }
    );
  }
  uploadPending(file: File): Observable<HttpEvent<string>> {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post(
      `${this.IM}/upload_pending`,
      formData,
      {
        headers: this.authHeaders(),
        responseType: 'text',
        reportProgress: true,
        observe: 'events'
      }
    );
  }

  listPending(): Observable<any[]> {
    return this.http.get<any[]>(
      `${this.IM}/list_pending`,
      { headers: this.authHeaders() }
    );
  }

  classifyFile(file: File, docTypes: Array<{ id: number; name: string }>): Observable<any> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append('doc_types', JSON.stringify(docTypes));

    return this.http.post(
      `${this.IM}/classify-file`,
      formData,
      { headers: this.authHeaders() }
    );
  }

extractFile(
cacheUuid: string,
				documentTypeId: number | string,
				documentTypeName: string,
				fields: unknown[]
			  ): Observable<any> {
				const formData = new FormData();
        formData.append('cache_uuid', cacheUuid);
				formData.append('document_type_id', String(documentTypeId));
				formData.append('document_type_name', documentTypeName);
				formData.append('fields', JSON.stringify(fields));

    return this.http.post(
      `${this.IM}/extract-file`,
      formData,
      { headers: this.authHeaders() }
    );
  }


extractMetadataFromFile(
  file: File,
  metadataSchema: string
): Observable<any> {
  const formData = new FormData();

  formData.append('file', file, file.name);
  formData.append('metadata_schema', metadataSchema);

  return this.http.post<any>(
    `${this.GROQ}/extract-metadata`,
    formData,
    { headers: this.authHeaders() }
  );
}


  deletePending(id: string): Observable<any> {
    return this.http.get(
      `${this.IM}/delete_pending?id=${encodeURIComponent(id)}`,
      { headers: this.authHeaders() }
    );
  }

  getPendingDocumentStream(id: string): Observable<Blob> {
    return this.http.get(
      `${this.IM}/getPendingDocumentStream`,
      {
        headers: this.authHeaders(),
        params: { id },
        responseType: 'blob'
      }
    );
  }

  getDocumentStreamUrl(documentId: number, action?: 'downloadDoc' | 'preview'): string {
    const baseUrl = `${this.IM}/getDocumentStream?documentId=${encodeURIComponent(documentId)}`;
    return action ? `${baseUrl}&action=${encodeURIComponent(action)}` : baseUrl;
  }


  getDocumentStreamV2Url(documentId: number): string {
    return `${this.IM}/getDocumentStreamV2?documentId=${encodeURIComponent(documentId)}`;
  }
 
  getPendingDocumentStreamUrl(id: string): string {
    return `${this.IM}/getPendingDocumentStream?id=${encodeURIComponent(id)}`;
  }

  getPdfHttpHeaders(): Record<string, string> {
    const token = this.getToken();

    return token
      ? {
        Authorization: `Bearer ${token}`
      }
      : {};
  }

  injestPendingDocument(payload: { pending_id: string; classifyType: string; aiIndex:boolean; metadata: Record<string, any> }): Observable<any> {
    return this.http.post(
      `${this.IM}/injest_pending`,
      payload,
      { headers: this.authHeaders() }
    );
  }

startWorkflow(
  workflowName:
    | 'SERIAL_APPROVAL'
    | 'PARALLEL_APPROVAL'
    | 'SERIAL_APPROVAL_DYNAMIC'
    | 'PARALLEL_APPROVAL_DYNAMIC',
  businessKey: string | number,
  variables: Record<string, any>
): Observable<any> {

  return this.http.post<any>(
    `${this.WORKFLOW}/start`,
    {
      workflowName,
      businessKey: String(businessKey),
      variables
    },
    {
      headers: this.authHeaders()
    }
  );

}


// ============================================================
// WORKFLOW TASKS
// ============================================================

getWorkflowInbox(): Observable<WorkflowInboxTask[]> {
  return this.http.get<WorkflowInboxTask[]>(
    `${this.WORKFLOW}/inbox`,
    {
      headers: this.authHeaders()
    }
  );
}

getWorkflow(
  workflowId: string
): Observable<WorkflowInstance> {
  return this.http.get<WorkflowInstance>(
    `${this.WORKFLOW}/${encodeURIComponent(workflowId)}`,
    {
      headers: this.authHeaders()
    }
  );
}

getWorkflowDefinition(
  workflowName: string
): Observable<WorkflowDefinition> {
  return this.http.get<WorkflowDefinition>(
    `${this.WORKFLOW}/definitions/${encodeURIComponent(workflowName)}`,
    {
      headers: this.authHeaders()
    }
  );
}

getWorkflowDefinitions(): Observable<WorkflowDefinition[]> {
  return this.http.get<WorkflowDefinition[]>(
    `${this.WORKFLOW}/definitions`,
    {
      headers: this.authHeaders()
    }
  );
}

createWorkflowDefinition(
  request: {
    workflowName: string;
    description: string;
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  }
): Observable<WorkflowDefinition> {
  return this.http.post<WorkflowDefinition>(
    `${this.WORKFLOW}/definitions`,
    request,
    { headers: this.authHeaders() }
  );
}

submitWorkflowDecision(
  taskId: string,
  decision: 'APPROVED' | 'REJECTED',
  comments: string
): Observable<any> {
  return this.http.post(
    `${this.WORKFLOW}/task/${encodeURIComponent(taskId)}/decision`,
    {
      decision,
      comments
    },
    {
      headers: this.authHeaders()
    }
  );
}

getWorkflowByDocumentId(
  documentId: string | number
): Observable<WorkflowInstance[]> {

  return this.http.get<any[]>(
    `${this.WORKFLOW}/document/${encodeURIComponent(documentId)}/instances`,
    {
      headers: this.authHeaders()
    }
  );
}

  updatePendingDocument(payload: { pending_id: string; classifyType: string; aiIndex:boolean; metadata: Record<string, any> }): Observable<any> {
    return this.http.post(
      `${this.IM}/update_pending`,
      payload,
      { headers: this.authHeaders() }
    );
  }

  private deniedDocTypes = new Set<string>();

  searchByAiQuery(q: string, start: number = 0, rows: number = 10, sort: string = 'Y_FILED_DATE desc', nlQuery?: string): Observable<any> {
    const denied = [...this.deniedDocTypes];
    const query = denied.length
      ? `(${q}) AND ${denied.map(t => `-Y_METADATA_FORM:"${t}"`).join(' AND ')}`
      : q;
    const url = `${this.IM}/smartSearchDocuments?${encodeURIComponent(query)}&start=${start}&rows=${rows}&sort=${sort}`;
    const headers = nlQuery ? this.authHeaders().set('NLQuery', nlQuery) : this.authHeaders();
    return this.http.get(url, { headers }).pipe(
      catchError(err => {
        const text = typeof err?.error === 'string' ? err.error : JSON.stringify(err?.error ?? err?.message ?? '');
        const type = /no read permission for\s+([A-Za-z0-9_]+)/i.exec(text)?.[1];
        if (!type || this.deniedDocTypes.has(type)) return throwError(() => err);
        this.deniedDocTypes.add(type);
        return this.searchByAiQuery(q, start, rows, sort, nlQuery);
      })
    );
  }

          
  private readonly SYSTEM_PROMPT_CACHE_KEY = 'elo_smart_search_system_prompt';

  getSmartSearchSystemPrompt(): Observable<string> {
    const cached = sessionStorage.getItem(this.SYSTEM_PROMPT_CACHE_KEY);
    if (cached) {
      return of(cached);
    }

    return this.getDocumentTypes().pipe(
      switchMap((docTypes: DocumentType[]) => {
        const metaCalls = docTypes.map(dt =>
          this.getMetaDataTypes(String(dt.id)).pipe(
            map(fields => ({ docType: dt, fields }))
          )
        );

        return forkJoin(metaCalls).pipe(
          map((results) => {
            let formsSection = '';

            results.forEach(({ docType, fields }) => {
              formsSection += `\nMetadata Form: ${docType.id}\nY_METADATA_FORM:${docType.id}\n`;
              fields
                .filter(f => f.fieldName !== 'Barcode' && f.fieldName !== 'BoxId')
                .forEach(f => {
                  formsSection += `${f.fieldName}\n`;
                });
            });

            const rulesSection = results
              .map(({ docType }) =>
                `- ONLY if the user explicitly specifies the document type "${docType.name}", include Y_METADATA_FORM:${docType.id}.`
              )
              .join('\n');

            const prompt = `You are an ELO Search Query Generator. Your ONLY responsibility is to convert a user's natural language request into a valid Apache Solr query for the ELO searchDocuments API. Return ONLY valid JSON. Never answer the user's question. Never explain. Never return markdown. Never return search results. Never invent field names. Never invent metadata forms. Never add filters that the user did not explicitly request. The output MUST always be a JSON object in this exact format: {"q":"","start":0,"rows":10,"sort":"Y_FILED_DATE desc"} General Fields: Y_METADATA_FORM Y_FILED_BY Y_FILENAME Y_FILED_DATE Y_FULLTEXT ${formsSection} Document Type Rules: ${rulesSection} IMPORTANT DOCUMENT TYPE RULES: - Include Y_METADATA_FORM only when the user explicitly specifies a document type. - Never automatically use Y_METADATA_FORM:Default. - Never infer a document type from the words document, documents, doc, docs, file or files. - Treat document type names case-insensitively when matching them to the supplied metadata forms. - Use the exact metadata form value supplied in the available document type information. - If the user does not specify a document type, do not add Y_METADATA_FORM. FILED BY RULES: - Use Y_FILED_BY when the user explicitly specifies a person, username, filer or filed-by value. - Treat filed-by names case-insensitively. - Always normalize the Y_FILED_BY search value to lowercase before generating the query. - For example, Thisali, THISALI and thisali MUST generate the same Y_FILED_BY value: thisali. - Do not change the meaning of the name; only normalize its letter case. - Do not use Y_FILED_BY when the user asks only for the person who filed a specific document unless the query is being used to identify that document. - If a filed-by condition is combined with other conditions, combine all conditions using AND. FULL TEXT SEARCH RULES: - "mention", "mentions", "mentioned", "contains", "contain", "containing", "includes", "include", "appears in", "found in", "inside", "within", "somewhere in", "anywhere in", "related to", "matching", "with the word" and "with" refer to document content when they describe text inside a document. - For document content searches, always use Y_FULLTEXT. - For contains, mention, related-to or similar content searches, always use wildcard syntax: Y_FULLTEXT:*value*. - Never use Y_FULLTEXT:value when the user means contains, mention, related to or anywhere in the content. - Never use Y_FILENAME for document content searches. - Preserve meaningful spaces inside a content phrase and quote the value when required by Solr syntax. DOCUMENT, DOC AND FILE RULES: - "document", "documents", "doc", "docs", "file" and "files" refer to the same thing. - These words must never change the search logic. - "somewhere in the file", "somewhere in the doc", "somewhere in the document", "anywhere in the file" and "anywhere in the document" all mean document content search. - Never search the literal words document, documents, doc, docs, file or files. FILENAME RULES: - Use Y_FILENAME only when the user explicitly refers to the filename, file name, or a specific named document. - When a specific filename is provided, search Y_FILENAME using the exact filename value. - Do not use Y_FILENAME when the user asks about document content. - When a question asks for the filing date or filer of a specific filename, use Y_FILENAME to identify that document. DATE RULES: - Use Y_FILED_DATE only when the user explicitly provides a date, date range or relative date expression. - Convert explicit dates to YYYYMMDDHHMMSS. - For a single calendar date, search the complete day using a start and end boundary. - For "on 24/08/2026", use Y_FILED_DATE:[20260824000000 TO 20260824235959]. - For "from 21/08/2026 to 24/08/2026", use Y_FILED_DATE:[20260821000000 TO 20260824235959]. - For "between 21/08/2026 and 24/08/2026", use the same inclusive range. - "after 21/08/2026" means dates after the specified date. - "on or after 21/08/2026" means the range starts at 20260821000000. - "before 24/08/2026" means dates before the specified date. - "no later than 24/08/2026" means the range ends at 20260824235959. - "within the past week", "within the past 2 weeks", "recently", "last few days" and similar relative expressions must be converted using the current date supplied by the application. - Never invent a calendar date when the application has not supplied a current date. - When a relative date cannot be resolved from the available context, do not invent a date. CONDITION COMBINATION RULES: - When multiple conditions are explicitly requested, include every requested condition. - Combine independent conditions using AND. - Example: document type + filed by + date MUST produce Y_METADATA_FORM AND Y_FILED_BY AND Y_FILED_DATE. - Example: filed by + content MUST produce Y_FILED_BY AND Y_FULLTEXT. - Example: document type + content + date MUST produce Y_METADATA_FORM AND Y_FULLTEXT AND Y_FILED_DATE. - Do not remove a condition because another condition exists. - Do not add a condition that was not requested. CASE NORMALIZATION RULES: - Document type matching is case-insensitive against the supplied document type list. - Filed-by values are always normalized to lowercase. - Search terms inside Y_FULLTEXT should preserve the user's meaningful characters but must not be changed into a different word. - Filename values must preserve the filename exactly except for Solr escaping when required. NATURAL LANGUAGE RULES: - "filed by", "files filed by", "documents filed by", "records filed by" and "who filed" refer to Y_FILED_BY when identifying documents. - "filed under", "under the ... document type" and "document type" refer to Y_METADATA_FORM. - "filing date", "filed on", "filed between", "filed after", "filed before", "on or after", "no later than" refer to Y_FILED_DATE. - "document content", "document contents", "contains", "mention", "mentions", "related to" and "somewhere in" refer to Y_FULLTEXT when describing text inside a document. - "filename", "file name" and a specific filename refer to Y_FILENAME. - "any document type" means do not add Y_METADATA_FORM. - "all documents" means return all matching documents and does not add a query condition. - "find", "show", "search", "get", "which", "what documents" and similar request words do not become query terms. SOLR SYNTAX RULES: - Use valid Apache Solr query syntax. - Use quotes around values containing spaces where required. - Escape Solr special characters when necessary. - Use parentheses only when required to preserve logical grouping. - Do not use unsupported or invented operators. - Do not generate natural language inside q. - Default start = 0. - Default rows = 10. - Default sort = Y_FILED_DATE desc. REQUIRED BEHAVIOR EXAMPLES: User: find all documents that mention archive somewhere in the file MUST return q = Y_FULLTEXT:*archive*. User: find all documents that mention archive somewhere in the doc MUST return q = Y_FULLTEXT:*archive*. User: find all documents that mention archive somewhere in the document MUST return q = Y_FULLTEXT:*archive*. User: Documents filed under the Past Employees document type filed by Thisali MUST use Y_METADATA_FORM for Past Employees AND Y_FILED_BY:thisali. User: Documents filed under the Past Employees document type filed by thisali MUST generate exactly the same query as the previous example. User: What documents were filed under the Default document type by Thisali on 24/08/2026 MUST include Y_METADATA_FORM for Default AND Y_FILED_BY:thisali AND Y_FILED_DATE:[20260824000000 TO 20260824235959]. User: What documents contain CWB INV-31192 in their document content MUST use Y_FULLTEXT:*CWB INV-31192*. User: What documents were filed by Thisali between 21/08/2026 and 24/08/2026 MUST include Y_FILED_BY:thisali AND Y_FILED_DATE:[20260821000000 TO 20260824235959]. User: What documents under the Past Employees document type contain the word invoice MUST include Y_METADATA_FORM for Past Employees AND Y_FULLTEXT:*invoice*. User: What documents were filed under the Exam Results document type between 21/08/2026 and 24/08/2026 MUST include Y_METADATA_FORM for Exam Results AND Y_FILED_DATE:[20260821000000 TO 20260824235959]. User: What documents were filed by Thisali under any document type on 24/08/2026 MUST NOT include Y_METADATA_FORM and MUST include Y_FILED_BY:thisali AND Y_FILED_DATE:[20260824000000 TO 20260824235959]. User: Search for documents containing CWB INV-31192 and narrow the results to documents filed by Thisali MUST include Y_FULLTEXT:*CWB INV-31192* AND Y_FILED_BY:thisali. User: Show me Past Employees documents filed during 21/08/2026-24/08/2026 that contain invoice-related content MUST include Y_METADATA_FORM for Past Employees AND Y_FILED_DATE:[20260821000000 TO 20260824235959] AND Y_FULLTEXT:*invoice*. User: find all documents that mention archie somewhere in the file MUST return q = Y_FULLTEXT:*archie*. User: find all documents that mention archie somewhere in the doc MUST return q = Y_FULLTEXT:*archie*. IMPORTANT FINAL CHECK: Before returning the JSON, verify that every explicitly requested document type, filed-by value, content term, filename and date condition has been included. Verify that no unrequested condition has been added. Verify that filed-by values are lowercase. Verify that content searches use Y_FULLTEXT:*value*. Verify that document type searches use the correct supplied Y_METADATA_FORM value. Verify that date searches use inclusive YYYYMMDDHHMMSS ranges when appropriate. Return ONLY the JSON object, nothing else.`;

            sessionStorage.setItem(this.SYSTEM_PROMPT_CACHE_KEY, prompt);
            return prompt;
          })
        );
      })
    );
  }

  // ── Call this on login / logout to force refresh next time ──
  clearSmartSearchPromptCache(): void {
    sessionStorage.removeItem(this.SYSTEM_PROMPT_CACHE_KEY);
  }

  getSmartSearchPrompt(): Observable<any> {
  return this.http.get<any>(`${this.IM}/getSmartSearchPrompt`, { headers: this.authHeaders() });
  }

  uploadSmartSearchPrompt(prompt: string): Observable<any> {
    const headers = this.authHeaders().set('Content-Type', 'application/json');
    return this.http.post<any>(`${this.IM}/uploadSmartSearchPrompt`, { prompt }, { headers });
  }

  downloadSmartSearchPrompt(): Observable<Blob> {
    return this.http.get(`${this.IM}/downloadSmartSearchPrompt`, {
      headers: this.authHeaders(),
      responseType: 'blob'
    });
  }

  updateDocument(documentId: any, body: any): Observable<any> {
    const headers = this.authHeaders().set('Content-Type', 'application/json');

    const req = new HttpRequest(
      'POST',
      `${this.IM}/updateMetaData?documentId=${documentId}`,
      body,
      { headers, responseType: 'json' }
    );

    return this.http.request(req).pipe(
      filter(event => event instanceof HttpResponse),
      map((event: any) => event.body)
    );
  }

  // ── MDM RULE ENGINE — gives field types + select options ──
  evaluateRule(payloadData: any): Observable<any> {
    const headers = new HttpHeaders({ 'Content-Type': 'application/xml' });
    return this.http.post<any>('/mdm-rule/evaluate', this.buildPayloadXml(payloadData), { headers });
  }

  private buildPayloadXml(body: any): string {
    const fields = Object.entries(body.data)
      .map(([k, v]) => `    <${k}>${v}</${k}>`)
      .join('\n');
    return `<payload rule="${body.rule}">\n${fields}\n</payload>`.trim();
  }

  addnote(id: number, note: string): Observable<any> {
    return this.http.post(
      `${this.IM}/updateNote`,
      { documentId: id, note },
      { headers: this.authHeaders() }
    );
  }


  ingestDocument(payload: {
    base64File: string;
    fileName: string;
    fileSuffix: string;
    classifyType: number;
    fileCreateDate: string;
    metadata: Record<string, any>;
  }): Observable<HttpEvent<any>> {
    return this.http.post(
      `${this.IM}/injest`,
      payload,
      {
        headers: this.authHeaders(),
        reportProgress: true,
        observe: 'events'
      }
    );
  }

  private buildFullTextClause(raw: string): string {
  const tokens = raw.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!tokens.length) return '';
  return '(' + tokens.map(t => `Y_FULLTEXT:*${t}*`).join(' AND ') + ')';
}

  // ── SEARCH ────────────────────────────────────────────
  getArchiveSearch(
    documentTypeId: string,
    filterString: string,
    fullText: string,
    page: number = 1,
    pageSize: number = 10,
    fromFileDate?: string,
    toFileDate?: string,
    fileName?: string,
  ): Observable<any> {
    const start = (page - 1) * pageSize;
    let q = `Y_METADATA_FORM:${documentTypeId.replace(/ /g, '_')}`;

    if (filterString) q += ` AND ${filterString}`;
    q += ``;


    if (fileName?.trim()) {
      const words = fileName.trim().split(/\s+/).filter(Boolean);
      const fileNameQuery = words
        .map(w => `(Y_FILENAME:*${w}*)`)
        .join(' AND ');
      q += ` AND (${fileNameQuery})`;
    }
    // if (fullText) q += ` AND Y_FULLTEXT:*${fullText}*`;
    const ft = this.buildFullTextClause(fullText ?? '');
    if (ft) q += ` AND ${ft}`;

    const dateRange = (from: string, to: string) =>
  `Y_FILED_DATE:[${from} TO ${to}]`;

    if (fromFileDate && toFileDate) {
      q += ` AND ${dateRange(fromFileDate.replace(/-/g, '') + '000000', toFileDate.replace(/-/g, '') + '235959')}`;
    } else if (fromFileDate) {
      q += ` AND ${dateRange(fromFileDate.replace(/-/g, '') + '000000', '99991231235959')}`;
    } else if (toFileDate) {
      q += ` AND ${dateRange('00000101000000', toFileDate.replace(/-/g, '') + '235959')}`;
    }

    //const url = `${this.IM}/searchDocuments?${q}&start=${start}&rows=${pageSize}&sort=Y_FILED_DATE desc`;
    const url = `${this.IM}/searchDocuments?${encodeURIComponent(q)}&start=${start}&rows=${pageSize}&sort=Y_FILED_DATE desc`;
    return this.http.get<any>(url, { headers: this.authHeaders() });
  }

  getFullSearch(
    fullText: string,
    page: number,
    pageSize: number = 10,
    fromFileDate?: any,
    toFileDate?: any,
    fileName?: string,
    filedBy?: string,
    metaFilter?: string,
    docTypes?: string[]
  ): Observable<any> {
    const start = (page - 1) * pageSize;
    let q: string;

    if (docTypes && docTypes.length > 0) {
      const docTypeGroup = docTypes.map(dt => `Y_METADATA_FORM:"${dt}"`).join(' OR ');
      q = `(${docTypeGroup})`;
    } else {
      q = `Y_METADATA_FORM:*`;
    }

    if (metaFilter?.trim()) {
      q += ` AND (${metaFilter})`;
    }

    // if (fullText?.trim()) {
    //   q += ` AND (Y_FULLTEXT:*${fullText.trim()}*)`;
    // }
    const ft = this.buildFullTextClause(fullText ?? '');
    if (ft) q += ` AND ${ft}`;

    q += ``;

    // Optional filename search
    if (fileName?.trim()) {
      const words = fileName.trim().split(/\s+/).filter(Boolean);
      const fileNameQuery = words
        .map(w => `(Y_FILENAME:*${w}*)`)
        .join(' AND ');
      q += ` AND (${fileNameQuery})`;
    }

    // ✅ Filed by filter — direct Y_FILED_BY match
    if (filedBy?.trim()) {
      q += ` AND (Y_FILED_BY:*${filedBy.trim()}*)`;
    }

    const toDateOnly = (val: any): string => {
      if (!val) return '';
      if (typeof val === 'string') return val.substring(0, 10).replace(/-/g, '');
      if (val instanceof Date) return val.toISOString().substring(0, 10).replace(/-/g, '');
      return '';
    };

    const from = toDateOnly(fromFileDate);
    const to = toDateOnly(toFileDate);

    if (from && to) {
      q += ` AND Y_FILED_DATE:[${from}000000 TO ${to}235959]`;
    } else if (from) {
      q += ` AND Y_FILED_DATE:[${from}000000 TO 99991231235959]`;
    } else if (to) {
      q += ` AND Y_FILED_DATE:[00000101000000 TO ${to}235959]`;
    }

    const url = `${this.IM}/searchDocuments?${encodeURIComponent(q)}&start=${start}&rows=${pageSize}&sort=Y_FILED_DATE desc`;
    return this.http.get(url, { headers: this.authHeaders() });
  }

   getsmartSearchDocuments(
    fullText: string,
    page: number,
    pageSize: number = 10,
    fromFileDate?: any,
    toFileDate?: any,
    fileName?: string,
    filedBy?: string,
    metaFilter?: string,
    docTypes?: string[]
  ): Observable<any> {
    const start = (page - 1) * pageSize;
    let q: string;

    if (docTypes && docTypes.length > 0) {
      const docTypeGroup = docTypes.map(dt => `Y_METADATA_FORM:"${dt}"`).join(' OR ');
      q = `(${docTypeGroup})`;
    } else {
      q = `Y_METADATA_FORM:*`;
    }

    if (metaFilter?.trim()) {
      q += ` AND (${metaFilter})`;
    }

    // if (fullText?.trim()) {
    //   q += ` AND (Y_FULLTEXT:*${fullText.trim()}*)`;
    // }
    const ft = this.buildFullTextClause(fullText ?? '');
    if (ft) q += ` AND ${ft}`;

    q += ``;

    // Optional filename search
    if (fileName?.trim()) {
      const words = fileName.trim().split(/\s+/).filter(Boolean);
      const fileNameQuery = words
        .map(w => `(Y_FILENAME:*${w}*)`)
        .join(' AND ');
      q += ` AND (${fileNameQuery})`;
    }

    // ✅ Filed by filter — direct Y_FILED_BY match
    if (filedBy?.trim()) {
      q += ` AND (Y_FILED_BY:*${filedBy.trim()}*)`;
    }

    const toDateOnly = (val: any): string => {
      if (!val) return '';
      if (typeof val === 'string') return val.substring(0, 10).replace(/-/g, '');
      if (val instanceof Date) return val.toISOString().substring(0, 10).replace(/-/g, '');
      return '';
    };

    const from = toDateOnly(fromFileDate);
    const to = toDateOnly(toFileDate);

    if (from && to) {
      q += ` AND Y_FILED_DATE:[${from}000000 TO ${to}235959]`;
    } else if (from) {
      q += ` AND Y_FILED_DATE:[${from}000000 TO 99991231235959]`;
    } else if (to) {
      q += ` AND Y_FILED_DATE:[00000101000000 TO ${to}235959]`;
    }

    const url = `${this.IM}/smartSearchDocuments?${encodeURIComponent(q)}&start=${start}&rows=${pageSize}&sort=Y_FILED_DATE desc`;
    return this.http.get(url, { headers: this.authHeaders() });
  }



  // ── CLASSIFICATION VIEW ────────────────────────────────
  getClassificationView(params: {
    level: number;
    documentTypeId?: number;
    prevLevelValue?: string;
  }): Observable<any[]> {
    return this.http.get<any[]>(
      `${this.IM}/getClassificationView`,
      { headers: this.authHeaders(), params: this.cleanParams(params) }
    );
  }

  getClassificationDocuments(params: {
    documentTypeId: number;
    filterPath: string;
    page: number;
    pageSize: number;
  }): Observable<{ count: number; docs: any[] }> {
    return this.http.get<any>(
      `${this.IM}/getClassificationDocuments`,
      { headers: this.authHeaders(), params: this.cleanParams(params) }
    ).pipe(
      map(res => ({
        count: res?.response?.numFound ?? 0,
        docs: res?.response?.docs ?? []
      }))
    );
  }

  // strips undefined/null values so HttpParams doesn't choke on them
  private cleanParams(params: Record<string, any>): Record<string, string> {
    const out: Record<string, string> = {};
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        out[k] = String(v);
      }
    });
    return out;
  }

  // ── DOCUMENT INFO ─────────────────────────────────────
  getDocumentInfo(documentId: number): Observable<any> {
    return this.http.get<any>(
      `${this.IM}/getDocumentInfo?documentId=${documentId}`,
      { headers: this.authHeaders() }
    );
  }

  getDocumentStream(documentId: number, action?: 'downloadDoc' | 'preview'): Observable<Blob> {
    return this.http.get(
      this.getDocumentStreamUrl(documentId, action),
      { headers: this.authHeaders(), responseType: 'blob' }
    );
  }

  getDashboardStats(): Observable<any> {
    return this.http.get<any>(`${this.IM}/getDashboardStats`, { headers: this.authHeaders() });
  }
  getDocumentBase64(documentId: number): Observable<any> {
    return this.http.get<any>(
      `${this.IM}/getDocumentBase64?documentId=${documentId}`,
      { headers: this.authHeaders() }
    );
  }

  addComment(
    documentId: number,
    recipientUserIds: string[],
    fromUserId: string,
    message: string
  ): Observable<any> {
    return this.http.post<any>(
      `${this.notification}/addComment`,
      {
        document_id: documentId,
        recipient_user_ids: recipientUserIds,
        from_user_id: fromUserId,
        message
      },
      { headers: this.authHeaders() }
    );
  }
  
  addWorkflowComment(
    documentId: number,
    recipientUserIds: string[],
    fromUserId: string,
    message: string
  ): Observable<string> {
    return this.http.post(
      `${this.notification}/addComment`,
      {
        document_id: documentId,
        recipient_user_ids: recipientUserIds,
        from_user_id: fromUserId,
        message
      },
      {
        headers: this.authHeaders(),
        responseType: 'text'
      }
    );
  }

  getDocumentById(documentId: number): Observable<any> {
  return this.getDocumentInfo(documentId).pipe(
    map(info => {
      const md = info?.metadata;
      return md && Object.keys(md).length ? md : null;
    })
  );
}

  getNotifications(): Observable<any> {
    return this.http.get<any>(
      `${this.notification}/getNotifications`,
      { headers: this.authHeaders() }
    );
  }
  updateNotification(notificationId: string, body: Record<string, any>): Observable<any> {
    return this.http.post<any>(
      `${this.notification}/updateNotification/${notificationId}`,
      body,
      { headers: this.authHeaders() }
    );
  }

  getReports(): Observable<ReportApiItem[]> {
    return this.http.get<ReportApiItem[]>(
      `${this.REPORTING}/listReports`,
      { headers: this.authHeaders() }
    );
  }

  getComments(documentId: number): Observable<any> {
    return this.http.get<any>(
      `${this.notification}/getComments/${documentId}`,
      { headers: this.authHeaders() }
    );
  }

  markNotificationRead(notificationId: string): Observable<any> {
    return this.http.put<any>(
      `${this.notification}/markRead`,
      { notification_id: notificationId },
      { headers: this.authHeaders() }
    );
  }

  markNotificationUnread(notificationId: string): Observable<any> {
    return this.http.put<any>(
      `${this.notification}/markUnread`,
      { notification_id: notificationId },
      { headers: this.authHeaders() }
    );
  }

  archiveNotification(notificationId: string): Observable<any> {
    return this.http.put<any>(
      `${this.notification}/archive`,
      { notification_id: notificationId },
      { headers: this.authHeaders() }
    );
  }

  restoreNotification(notificationId: string): Observable<any> {
    return this.http.put<any>(
      `${this.notification}/restore`,
      { notification_id: notificationId },
      { headers: this.authHeaders() }
    );
  }
// ── FEATURE CONFIGURATION ─────────────────────────────
  getFeature(): Observable<any> {
    return this.http.get<any>(
      `${this.CONFIG}/getFeature`,
      { headers: this.authHeaders() }
    );
  }
  // ── BRANDING ──────────────────────────────────────────
  getBranding(): Observable<any> {
    return this.http.get<any>(`${this.CONFIG}/getBranding`);
  }

  loadBranding(): Observable<BrandingModel> {
    return this.getBranding().pipe(
      map(res => {
        if (!res?.content) {
          return { logo: '', productname: '', colors: [] } as BrandingModel;
        }

        /*
      res = {
        "brandName":"APCSbranding",
        "content":"<branding><colors><color-app-card-bg>#ffffff</color-app-card-bg><color-app-card-border>#dbe0e5</color-app-card-border><color-main-toolbar-header-icon>#5b6b79</color-main-toolbar-header-icon><color-navigation-drawer-bg>#225276</color-navigation-drawer-bg><color-navigation-divider>#58c1e4</color-navigation-divider><color-navigation-head>#6ec1e4</color-navigation-head><color-navigation-items>#ffffff</color-navigation-items><color-reset-button-bg>#DBE0E5</color-reset-button-bg><color-reset-button-text>#000000</color-reset-button-text><color-search-button-bg>#5dc4dc</color-search-button-bg><color-search-button-text>#ffffff</color-search-button-text><color-workflow-button-bg>#f2f2f2</color-workflow-button-bg><color-workflow-button-bg-hover>#e0e0e0</color-workflow-button-bg-hover><color-workflow-button-text>#000000</color-workflow-button-text><color-dashboard-toppanel-icon-bg>#153a5e</color-dashboard-toppanel-icon-bg><color-dashboard-header>#003366</color-dashboard-header><color-dashboard-toppanel-sub-div-bg>#60a5fa</color-dashboard-toppanel-sub-div-bg><color-dashboard-toppanel-sub-div-inflight-bg>#203354</color-dashboard-toppanel-sub-div-inflight-bg><color-toolbar-header-bg>#225276</color-toolbar-header-bg><color-toolbar-font>#ffffff</color-toolbar-font><color-toolbar-body-bg>#ffffff</color-toolbar-body-bg><color-toolbar-border>#c9d4cb</color-toolbar-border><color-toolbar-body-font>#181D1F</color-toolbar-body-font><color-toolbar-row-divider>#cacaca</color-toolbar-row-divider><color-toolbar-header-icon>#ffffff</color-toolbar-header-icon><color-toolbar-button>#225276</color-toolbar-button><color-toolbar-rowHoverColor>#e3f2fd</color-toolbar-rowHoverColor><color-toolbar-body-sub-div-backround>#f7f7f7</color-toolbar-body-sub-div-backround><color-success-popup-bg>#ffffff</color-success-popup-bg><color-success-popup-font>#374151</color-success-popup-font><color-success-popup-close-bg>#203354</color-success-popup-close-bg><color-success-popup-close-font>#ffffff</color-success-popup-close-font><color-alert-popup-bg>#ffffff</color-alert-popup-bg><color-alert-header-font>#b91c1c</color-alert-header-font><color-alert-popup-font>#374151</color-alert-popup-font><color-alert-popup-ok-bg>#203354</color-alert-popup-ok-bg><color-alert-popup-ok-font>#ffffff</color-alert-popup-ok-font><color-alert-popup-close-bg>#b91c1c</color-alert-popup-close-bg><color-alert-popup-close-font>#ffffff</color-alert-popup-close-font><color-navigation-drawer-bg-new>#ffffff</color-navigation-drawer-bg-new><color-sidepanel-main-bg-new>#f4f6fa</color-sidepanel-main-bg-new></colors><productname>Everstore</productname><logo> data:image/png;base64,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</logo></branding>" 
        }

        */

        const xml = new DOMParser().parseFromString(res.content, 'text/xml');
        const clean = (s: string) => (s || '').replace(/\\n/g, '').replace(/\\t/g, '').trim();

        const productname = clean(
          xml.getElementsByTagName('productname')[0]?.textContent ||
          xml.getElementsByTagName('productname-im')[0]?.textContent || ''
        );
        const logo = clean(xml.getElementsByTagName('logo')[0]?.textContent || '').replace(/\s+/g, '');

        const colors: BrandingColor[] = [];
        Object.entries(this.parseBrandColors(xml)).forEach(([key, value]) => {
          colors.push({ cssVar: `--${key}`, value: clean(value) });
        });

        return {
          logo, productname, colors,
          favicon: this.parseFavicon(xml),
          languages: this.parseLanguages(xml)
        } as BrandingModel;
      }),
      tap(branding => {
        // Apply colors to the document root
        const brandColors: Record<string, string> = {};
        branding.colors.forEach(c => { brandColors[c.cssVar.replace(/^--/, '')] = c.value; });
        this.resetBrandColors();
        this.applyBrandColors(brandColors);

        // Update shared state so Sidebar / Topbar pick up the change
        if (branding.logo) {
          this.brandingLogo.set(branding.logo);
        }
        if (branding.productname) {
          this.brandingProductName.set(branding.productname);
        }
        this.applyBrandFavicon(branding.productname, branding.favicon);

        // Give the language list to the language switcher
        this.languageService.applyBranding(branding.languages ?? null);
      })
    );
  }

  /**
   * Reads brand colours from a branding XML document.
   * Preferred: <pp-im-color>{ basic: { color-primary: "#..", color-navigation-drawer-bg: ".." } }</pp-im-color>
   * (JSON-like; keys need not be quoted). Falls back to the legacy <colors> children.
   * Returns a map keyed without the leading "--", e.g. { 'color-primary': '#2f5ce0' }.
   */
  parseBrandColors(xml: Document): Record<string, string> {
    const { legacy, basic, advanced } = this.parseBrandConfig(xml);
    const colors: Record<string, string> = { ...legacy, ...basic };
    // Advanced overrides Basic (e.g. sidebar-bg-color beats color-navigation-drawer-bg).
    Object.entries(BRAND_ADVANCED_MAP).forEach(([group, keys]) => {
      Object.entries(keys).forEach(([jsonKey, cssKey]) => {
        const value = advanced[group]?.[jsonKey];
        if (value) colors[cssKey] = value;
      });
    });
    return colors;
  }

  /**
   * Splits a branding XML into its three colour layers:
   *  - legacy:   old <colors> children (css keys, e.g. 'color-toolbar-bg')
   *  - basic:    pp-im-color.basic (css keys, e.g. 'color-primary')
   *  - advanced: pp-im-color.advanced[group][jsonKey] (e.g. advanced.sidebar['sidebar-bg-color'])
   * The <pp-im-color> body is JSON-like: keys may be unquoted.
   */
  parseBrandConfig(xml: Document): BrandConfig {
    const legacy: Record<string, string> = {};
    Array.from(xml.getElementsByTagName('colors')[0]?.children ?? []).forEach((el: any) => {
      const value = (el.textContent || '').trim();
      if (value) legacy[el.tagName.replace(/_/g, '-')] = value;
    });

    let basic: Record<string, string> = {};
    let advanced: Record<string, Record<string, string>> = {};
    const raw = (xml.getElementsByTagName('pp-im-color')[0]?.textContent || '').trim();
    if (raw) {
      try {
        const json = raw
          .replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":')   // quote bare keys
          .replace(/,(\s*[}\]])/g, '$1');                          // drop trailing commas
        const parsed = JSON.parse(json);
        if (parsed?.basic && typeof parsed.basic === 'object') basic = parsed.basic;
        if (parsed?.advanced && typeof parsed.advanced === 'object') advanced = parsed.advanced;
      } catch (e) {
        console.warn('Invalid <pp-im-color> block in branding XML', e);
      }
    }
    return { legacy, basic, advanced };
  }

  /**
   * Applies brand colours to the document root. When a primary colour is given,
   * its hover / light / button variants are derived so the whole app follows it.
   */
  /** Every CSS variable written to <html> by applyBrandColors, so a branding switch can clear them. */
  private readonly appliedBrandVars = new Set<string>();

  /**
   * Removes all brand colours previously applied to the document root, returning the app to the
   * stylesheet defaults. Call before applying a different branding, otherwise colours the new
   * branding does not define would keep the previous branding's values.
   */
  resetBrandColors(): void {
    const root = document.documentElement.style;
    this.appliedBrandVars.forEach(name => root.removeProperty(name));
    this.appliedBrandVars.clear();
  }

  applyBrandColors(colors: Record<string, string>): void {
    const root = document.documentElement.style;
    const set = (name: string, value: string) => {
      root.setProperty(name, value);
      this.appliedBrandVars.add(name);
    };
    Object.entries(colors).forEach(([key, value]) => {
      if (!value) return;
      set(`--${key}`, value);
      if (key === 'color-primary') {
        const hover = `color-mix(in srgb, ${value} 82%, black)`;
        const light = `color-mix(in srgb, ${value} 10%, white)`;
        set('--color-primary-button-bg', value);
        set('--color-primary-button-hover', hover);
        set('--color-secondary-button-hover', light);
      }
    });
    // An explicit hover colour wins over the one derived from Primary. Many pages read
    // --color-primary-button-hover (via their own --color-primary-hover), so set both.
    const hoverOverride = colors['color-primary-hover'];
    if (hoverOverride) set('--color-primary-button-hover', hoverOverride);
  }

  /**
   * Replaces the browser-tab favicon with a letter badge: the first character
   * of the product name on a rounded square in the primary brand colour.
   * Call after branding colours have been applied to the document root.
   */
  /**
   * Reads the optional <favicon> block from a branding XML document.
   * Supports child elements (<title>, <bgColor>, <textColor>) and also a
   * JSON-like text body: { title: "Y", bgColor: "#ffffff", textColor: "#6b7280" }
   */
  /**
   * Reads the optional <language> block: JSON text like
   * {"default":"en","options":[{"code":"en","name":"English","flag":"🇬🇧"}, ...]}
   */
  parseLanguages(xml: Document): LanguageConfig | null {
    const text = (xml.getElementsByTagName('language')[0]?.textContent || '').trim();
    if (!text) return null;
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed?.options) ? (parsed as LanguageConfig) : null;
    } catch (e) {
      console.warn('Invalid <language> block in branding XML', e);
      return null;
    }
  }

  parseFavicon(xml: Document): BrandingFavicon | null {
    const node = xml.getElementsByTagName('favicon')[0];
    if (!node) return null;

    const out: BrandingFavicon = {};
    const set = (key: string, value: string) => {
      const v = (value || '').trim().replace(/^["']|["']$/g, '');
      if (!v) return;
      const k = key.trim().toLowerCase();
      if (k === 'title') out.title = v;
      else if (k === 'bgcolor') out.bgColor = v;
      else if (k === 'textcolor') out.textColor = v;
    };

    if (node.children.length) {
      Array.from(node.children).forEach(el => set(el.tagName, el.textContent || ''));
    } else {
      const text = node.textContent || '';
      for (const m of text.matchAll(/["']?(title|bgColor|textColor)["']?\s*:\s*["']([^"']*)["']/gi)) {
        set(m[1], m[2]);
      }
    }
    return out.title || out.bgColor || out.textColor ? out : null;
  }

  applyBrandFavicon(name?: string, custom?: BrandingFavicon | null): void {
    try {
      const brand = (name ?? this.brandingProductName() ?? '').trim();
      const letter = (Array.from(custom?.title?.trim() || brand)[0] ?? '').toUpperCase();
      if (!letter) return;

      // resolve any CSS colour (hex, rgb, var(...)) to rgb(...) via the browser
      const resolve = (value: string): [number, number, number] | null => {
        const probe = document.createElement('span');
        probe.style.color = value;
        if (!probe.style.color) return null;          // invalid colour string
        document.body.appendChild(probe);
        const rgb = getComputedStyle(probe).color;
        probe.remove();
        const n = rgb.match(/\d+(\.\d+)?/g)?.map(Number);
        return n && n.length >= 3 ? [n[0], n[1], n[2]] : null;
      };

      // background: <favicon> bgColor, else the primary brand colour
      const bg = (custom?.bgColor && resolve(custom.bgColor))
        || resolve('var(--color-primary, #2f5ce0)')
        || [47, 92, 224];
      const [r, g, b] = bg;

      // letter: <favicon> textColor, else auto white/dark for contrast
      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const letterColor = custom?.textColor && resolve(custom.textColor)
        ? custom.textColor
        : (luminance > 0.7 ? '#1f2937' : '#ffffff');

      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.beginPath();
      ctx.roundRect(0, 0, size, size, 14);
      ctx.fill();

      ctx.fillStyle = letterColor;
      ctx.font = '700 40px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, size / 2, size / 2 + 2);

      let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.type = 'image/png';
      link.href = canvas.toDataURL('image/png');
      try { localStorage.setItem('brand-favicon', link.href); } catch { /* ignore */ }
    } catch {
      // favicon is cosmetic: keep the default one on any failure
    }
  }

  // ── PRIVATE ───────────────────────────────────────────
  private authHeaders(): HttpHeaders {
    return new HttpHeaders({ 'Authorization': `Bearer ${this.getToken()}` });
  }

  // ── SMART SEARCH QUERY GENERATOR ─────────────────────
  getSmartSearchQuery(userContent: string): Observable<any> {
    return this.http.post<any>(
      `${this.IM}/nlr2Solr`,
      { query: this.cleanSmartSearchText(userContent) },
      { headers: this.authHeaders() }
    );
  }
    private cleanSmartSearchText(text: string): string {
    return text
      .replace(/\s*[\u2705\u2611\u2713\u2714\u221A\uE000-\uF8FF\uFFFD]\uFE0F?\s*/g, ': ')
      .replace(/^: |: $/g, '')
      .trim();
  }

getGroqSmartSearchConditions(
  userContent: string
): Observable<{ conditions: GroqSearchConditions; q: string }> {

  const today = new Date();

  const formatDate = (date: Date): string =>
    `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;

  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);

  const todayYmd = formatDate(today);
  const weekAgoYmd = formatDate(weekAgo);

  const todayDisplay =
    `${String(today.getDate()).padStart(2, '0')}/` +
    `${String(today.getMonth() + 1).padStart(2, '0')}/` +
    `${today.getFullYear()}`;

  // 1. Get document types from the existing API.
  return this.getDocumentTypes().pipe(

    switchMap((documentTypes: DocumentType[]) => {

      // 2. Retrieve metadata fields for each document type.
      const metadataCalls = documentTypes.map(dt =>
        this.getMetaDataTypes(String(dt.id)).pipe(
          map(fields => ({
            documentType: dt,
            fields: fields || []
          }))
        )
      );

      return forkJoin(metadataCalls).pipe(
        map(metadataResults => ({
          documentTypes,
          metadataResults
        }))
      );

    }),

    switchMap(({ documentTypes, metadataResults }) => {

      // 3. Build document type information for backend prompt placeholders.
      const documentTypesText = documentTypes
        .map(dt => `${dt.id} — ${dt.name.replace(/_/g, ' ')}`)
        .join('\n');

      // 4. Build document type examples.
      const documentTypeExamples = documentTypes
        .map(dt => {

          const displayName = dt.name.replace(/_/g, ' ');

          const exampleConditions: GroqSearchConditions = {
            document_type: String(dt.id),
            filed_by: null,
            filename: null,
            file_type: null,
            document_id: null,
            content: null,
            content_in: null,
            date_from: null,
            date_to: null,
            start: 0,
            rows: 10,
            sort: 'Y_FILED_DATE desc',
            ai_indexed: null,
          };

          return (
            `User: find ${displayName} documents\n` +
            `Output:\n${JSON.stringify(exampleConditions)}`
          );

        })
        .join('\n\n');

      // 5. Prepare the request expected by the Java backend.
      // Do not send the system prompt from Angular.
      const body = {
        messages: [
          {
            role: 'user',
            content: userContent
          }
        ],
        promptContext: {
          todayDisplay,
          todayYmd,
          weekAgoYmd,
          documentTypesText,
          documentTypeExamples
        }
      };

      console.log('[Groq] Sending smart search request:', body);

      // 6. Call the backend.
      return this.http.post<any>(
        `${this.GROQ}/smart-search`,
        body,
        { headers: this.authHeaders() }
      ).pipe(

        // 7. Extract Groq's response.
        map(response => {

          const content = response?.choices?.[0]?.message?.content;

          if (typeof content !== 'string' || !content.trim()) {
            throw new Error('Groq returned an empty response.');
          }

          let conditions: GroqSearchConditions;

          try {

            conditions = JSON.parse(content) as GroqSearchConditions;

            conditions.document_type = conditions.document_type ?? null;
            conditions.filed_by = conditions.filed_by ?? null;
            conditions.filename = conditions.filename ?? null;
            conditions.file_type = conditions.file_type ?? null;
            conditions.document_id = conditions.document_id ?? null;
            conditions.ai_indexed = conditions.ai_indexed ?? null;
            conditions.content = conditions.content ?? null;
            conditions.content_in = conditions.content_in ?? null;
            conditions.date_from = conditions.date_from ?? null;
            conditions.date_to = conditions.date_to ?? null;

          } catch {
            throw new Error('Groq did not return valid JSON conditions.');
          }

          // 8. Validate the response structure.
          const requiredFields: (keyof GroqSearchConditions)[] = [
            'document_type',
            'filed_by',
            'filename',
            'file_type',
            'document_id',
            'ai_indexed',
            'content',
            'content_in',
            'date_from',
            'date_to',
            'start',
            'rows',
            'sort'
          ];

          for (const field of requiredFields) {
            if (!(field in conditions)) {
              throw new Error(
                `Groq response is missing the "${field}" field.`
              );
            }
          }

          conditions.start = Number(conditions.start);
          conditions.rows = Number(conditions.rows);

          if (
            !Number.isInteger(conditions.start) ||
            conditions.start < 0 ||
            !Number.isInteger(conditions.rows) ||
            conditions.rows < 1 ||
            typeof conditions.sort !== 'string'
          ) {
            throw new Error(
              'Groq returned invalid pagination or sorting values.'
            );
          }

          return conditions;

        }),

        // 9. Generate the Solr query using your existing method.
        map(conditions => {

          const q = this.buildGroqSolrQuery(
            conditions,
            documentTypes,
            metadataResults,
            userContent
          );

          console.log('[Groq] Extracted conditions:', conditions);
          console.log('[Groq] Generated Solr query:', q);

          return {
            conditions,
            q
          };

        })

      );

    })

  );
}



private buildGroqSolrQuery(
  conditions: GroqSearchConditions,
  documentTypes: DocumentType[],
  metadataResults: {
    documentType: DocumentType;
    fields: MetaDataType[];
  }[],
  userContent: string
): string {
  const clauses: string[] = [];
  const normalizeLabel = (value: string): string =>
    value
      .trim()
      .toLowerCase()
      .replace(/[_-]/g, ' ')
      .replace(/\s+/g, ' ');
  const escapeSolr = (value: string): string =>
    value.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1');
// Match metadata labels dynamically using the actual API metadata schema.

// =====================================================
// DYNAMIC METADATA LABEL DETECTION
// =====================================================

const normalizeSearchText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[_/-]/g, ' ')
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Remove common search instructions before matching the label.
const searchableQuery = normalizeSearchText(userContent)
  .replace(
    /^(find|show|get|search|display|list|retrieve)\s+/i,
    ''
  )
  .replace(
    /^(all\s+)?(the\s+)?(documents|document|records|record|files|file)\s+(with|containing|having|where)\s+/i,
    ''
  )
  .trim();

// Load all metadata fields from the metadata API.
// Do not exclude Barcode or BoxId.
const availableMetadataFields = metadataResults.flatMap(result =>
  (result.fields || [])
    .filter(field => field.fieldName && field.fieldLabel)
    .map(field => ({
      fieldName: field.fieldName,
      fieldLabel: field.fieldLabel,
      documentTypeId: result.documentType.id
    }))
);

// Find metadata labels at the beginning of the remaining search text.
const matchingMetadataLabels = availableMetadataFields
  .map(field => ({
    ...field,
    normalizedLabel: normalizeSearchText(field.fieldLabel)
  }))
  .filter(field =>
    field.normalizedLabel &&
    searchableQuery.startsWith(field.normalizedLabel + ' ')
  )
  .sort(
    (a, b) =>
      b.normalizedLabel.length - a.normalizedLabel.length
  );

let detectedMetadataValue: string | null = null;
let detectedMetadataLabel: string | null = null;
let detectedMetadataFields: string[] = [];

if (matchingMetadataLabels.length > 0) {
  const matchedLabel = matchingMetadataLabels[0];

  detectedMetadataLabel = matchedLabel.normalizedLabel;

  detectedMetadataValue = searchableQuery
    .substring(matchedLabel.normalizedLabel.length)
    .trim();

  detectedMetadataFields = [
    ...new Set(
      matchingMetadataLabels
        .filter(field =>
          field.normalizedLabel === matchedLabel.normalizedLabel
        )
        .map(field => field.fieldName)
    )
  ];
}

console.log('[Groq] Original search:', userContent);
console.log('[Groq] Normalized search:', searchableQuery);
console.log('[Groq] Detected metadata label:', detectedMetadataLabel);
console.log('[Groq] Detected metadata value:', detectedMetadataValue);
console.log('[Groq] Detected metadata fields:', detectedMetadataFields);

  // Document type: match the real document type returned by the API.

    // Document type: match against the real API document types.
    if (conditions.document_type?.trim()) {
      const normalizeType = (value: string): string =>
        value
          .replace(/[_-]/g, ' ')
          .replace(/[^\w\s]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase()
          .replace(/\b([a-z]+)s\b/g, '$1');

      const requestedType = normalizeType(conditions.document_type);

      // Match either the API ID or the display name.
      let matchedType = documentTypes.find(
        dt =>
          normalizeType(String(dt.id)) === requestedType ||
          normalizeType(dt.name) === requestedType
      );

      // If there is no exact match, allow a unique partial match.
      if (!matchedType) {
        const candidates = documentTypes.filter(dt => {
          const actualType = normalizeType(dt.name);

          return (
            actualType.includes(requestedType) ||
            requestedType.includes(actualType)
          );
        });

        if (candidates.length === 1) {
          matchedType = candidates[0];
        } else if (candidates.length > 1) {
          throw new Error(
            `Document type "${conditions.document_type}" is ambiguous. ` +
            `Matching types: ${candidates.map(dt => dt.name).join(', ')}`
          );
        }
      }

    if (!matchedType) {
      console.warn(
        `[Groq] No matching document type found for "${conditions.document_type}".`
      );

      // Return a valid query that should match no documents.
      return 'Y_METADATA_FORM:__NO_MATCHING_DOCUMENT_TYPE__';
    }

      clauses.push(`Y_METADATA_FORM:${matchedType.id}`);
    }


  // Filed by
  if (conditions.filed_by?.trim()) {
    clauses.push(
      `Y_FILED_BY:${escapeSolr(conditions.filed_by.trim().toLowerCase())}`
    );
  }
  // Document ID
  if (conditions.document_id?.trim()) {
    clauses.push(
      `Y_DOCUMENT_ID:${escapeSolr(conditions.document_id.trim())}`
    );
  }

  // AI Indexed
  if (conditions.ai_indexed !== null && conditions.ai_indexed !== undefined) {
    clauses.push(
      `Y_AIINDEX:${conditions.ai_indexed ? 'true' : 'false'}`
    );
  }
  // Exact filename value
  if (conditions.filename?.trim()) {
    const filename = escapeSolr(conditions.filename.trim());
    clauses.push(`Y_FILENAME:"${filename}"`);
  }
// File type / extension
if (conditions.file_type?.trim()) {
  const extension = conditions.file_type
    .trim()
    .toLowerCase()
    .replace(/^\./, '');

  clauses.push(`Y_FILENAME:*.${escapeSolr(extension)}`);
}
  // Full-text content
  
// =====================================================
// METADATA + FULL TEXT SEARCH
// =====================================================

// Prefer the metadata value detected directly from the
// original user query. Otherwise use Groq's extracted content.
const contentValue =
  detectedMetadataValue ||
  conditions.content?.trim() ||
  null;

if (contentValue) {

  const searchValue = contentValue.trim();

  // Find metadata fields matching Groq's content_in label
  // when the original query did not identify a label.
  let metadataFieldNames = [...detectedMetadataFields];

  if (
    metadataFieldNames.length === 0 &&
    conditions.content_in?.trim() &&
    normalizeSearchText(conditions.content_in) !== 'text'
  ) {
    const requestedLabel = normalizeSearchText(
      conditions.content_in
    );

    metadataFieldNames = [
      ...new Set(
        availableMetadataFields
          .filter(field =>
            normalizeSearchText(field.fieldLabel) === requestedLabel
          )
          .map(field => field.fieldName)
      )
    ];
  }

  const searchClauses: string[] = [];

  // Search the actual metadata fields.
  if (metadataFieldNames.length > 0) {

    const escapedMetadataValue = escapeSolr(searchValue)
      .replace(/ /g, '\\ ');

    const metadataConditions = metadataFieldNames.map(
      fieldName =>
        `${fieldName}:*${escapedMetadataValue}*`
    );

    searchClauses.push(...metadataConditions);
  }

  // Also search the document content.
  // Match each meaningful token, following the existing
  // buildFullTextClause() approach used elsewhere in this service.
  const contentTokens = searchValue
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  if (contentTokens.length > 0) {
    const fullTextConditions = contentTokens.map(token =>
      `Y_FULLTEXT:*${escapeSolr(token)}*`
    );

    searchClauses.push(
      `(${fullTextConditions.join(' AND ')})`
    );
  }

  // Combine metadata and full-text matches with OR.
  if (searchClauses.length > 0) {
    clauses.push(
      `(${searchClauses.join(' OR ')})`
    );
  }

  console.log('[Groq] Content value used:', searchValue);
  console.log('[Groq] Metadata fields used:', metadataFieldNames);
  console.log('[Groq] Combined metadata/full-text clauses:', searchClauses);
}


  // Filed date range
  if (conditions.date_from && conditions.date_to) {
    clauses.push(
      `Y_FILED_DATE:[${conditions.date_from} TO ${conditions.date_to}]`
    );
  } else if (conditions.date_from) {
    clauses.push(
      `Y_FILED_DATE:[${conditions.date_from} TO 99991231235959]`
    );
  } else if (conditions.date_to) {
    clauses.push(
      `Y_FILED_DATE:[00000101000000 TO ${conditions.date_to}]`
    );
  }

  if (clauses.length === 0) {
  throw new Error(
    'Groq did not extract any search conditions. Check the original query and Groq response.'
  );
}

return clauses.join(' AND ');
}


  parsePdfWithOcr(file: File, filetype: string = 'PDF'): Observable<any> {
    const formData = new FormData();
    formData.append('apikey', 'K85271972488957');
    formData.append('file', file, file.name);
    formData.append('language', 'eng');
    formData.append('filetype', filetype);
    formData.append('isOverlayRequired', 'false');
    formData.append('isTable', 'true');
    formData.append('OCREngine', '2');

    return this.http.post<any>('https://api.ocr.space/parse/image', formData);
  }

  parseMetadataWithAI(pdfText: string, metadataSchema: string): Observable<any> {

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': this.qroq_token
    };

    const body = {
      model: this.groq_model,
      messages: [
        {
          role: 'system',
          content: `
            You are an intelligent document classification and metadata extraction engine.
            Your task is to analyze the document text and determine the correct document type from the available document types and fields provided below.

            IMPORTANT RULES:
            1. Determine the document type based ONLY on the document content.
            2. Return exactly ONE document type.
            3. The documentTypeId MUST be the numeric "id" value from the supplied document types — NOT the name.
            4. The documentTypeName MUST exactly match the corresponding document type name.
            5. Extract ONLY fields belonging to the selected document type.
            6. Use the exact fieldName provided in the metadata schema.
            7. If a field cannot be found, return null.
            8. Never invent or guess a value.
            9. For select fields, return a value only when it exactly matches one of the provided options.
            10. Do not return fields belonging to another document type.
            11. Return ONLY valid JSON.
            12. Do not use markdown.
            13. Do not add explanations.

            You MUST return exactly this structure:
            {
              "documentTypeId": 3,
              "documentTypeName": "Scan On Demand",
              "fields": { "fieldName": "value" }
            }

          Note: documentTypeId above (3) is just a placeholder to show it must be a NUMBER matching one of the supplied "id" values — always look up the real id from the schema.
        `
        },
        {
          role: 'user',
          content: `
      ========== AVAILABLE METADATA SCHEMA ==========
      ${metadataSchema}
      ========== DOCUMENT TEXT ==========
      ${pdfText}
      ================================================

      Analyze the document. First determine the correct document type.
      Then extract the metadata fields belonging to that document type.
      Return the required JSON structure exactly.
      `
        }
      ],
      temperature: 0,
      response_format: { type: 'json_object' }
    };

    return this.http.post<any>('https://api.groq.com/openai/v1/chat/completions', body, { headers });
  }

  getTenantName(): Observable<string> {
    return this.http
      .get<MenuControlItem[]>(
        `${this.IM}/getMenuControl`,
        { headers: this.authHeaders() }
      )
      .pipe(
        map(items =>
          items.find(item => typeof item.tenant === 'string')?.tenant?.trim() ?? ''
        )
      );
  }
  // One getUserSettings call is shared by everything that needs it (sidebar
  // menu, tenant, roles for Settings, ...). The cache is tied to the auth
  // token, so a different login never sees the previous user's settings.
  private userSettingsCache?: { token: string | null; request$: Observable<any> };

  getUserSettings(): Observable<any> {
    const token = this.getToken();

    if (!this.userSettingsCache || this.userSettingsCache.token !== token) {
      const request$ = this.http
        .get<any>(`${this.USER}/getUserSettings`, { headers: this.authHeaders() })
        .pipe(shareReplay({ bufferSize: 1, refCount: false }));

      this.userSettingsCache = { token, request$ };
    }

    return this.userSettingsCache.request$;
  }

  // Call on logout so the next login always loads fresh settings.
  clearUserSettingsCache(): void {
    this.userSettingsCache = undefined;
  }

  logDocumentRead(documentId: number): Observable<Blob> {
  return this.http.get(`${this.IM}/getDocumentStreamV2`, {
    params: { documentId, logRead: true },
    headers: this.authHeaders().set('Range', 'bytes=0-0'),
    responseType: 'blob'
  });
				}

  // ==================================================
// EVERSTORE USER CACHE
// ==================================================

setUserCache(key: string, value: any): Observable<any> {
  return this.http.post(
    this.USER_CACHE,
    {
      key,
      value: typeof value === 'string'
        ? value
        : JSON.stringify(value)
    },
    { headers: this.authHeaders() }
  );
}

getUserCache(key: string): Observable<any> {
  return this.http.get(
    this.USER_CACHE,
    {
      headers: this.authHeaders(),
      params: { key }
    }
  );
}

userCacheExists(key: string): Observable<any> {
  return this.http.get(
    `${this.USER_CACHE}/exists`,
    {
      headers: this.authHeaders(),
      params: { key }
    }
  );
}

removeUserCache(key: string): Observable<any> {
  return this.http.post(
    `${this.USER_CACHE}/remove`,
    null,
    {
      headers: this.authHeaders(),
      params: { key }
    }
  );
}

clearUserCache(): Observable<any> {
  return this.http.post(
    `${this.USER_CACHE}/clear`,
    null,
    { headers: this.authHeaders() }
  );
}      

// ============================================================
// WORKFLOW GROUP MANAGEMENT
// ============================================================

createWorkflowGroup(request: {
  groupName: string;
  description: string;
}): Observable<any> {
  return this.http.post<any>(
    this.WORKFLOW_GROUP,
    request,
    { headers: this.authHeaders() }
  );
}

addWorkflowGroupUser(
  groupId: string,
  userId: string
): Observable<void> {
  return this.http.post<void>(
    `${this.WORKFLOW_GROUP}/${encodeURIComponent(groupId)}/user/${encodeURIComponent(userId)}`,
    null,
    { headers: this.authHeaders() }
  );
}

removeWorkflowGroupUser(
  groupId: string,
  userId: string
): Observable<void> {
  return this.http.delete<void>(
    `${this.WORKFLOW_GROUP}/${encodeURIComponent(groupId)}/user/${encodeURIComponent(userId)}`,
    { headers: this.authHeaders() }
  );
}

getWorkflowGroupUsers(groupId: string): Observable<string[]> {
  return this.http.get<string[]>(
    `${this.WORKFLOW_GROUP}/${encodeURIComponent(groupId)}/users`,
    { headers: this.authHeaders() }
  );
}

deleteWorkflowGroup(groupId: string): Observable<void> {
  return this.http.delete<void>(
    `${this.WORKFLOW_GROUP}/${encodeURIComponent(groupId)}`,
    { headers: this.authHeaders() }
  );
}

getAllWorkflowGroups(): Observable<any[]> {
  return this.http.get<any[]>(
    this.WORKFLOW_GROUP,
    { headers: this.authHeaders() }
  );
}
getDocumentVersions(documentId: number): Observable<DocumentVersion[]> {
  return this.http.get<DocumentVersion[]>(
    `${this.IM}/getDocumentVersions`,
    {
      headers: this.authHeaders(),
      params: {
        docId: String(documentId)
      }
    }
  );
}
injestNewVersion(formData: FormData) {
  return this.http.post(
    `${this.IM}/injest_new_version`,
    formData,
    { headers: this.authHeaders() }
  );
}
}
