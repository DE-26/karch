import { Injectable, computed, inject, signal } from '@angular/core';
import { MentionService } from '../MentionService/mention-service';
import { firstValueFrom } from 'rxjs';
import { CoreApiService } from '../CoreApiService/core-api-service';
export interface BookmarkItem {
  id: string;
  fileName: string;
  docType?: string;
  createdAt: string;
}

export interface CollectionSubfolder {
  name: string;
  documents: BookmarkItem[];
}

export interface CollectionPathBookmark {
  id: string;
  docTypeId: string;
  docTypeName: string;
  selections: string[];
  label: string;
  createdAt: string;
}

export interface CollectionFolder {
  name: string;
  documents: BookmarkItem[];
  subfolders: CollectionSubfolder[];
  paths: CollectionPathBookmark[];
}

@Injectable({ providedIn: 'root' })
export class BookmarkService {
  private readonly mention = inject(MentionService);
  private readonly api = inject(CoreApiService);

  private readonly CACHE_KEY = 'BOOKMARK_COLLECTIONS';

  private isLoading = false;
  private isLoaded = false;

  private saveQueue: Promise<boolean> = Promise.resolve(true);

  constructor() {
    this.reload();
  }
  readonly bookmarks = signal<BookmarkItem[]>([]);
  readonly collections = signal<CollectionFolder[]>([]);
  readonly pathBookmarks = computed(() =>
    this.collections().find(folder => folder.name.toLowerCase() === 'bookmark')?.paths ?? []
  );
  readonly bookmarkCount = computed(() => this.bookmarks().length + this.pathBookmarks().length);

  private key(): string {
    return `collection_${this.mention.currentUserName() || 'default'}`;
  }

  reload(): void {
  if (this.isLoading || this.isLoaded) return;

  this.isLoading = true;

  // First check whether this user's Everstore entry exists.
  this.api.userCacheExists(this.CACHE_KEY).subscribe({
    next: (response: any) => {

      if (response?.exists) {

        // Existing Everstore data: load it.
        this.api.getUserCache(this.CACHE_KEY).subscribe({
          next: (result: any) => {
            try {
              const stored = typeof result?.value === 'string'
                ? JSON.parse(result.value)
                : result?.value;

              const folders = this.normalizeFolders(
                Array.isArray(stored) ? stored : []
              );

              this.setCollections(this.ensureBookmarkFolder(folders));

            } catch (error) {
              console.error('Failed to parse Everstore bookmarks:', error);
              this.setCollections([this.emptyFolder('Bookmark')]);
            }

            this.isLoading = false;
            this.isLoaded = true;
          },

          error: (error) => {
            console.error('Failed to load bookmarks from Everstore:', error);

            this.setCollections([this.emptyFolder('Bookmark')]);

            this.isLoading = false;
            this.isLoaded = true;
          }
        });

      } else {

        // No Everstore entry: migrate existing localStorage data.
        const folders = this.readLocalCollections();

        this.setCollections(folders);

        this.persist().then(success => {

          if (success) {
            const username = this.mention.currentUserName() || 'default';

            localStorage.removeItem(
              `collection_${username}`
            );

            localStorage.removeItem(
              `bookmarks:${username}`
            );

            console.log('Bookmarks successfully migrated to Everstore.');
          }

          this.isLoading = false;
          this.isLoaded = true;
        });
      }
    },

    error: (error) => {
      console.error('Failed to check Everstore bookmarks:', error);

      // Do not overwrite Everstore when its availability is unknown.
      this.setCollections([this.emptyFolder('Bookmark')]);

      this.isLoading = false;
      this.isLoaded = true;
    }
  });
}

  isBookmarked(id: string): boolean {
    return this.collections()
      .find(folder => folder.name.toLowerCase() === 'bookmark')?.documents.some(document => document.id === id) ?? false;
  }

  /** true if the document is saved in Bookmark OR in any collection / subfolder */
  isInAnyCollection(id: string): boolean {
    return this.collections().some(folder =>
      folder.documents.some(document => document.id === id) ||
      folder.subfolders.some(subfolder => subfolder.documents.some(document => document.id === id))
    );
  }

  /** true if the document is saved in the given folder (or subfolder) */
  isInCollection(id: string, folderName: string, subfolderName?: string): boolean {
    return this.documentsIn(folderName, subfolderName).some(document => document.id === id);
  }

  toggle(item: { id: string; fileName: string; docType?: string }): void {
    if (this.isBookmarked(item.id)) {
      this.removeFromCollection(item.id, 'Bookmark');
      return;
    }

    this.addToCollection(item, 'Bookmark');
  }

  remove(id: string): void {
    this.removeFromCollection(id, 'Bookmark');
  }

  createFolder(name: string): void {
    const normalizedName = name.trim();
    if (!normalizedName || this.collections().some(folder => folder.name.toLowerCase() === normalizedName.toLowerCase())) {
      return;
    }
    this.setCollections([...this.collections(), this.emptyFolder(normalizedName)]);
    this.persist();
  }

