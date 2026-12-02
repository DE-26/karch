import { Injectable, signal, inject } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { map, catchError, tap, finalize, shareReplay } from 'rxjs/operators';

import { StoredDocument, DynamicField } from '../../models/document.model';
import { CoreApiService ,DocumentType } from '../CoreApiService/core-api-service';
import { HttpEvent } from '@angular/common/http';
import { DynamicFieldsService } from '../DynamicFieldsService/dynamic-fields.service';



@Injectable({
  providedIn: 'root'
})
export class DocumentService {

  private readonly coreApi = inject(CoreApiService);
  

  private readonly documents = signal<StoredDocument[]>([]);
  private fileStore = new Map<string, File>();

  readonly docTypes = signal<DocumentType[]>([]);
  // private fieldsCache = new Map<number, DynamicField[]>();
  // private fieldsInFlight = new Map<number, Observable<DynamicField[]>>();
  private fieldsCache = new Map<number | string, DynamicField[]>();
  private fieldsInFlight = new Map<number | string, Observable<DynamicField[]>>();

    /** call after metadata / reference data changes so the Filing page rebuilds its fields */
  clearFieldsCache(): void {
    this.fieldsCache.clear();
    this.fieldsInFlight.clear();
  }

  // ==========================================================
  // Document Types + Dynamic Fields (from rule engine)
  // ==========================================================

  loadDocumentTypes(): Observable<DocumentType[]> {
    return this.coreApi.getDocumentTypes().pipe(
      tap(types => this.docTypes.set(types))
    );
  }

