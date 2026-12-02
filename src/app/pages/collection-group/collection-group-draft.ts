import { Injectable } from '@angular/core';
import type { VirtualCollectionSaveRequest } from '../../../service/CollectionService/collection-admin.service';

export interface CollectionGroupDraft {
  collectionId: number | null;
  isNew: boolean;
  body: VirtualCollectionSaveRequest;
  savedSnapshot: string | null;
}

@Injectable({ providedIn: 'root' })
export class CollectionGroupDraftStore {
  private draft: CollectionGroupDraft | null = null;

  set(draft: CollectionGroupDraft): void {
    this.draft = draft;
  }

  take(): CollectionGroupDraft | null {
    const draft = this.draft;
    this.draft = null;
    return draft;
  }

  clear(): void {
    this.draft = null;
  }
}

export function isCollectionGroupDraft(value: unknown): value is CollectionGroupDraft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Record<string, unknown>;
  const body = draft['body'];
  if (typeof body !== 'object' || body === null) return false;

  const collection = body as Record<string, unknown>;
  const nodes = collection['nodes'];
  return typeof draft['isNew'] === 'boolean'
    && (draft['isNew']
      ? draft['collectionId'] === null
      : typeof draft['collectionId'] === 'number')
    && (typeof draft['savedSnapshot'] === 'string' || draft['savedSnapshot'] === null)
    && typeof collection['name'] === 'string'
    && typeof collection['description'] === 'string'
    && typeof collection['solrQuery'] === 'string'
    && typeof collection['active'] === 'boolean'
    && typeof collection['sortOrder'] === 'number'
    && Array.isArray(nodes)
    && nodes.every(node => {
      if (typeof node !== 'object' || node === null) return false;
      const candidate = node as Record<string, unknown>;
      return typeof candidate['name'] === 'string'
        && (candidate['nodeType'] === 'GROUP' || candidate['nodeType'] === 'DOCUMENTS')
        && typeof candidate['solrQuery'] === 'string'
        && typeof candidate['sortOrder'] === 'number'
        && typeof candidate['active'] === 'boolean'
        && (candidate['groupField'] === undefined || typeof candidate['groupField'] === 'string');
    });
}