  createSubfolder(folderName: string, name: string): void {
    const normalizedName = name.trim();
    if (!normalizedName) return;
    let changed = false;
    const folders = this.collections().map(folder => {
      if (folder.name !== folderName || folder.subfolders.some(subfolder => subfolder.name.toLowerCase() === normalizedName.toLowerCase())) {
        return folder;
      }
      changed = true;
      return { ...folder, subfolders: [...folder.subfolders, { name: normalizedName, documents: [] }] };
    });
    if (changed) {
      this.setCollections(folders);
      this.persist();
    }
  }

  renameFolder(folderName: string, name: string): boolean {
    const normalizedName = name.trim();
    const currentFolder = this.collections().find(folder => folder.name === folderName);
    if (!normalizedName || !currentFolder || folderName.toLowerCase() === 'bookmark') return false;
    if (this.collections().some(folder =>
      folder.name !== folderName && folder.name.toLowerCase() === normalizedName.toLowerCase()
    )) return false;
    if (folderName === normalizedName) return true;

    const folders = this.collections().map(folder =>
      folder.name === folderName ? { ...folder, name: normalizedName } : folder
    );
    if (!folders.some(folder => folder.name === normalizedName)) return false;
    this.setCollections(folders);
    this.persist();
    return true;
  }

  deleteFolder(folderName: string): void {
    if (folderName.toLowerCase() === 'bookmark') return;
    const folders = this.collections().filter(folder => folder.name !== folderName);
    if (folders.length === this.collections().length) return;
    this.setCollections(folders);
    this.persist();
  }

  renameSubfolder(folderName: string, subfolderName: string, name: string): boolean {
    const normalizedName = name.trim();
    if (!normalizedName) return false;
    const folder = this.collections().find(candidate => candidate.name === folderName);
    if (!folder || !folder.subfolders.some(subfolder => subfolder.name === subfolderName) ||
        folder.subfolders.some(subfolder =>
      subfolder.name !== subfolderName && subfolder.name.toLowerCase() === normalizedName.toLowerCase()
    )) return false;
    if (subfolderName === normalizedName) return true;

    let changed = false;
    const folders = this.collections().map(candidate => {
      if (candidate.name !== folderName) return candidate;
      const subfolders = candidate.subfolders.map(subfolder => {
        if (subfolder.name !== subfolderName) return subfolder;
        changed = true;
        return { ...subfolder, name: normalizedName };
      });
      return { ...candidate, subfolders };
    });
    if (!changed) return false;
    this.setCollections(folders);
    this.persist();
    return true;
  }

  deleteSubfolder(folderName: string, subfolderName: string): void {
    let changed = false;
    const folders = this.collections().map(folder => {
      if (folder.name !== folderName) return folder;
      const subfolders = folder.subfolders.filter(subfolder => subfolder.name !== subfolderName);
      if (subfolders.length === folder.subfolders.length) return folder;
      changed = true;
      return { ...folder, subfolders };
    });
    if (!changed) return;
    this.setCollections(folders);
    this.persist();
  }

  addToCollection(
    item: { id: string; fileName: string; docType?: string },
    folderName: string,
    subfolderName?: string
  ): void {
    const document: BookmarkItem = { ...item, createdAt: new Date().toISOString() };
    let changed = false;
    const folders = this.collections().map(folder => {
      if (folder.name !== folderName) return folder;
      if (subfolderName) {
        return {
          ...folder,
          subfolders: folder.subfolders.map(subfolder => {
            if (subfolder.name !== subfolderName || subfolder.documents.some(existing => existing.id === item.id)) {
              return subfolder;
            }
            changed = true;
            return { ...subfolder, documents: [document, ...subfolder.documents] };
          })
        };
      }
      if (folder.documents.some(existing => existing.id === item.id)) return folder;
      changed = true;
      return { ...folder, documents: [document, ...folder.documents] };
    });
    if (changed) {
      this.setCollections(folders);
      this.persist();
    }
  }

  removeFromCollection(id: string, folderName: string, subfolderName?: string): void {
    const folders = this.collections().map(folder => {
      if (folder.name !== folderName) return folder;
      if (subfolderName) {
        return {
          ...folder,
          subfolders: folder.subfolders.map(subfolder => subfolder.name === subfolderName
            ? { ...subfolder, documents: subfolder.documents.filter(document => document.id !== id) }
            : subfolder)
        };
      }
      return { ...folder, documents: folder.documents.filter(document => document.id !== id) };
    });
    this.setCollections(folders);
    this.persist();
  }

  documentsIn(folderName: string, subfolderName?: string): BookmarkItem[] {
    const folder = this.collections().find(collection => collection.name === folderName);
    if (!folder) return [];
    return subfolderName
      ? folder.subfolders.find(subfolder => subfolder.name === subfolderName)?.documents ?? []
      : folder.documents;
  }

