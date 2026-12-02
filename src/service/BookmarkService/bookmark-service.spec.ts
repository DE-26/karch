import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MentionService } from '../MentionService/mention-service';

import { BookmarkService } from './bookmark-service';

describe('BookmarkService', () => {
  let service: BookmarkService;
  const username = signal('alice@example.com');

  beforeEach(() => {
    username.set('alice@example.com');
    localStorage.removeItem('collection_alice@example.com');
    localStorage.removeItem('collection_bob@example.com');
    localStorage.removeItem('bookmarks:alice@example.com');
    TestBed.configureTestingModule({
      providers: [{ provide: MentionService, useValue: { currentUserName: username.asReadonly() } }]
    });
    service = TestBed.inject(BookmarkService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('migrates legacy bookmarks into the default Bookmark collection', () => {
    const legacyBookmark = { id: 'doc-1', fileName: 'report.pdf', createdAt: '2026-01-01' };
    localStorage.setItem('bookmarks:alice@example.com', JSON.stringify([legacyBookmark]));

    service.reload();

    expect(service.documentsIn('Bookmark')).toEqual([legacyBookmark]);
    expect(localStorage.getItem('bookmarks:alice@example.com')).toBeNull();
    expect(JSON.parse(localStorage.getItem('collection_alice@example.com') || '[]')[0].name).toBe('Bookmark');
  });

  it('persists folders, subfolders, and documents per username', () => {
    service.reload();
    service.createFolder('Projects');
    service.createSubfolder('Projects', 'Annual reports');
    service.addToCollection({ id: 'doc-2', fileName: 'annual.pdf' }, 'Projects', 'Annual reports');

    service.reload();
    expect(service.documentsIn('Projects', 'Annual reports').map(document => document.id)).toEqual(['doc-2']);

    username.set('bob@example.com');
    service.reload();
    expect(service.collections().map(folder => folder.name)).toEqual(['Bookmark']);
  });

  it('renames bookmarks and subbookmarks while preserving their saved documents', () => {
    service.reload();
    service.createFolder('Projects');
    service.createSubfolder('Projects', 'Annual reports');
    service.addToCollection({ id: 'doc-4', fileName: 'report.pdf' }, 'Projects', 'Annual reports');

    expect(service.renameFolder('Projects', 'Work')).toBeTrue();
    expect(service.renameSubfolder('Work', 'Annual reports', '2026 reports')).toBeTrue();
    expect(service.documentsIn('Work', '2026 reports').map(document => document.id)).toEqual(['doc-4']);

    service.reload();
    expect(service.documentsIn('Work', '2026 reports').map(document => document.id)).toEqual(['doc-4']);
  });

  it('deletes a bookmark or subbookmark and its saved references without deleting the built-in Bookmark root', () => {
    service.reload();
    service.createFolder('Projects');
    service.createSubfolder('Projects', 'Annual reports');
    service.addToCollection({ id: 'doc-5', fileName: 'report.pdf' }, 'Projects');
    service.addToCollection({ id: 'doc-6', fileName: 'annual.pdf' }, 'Projects', 'Annual reports');
    service.addToCollection({ id: 'doc-7', fileName: 'keep.pdf' }, 'Bookmark');

    service.deleteSubfolder('Projects', 'Annual reports');
    expect(service.documentsIn('Projects', 'Annual reports')).toEqual([]);

    service.deleteFolder('Projects');
    service.deleteFolder('Bookmark');
    expect(service.collections().map(folder => folder.name)).toEqual(['Bookmark']);
    expect(service.documentsIn('Bookmark').map(document => document.id)).toEqual(['doc-7']);
  });

  it('persists saved classification paths in the Bookmark collection', () => {
    service.reload();
    const path = {
      id: '["type-1",["Finance","Invoices"]]',
      docTypeId: 'type-1',
      docTypeName: 'Finance records',
      selections: ['Finance', 'Invoices'],
      label: 'Finance records / Finance / Invoices',
      createdAt: '2026-10-08T00:00:00.000Z'
    };

    service.togglePathBookmark(path);
    service.reload();
    expect(service.pathBookmarks()).toEqual([path]);
    expect(service.bookmarkCount()).toBe(1);

    service.togglePathBookmark(path);
    expect(service.pathBookmarks()).toEqual([]);
    expect(service.bookmarkCount()).toBe(0);
  });

  it('counts bookmarked documents and classification paths together', () => {
    service.reload();
    service.toggle({ id: 'doc-3', fileName: 'invoice.pdf' });
    service.togglePathBookmark({
      id: '["type-1",["Finance"]]',
      docTypeId: 'type-1',
      docTypeName: 'Finance records',
      selections: ['Finance'],
      label: 'Finance records / Finance',
      createdAt: '2026-10-08T00:00:00.000Z'
    });

    expect(service.bookmarkCount()).toBe(2);
  });
});