  // True if the user has START_WORKFLOW on this document type
canStartWorkflow(documentTypeId: number | string | null | undefined): boolean {
  if (documentTypeId === null || documentTypeId === undefined || documentTypeId === '') {
    return false;
  }
  const type = this.docTypes().find(t => String(t.id) === String(documentTypeId));
  if (!type) {
    return false;
  }
  return String(type.permissions ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .includes('START_WORKFLOW');
}

private readonly dynamicFieldsSvc = inject(DynamicFieldsService);

// loadFieldsForType(documentTypeId: number): Observable<DynamicField[]> {
loadFieldsForType(documentTypeId: number | string): Observable<DynamicField[]> {
				  if (this.fieldsCache.has(documentTypeId)) {
					return of(this.fieldsCache.get(documentTypeId)!);
				  }

				  const inFlight = this.fieldsInFlight.get(documentTypeId);
				  if (inFlight) {
					return inFlight;
				  }

				  const payloadData = {
					rule: 'IMMetadata',
					data: {
					  Document_Type: documentTypeId,
					  User: ''
					}
				  };

				  const request = forkJoin({
					
					rule: this.coreApi.evaluateRule(payloadData).pipe(
					  catchError(() => of(null))
					),

					// Settings (main source)
					meta: this.coreApi
					  .getMetaDataTypes(String(documentTypeId))
					  .pipe(
						catchError(() => of([]))
					  )
				  }).pipe(
					map(({ rule, meta }) => {

      console.log('========== AI/RULE DEBUG ==========');
      console.log('Document Type ID:', documentTypeId);
      console.log('Rule response:', rule);
      console.log('Rule root:', rule?.root);
      console.log('Root type:', typeof rule?.root);
      console.log('===================================');

          

            let parsedRules: any[] = [];

      // The rule engine decides first. Only a successful response with a real field list is used.
      // "Unsupported_Document_Type", success:false, an error or bad JSON all mean
      // parsedRules stays [] and our own Settings logic is used.
      if (rule?.success !== false && rule?.root && rule.root !== 'Unsupported_Document_Type') {
        try {
          const parsed = typeof rule.root === 'string' ? JSON.parse(rule.root) : rule.root;
          parsedRules = Array.isArray(parsed) ? parsed : [];
        } catch {
          console.error(
            `Invalid rule response for document type ${documentTypeId}:`,
            rule.root
          );
          parsedRules = [];
        }
      } else {
        console.warn(
          `No usable IMMetadata rule for document type ${documentTypeId}, using Settings`
        );
      }

      					  // Settings first, rule engine only as fallback
			const fields = this.dynamicFieldsSvc.buildFields(meta ?? [], parsedRules);

      this.fieldsCache.set(documentTypeId, fields);

      return fields;
    }),
    finalize(() => this.fieldsInFlight.delete(documentTypeId)),
    shareReplay({ bufferSize: 1, refCount: false })
  );

  this.fieldsInFlight.set(documentTypeId, request);
  return request;
}
  // ==========================================================
  // File Store
  // ==========================================================

  storeFile(id: string, file: File): void {
    this.fileStore.set(id, file);
  }

  getFile(id: string): File | undefined {
    return this.fileStore.get(id);
  }
  getFileBlob(id: string): Blob | null {
    return this.fileStore.get(id) ?? null; // whatever your internal Map is called
  }

  removeFile(id: string): void {
    this.fileStore.delete(id);
  }

  getPreviewUrl(id: string): string | null {
    const file = this.getFile(id);
    if (!file) {
      return null;
    }
    return URL.createObjectURL(file);
  }

  getDocuments(): StoredDocument[] {
    return this.documents();
  }

  getPendingDocuments(): StoredDocument[] {
    return this.documents().filter(d => d.status === 'Pending');
  }

  addDocuments(docs: StoredDocument[]): void {
    this.documents.update(current => [...docs, ...current]);
  }

  removeDocument(id: string): void {
    this.documents.update(current => current.filter(d => d.id !== id));
    this.removeFile(id);
  }

  updateDocument(doc: StoredDocument): void {
    this.pendingDocuments.update(docs =>
      docs.map(d => d.id === doc.id ? doc : d)
    );
  }


 fileDocument(doc: StoredDocument): Observable<HttpEvent<any>> {
  const storedFile = this.getFile(doc.id);

  if (storedFile) {
    return new Observable(subscriber => {
      this.fileToBase64(storedFile).then(base64File => {
        const payload = {
          base64File,
          fileName: doc.name,
          fileSuffix: this.getFileSuffix(doc.name),
          classifyType: doc.documentTypeId!,
          fileCreateDate: new Date().toISOString().replace('T', ' ').substring(0, 19),
          metadata: doc.fieldValues
        };

        this.coreApi.ingestDocument(payload).subscribe(subscriber);
      }).catch(err => subscriber.error(err));
    });
  }

  // Pending document may already exist in blobCache
  const cachedBlob = this.blobCache.get(doc.id);

  if (cachedBlob) {
    const file = new File(
      [cachedBlob],
      doc.name,
      { type: cachedBlob.type || 'application/octet-stream' }
    );

    return new Observable(subscriber => {
      this.fileToBase64(file).then(base64File => {
        const payload = {
          base64File,
          fileName: doc.name,
          fileSuffix: this.getFileSuffix(doc.name),
          classifyType: doc.documentTypeId!,
          fileCreateDate: new Date().toISOString().replace('T', ' ').substring(0, 19),
          metadata: doc.fieldValues
        };

        this.coreApi.ingestDocument(payload).subscribe(subscriber);
      }).catch(err => subscriber.error(err));
    });
  }

  throw new Error('File not found in memory — cannot file this document.');
}

private fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.split(',')[1]); // strip data: prefix
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

private getFileSuffix(filename: string): string {
  const parts = filename.split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

  markAsFiled(id: string): void {
    this.documents.update(current =>
      current.map(d => d.id === id ? { ...d, status: 'Filed' as const } : d)
    );
  }

  getDocument(id: string): StoredDocument | undefined {
    return this.documents().find(d => d.id === id);
  }

  clear(): void {
    this.documents.set([]);
    this.fileStore.clear();
  }

  // ==========================================================
  // Notes — only works once doc has a real serverDocumentId
  // ==========================================================

  addNote(serverDocumentId: number, note: string): Observable<any> {
    return this.coreApi.addnote(serverDocumentId, note);
  }
  
  private readonly blobCache = new Map<string, Blob>();
private readonly objectUrlCache = new Map<string, string>();

readonly pendingDocuments = signal<StoredDocument[]>([]);

loadPendingDocuments(): Observable<StoredDocument[]> {
  return this.coreApi.listPending().pipe(
    map(raw => raw.map(r => ({
      id: r.id,
      name: r.fileName,
      size: 0,
      sizeText: '0 B',
      uploadedAt: new Date(r.creationTime),
      documentTypeId: undefined,
      documentType: '',
      fieldValues: {},
      notes: [],
      openQueue: false,
      status: 'Pending'
    } as StoredDocument))),
    map(docs => docs.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())),
    tap(docs => this.pendingDocuments.set(docs))
  );
}

getPendingDocumentsForFiling(): StoredDocument[] {
  return this.pendingDocuments();
}

// fetches once per id, caches the Blob after
ensureBlobLoaded(id: string): Observable<Blob> {
  const cached = this.blobCache.get(id);
  if (cached) {
    return of(cached);
  }
  return this.coreApi.getPendingDocumentStream(id).pipe(
    tap(blob => this.blobCache.set(id, blob))
  );
}

// sync read — used by mammoth/xlsx/tesseract/aiIndex call sites, only valid AFTER ensureBlobLoaded resolved
getFileBlobForFiling(id: string): Blob | null {
  return this.blobCache.get(id) ?? null;
}

getPreviewUrlForFiling(id: string): string | null {
  const cachedUrl = this.objectUrlCache.get(id);
  if (cachedUrl) {
    return cachedUrl;
  }
  const blob = this.blobCache.get(id);
  if (!blob) {
    return null;
  }
  const url = URL.createObjectURL(blob);
  this.objectUrlCache.set(id, url);
  return url;
}

// Streaming URL for PDFs — handed straight to the PDF viewer so PDF.js can
// request byte ranges from the backend (page 1 renders immediately, the
// rest loads progressively). Deliberately bypasses ensureBlobLoaded/blobCache;
// no full-document download happens here.
getPdfStreamUrlForFiling(id: string): string {
  return this.coreApi.getPendingDocumentStreamUrl(id);
}




removeDocumentForFiling(id: string): void {
  const url = this.objectUrlCache.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    this.objectUrlCache.delete(id);
  }
  this.blobCache.delete(id);
  this.pendingDocuments.update(docs => docs.filter(d => d.id !== id));
}



}