  documentCount(folderName: string, subfolderName?: string): number {
    const folder = this.collections().find(collection => collection.name === folderName);
    if (!folder) return 0;
    if (subfolderName) {
      return folder.subfolders.find(subfolder => subfolder.name === subfolderName)?.documents.length ?? 0;
    }
    return folder.documents.length + folder.subfolders.reduce((total, subfolder) => total + subfolder.documents.length, 0);
  }

  togglePathBookmark(path: CollectionPathBookmark): void {
    const bookmarkFolder = this.collections().find(folder => folder.name.toLowerCase() === 'bookmark');
    if (!bookmarkFolder) return;
    const exists = bookmarkFolder.paths.some(savedPath => savedPath.id === path.id);
    const paths = exists
      ? bookmarkFolder.paths.filter(savedPath => savedPath.id !== path.id)
      : [path, ...bookmarkFolder.paths];
    this.setCollections(this.collections().map(folder => folder === bookmarkFolder ? { ...folder, paths } : folder));
    this.persist();
  }

  removePathBookmark(id: string): void {
    const bookmarkFolder = this.collections().find(folder => folder.name.toLowerCase() === 'bookmark');
    if (!bookmarkFolder) return;
    this.setCollections(this.collections().map(folder => folder === bookmarkFolder
      ? { ...folder, paths: folder.paths.filter(path => path.id !== id) }
      : folder
    ));
    this.persist();
  }

  private readLocalCollections(): CollectionFolder[] {
  const username = this.mention.currentUserName() || 'default';

  try {
    const raw = localStorage.getItem(`collection_${username}`);

    const stored = raw ? JSON.parse(raw) : [];

    const folders = this.normalizeFolders(
      Array.isArray(stored) ? stored : []
    );

    // Read old bookmarks saved using the legacy key.
    const legacyRaw = localStorage.getItem(`bookmarks:${username}`);

    const legacyBookmarks: BookmarkItem[] = legacyRaw
      ? JSON.parse(legacyRaw)
      : [];

    const bookmarkFolder = folders.find(
      folder => folder.name.toLowerCase() === 'bookmark'
    );

    if (bookmarkFolder) {
      bookmarkFolder.name = 'Bookmark';

      const existingIds = new Set(
        bookmarkFolder.documents.map(document => document.id)
      );

      bookmarkFolder.documents.push(
        ...legacyBookmarks.filter(document => {
          if (existingIds.has(document.id)) return false;

          existingIds.add(document.id);
          return true;
        })
      );

    } else {
      folders.unshift({
        name: 'Bookmark',
        documents: legacyBookmarks,
        subfolders: [],
        paths: []
      });
    }

    return this.ensureBookmarkFolder(folders);

  } catch (error) {
    console.error('Failed to read existing local bookmarks:', error);

    return [this.emptyFolder('Bookmark')];
  }
}


private ensureBookmarkFolder(
  folders: CollectionFolder[]
): CollectionFolder[] {

  const bookmarkFolder = folders.find(
    folder => folder.name.toLowerCase() === 'bookmark'
  );

  if (bookmarkFolder) {
    bookmarkFolder.name = 'Bookmark';
    return folders;
  }

  return [
    this.emptyFolder('Bookmark'),
    ...folders
  ];
}

  private emptyFolder(name: string): CollectionFolder {
    return { name, documents: [], subfolders: [], paths: [] };
  }

  private normalizeFolders(rawFolders: any[]): CollectionFolder[] {
    return rawFolders
      .filter(folder => typeof folder?.name === 'string' && folder.name.trim())
      .map(folder => ({
        name: folder.name.trim(),
        documents: Array.isArray(folder.documents) ? folder.documents : [],
        paths: Array.isArray(folder.paths) ? folder.paths : [],
        subfolders: Array.isArray(folder.subfolders)
          ? folder.subfolders
              .filter((subfolder: any) => typeof subfolder === 'string' || typeof subfolder?.name === 'string')
              .map((subfolder: any) => typeof subfolder === 'string'
                ? { name: subfolder, documents: [] }
                : { name: subfolder.name, documents: Array.isArray(subfolder.documents) ? subfolder.documents : [] })
          : []
      }));
  }

  private setCollections(folders: CollectionFolder[]): void {
    this.collections.set(folders);
    this.bookmarks.set(folders.find(folder => folder.name.toLowerCase() === 'bookmark')?.documents ?? []);
  }

private persist(): Promise<boolean> {

  // Capture the current state immediately.
  const snapshot = JSON.parse(
    JSON.stringify(this.collections())
  ) as CollectionFolder[];

  // Queue saves so rapid bookmark changes don't overwrite each other
  // with requests arriving out of order.
  const save = this.saveQueue
    .then(async () => {

      await firstValueFrom(
        this.api.setUserCache(this.CACHE_KEY, snapshot)
      );

      return true;
    })
    .catch(error => {
      console.error('Failed to save bookmarks to Everstore:', error);
      return false;
    });

  this.saveQueue = save;

  return save;
}

  
}