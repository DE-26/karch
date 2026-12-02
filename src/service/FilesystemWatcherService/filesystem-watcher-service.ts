import { Injectable } from '@angular/core';

export type WatcherStatus = 'Healthy' | 'Idle' | 'Error';

export interface WatchedFilesystemQueue {
  id: string;
  path: string;
  documentTypeName: string;
  aiEnabled: boolean;
}

export interface WatchedFilesystemFile {
  /** Relative path inside the watched folder, separated by "\" (used as the unique key). */
  name: string;
  file: File;
  /** size:lastModified — changes when the same file name gets new content. */
  signature: string;
}

type FileCallback = (id: string, files: WatchedFilesystemFile[]) => void;
type StatusCallback = (id: string, status: WatcherStatus) => void;

export const WATCHER_SUPPORTED_EXTENSIONS = [
  'pdf',
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'tiff', 'tif',
  'mp4', 'webm', 'mov', 'avi', 'mkv', 'm4v',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'eml', 'msg',
];

@Injectable({ providedIn: 'root' })
export class FilesystemWatcherService {
  private readonly SCAN_INTERVAL_MS = 3000;

  private readonly timers = new Map<string, ReturnType<typeof setInterval>>();
  private readonly directories = new Map<string, FileSystemDirectoryHandle>();
  /** key -> signature of files already reported to the UI. */
  private readonly known = new Map<string, Map<string, string>>();
  /** key -> signature seen once; reported only after it is unchanged in the next scan (copy finished). */
  private readonly candidates = new Map<string, Map<string, string>>();
  private readonly scansInProgress = new Set<string>();
  private readonly UPLOADED_KEY = 'addContent.watcherUploaded';

  /*==================================================
  IndexedDB handle store — a FileSystemDirectoryHandle
  can't go into localStorage, but IndexedDB can store it.
  ==================================================*/

  private readonly DB_NAME = 'ppim-filesystem-watchers';
  private readonly DB_VERSION = 1;
  private readonly STORE_NAME = 'handles';
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(this.STORE_NAME)) {
            request.result.createObjectStore(this.STORE_NAME);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return this.dbPromise;
  }

  async saveHandle(id: string, handle: FileSystemDirectoryHandle): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.STORE_NAME, 'readwrite');
        tx.objectStore(this.STORE_NAME).put(handle, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.error('[Filesystem Watcher] Failed to save directory handle', err);
    }
  }

  async loadHandle(id: string): Promise<FileSystemDirectoryHandle | undefined> {
    try {
      const db = await this.openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE_NAME, 'readonly');
        const req = tx.objectStore(this.STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result as FileSystemDirectoryHandle | undefined);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.error('[Filesystem Watcher] Failed to load directory handle', err);
      return undefined;
    }
  }

  async deleteHandle(id: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.STORE_NAME, 'readwrite');
        tx.objectStore(this.STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.error('[Filesystem Watcher] Failed to delete directory handle', err);
    }
  }

  /*==================================================
  Uploaded-signature memory. Normally an uploaded file is
  removed from the folder, but if removal fails (file
  locked / read-only) we remember it so it is never
  uploaded twice.
  ==================================================*/

  private readUploaded(): Record<string, Record<string, string>> {
    try {
      return JSON.parse(localStorage.getItem(this.UPLOADED_KEY) || '{}');
    } catch {
      return {};
    }
  }

  markUploaded(id: string, key: string, signature: string): void {
    try {
      const all = this.readUploaded();
      all[id] = { ...(all[id] ?? {}), [key]: signature };
      localStorage.setItem(this.UPLOADED_KEY, JSON.stringify(all));
    } catch (err) {
      console.error('[Filesystem Watcher] Failed to save uploaded marker', err);
    }
  }

  private clearUploadedMarker(id: string, key: string): void {
    try {
      const all = this.readUploaded();
      if (all[id] && key in all[id]) {
        delete all[id][key];
        localStorage.setItem(this.UPLOADED_KEY, JSON.stringify(all));
      }
    } catch { /* ignore */ }
  }

  private isUploaded(id: string, key: string, signature: string): boolean {
    return this.readUploaded()[id]?.[key] === signature;
  }

  clearUploaded(id: string): void {
    try {
      const all = this.readUploaded();
      delete all[id];
      localStorage.setItem(this.UPLOADED_KEY, JSON.stringify(all));
    } catch (err) {
      console.error('[Filesystem Watcher] Failed to clear uploaded markers', err);
    }
  }

  /*==================================================
  Permissions — we need READWRITE now, because uploaded
  files are removed from the watched folder.
  ==================================================*/

  private async hasPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
    try {
      return (await (handle as any).queryPermission({ mode: 'readwrite' })) === 'granted';
    } catch {
      return false;
    }
  }

  private async requestPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
    try {
      return (await (handle as any).requestPermission({ mode: 'readwrite' })) === 'granted';
    } catch {
      return false;
    }
  }

  /*==================================================
  Fresh watch — right after the user picks a folder.
  ==================================================*/
  watch(
    queue: WatchedFilesystemQueue,
    directory: FileSystemDirectoryHandle,
    onStatus: StatusCallback,
    onNewFiles?: FileCallback,
    onInitialFiles?: FileCallback,
  ): void {
    this.stop(queue.id);
    void this.saveHandle(queue.id, directory);
    void this.start(queue, directory, onStatus, onNewFiles, onInitialFiles);
  }

  /*==================================================
  Resume — on page load. Silent if permission is still
  granted, otherwise 'needs-reconnect' (a user click is
  required to re-request permission).
  ==================================================*/
  async resume(
    queue: WatchedFilesystemQueue,
    onStatus: StatusCallback,
    onNewFiles?: FileCallback,
    onInitialFiles?: FileCallback,
  ): Promise<'resumed' | 'needs-reconnect' | 'no-handle'> {
    const handle = await this.loadHandle(queue.id);
    if (!handle) {
      return 'no-handle';
    }

    if (!(await this.hasPermission(handle))) {
      onStatus(queue.id, 'Idle');
      return 'needs-reconnect';
    }

    this.stop(queue.id);
    await this.start(queue, handle, onStatus, onNewFiles, onInitialFiles);
    return 'resumed';
  }

  /** Called from a click — allowed to show the browser permission prompt. */
  async reconnect(
    queue: WatchedFilesystemQueue,
    onStatus: StatusCallback,
    onNewFiles?: FileCallback,
    onInitialFiles?: FileCallback,
  ): Promise<boolean> {
    const handle = await this.loadHandle(queue.id);
    if (!handle) {
      return false;
    }

    if (!(await this.requestPermission(handle))) {
      onStatus(queue.id, 'Error');
      return false;
    }

    this.stop(queue.id);
    await this.start(queue, handle, onStatus, onNewFiles, onInitialFiles);
    return true;
  }

  stop(id: string): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(id);
    }
    this.known.delete(id);
    this.candidates.delete(id);
    this.directories.delete(id);
    this.scansInProgress.delete(id);
  }

  /*==================================================
  Read a fresh File object (the old one can go stale if
  the file changed on disk), and delete a file after a
  successful upload.
  ==================================================*/

  async readFile(id: string, key: string): Promise<WatchedFilesystemFile | null> {
    const directory = this.directories.get(id);
    if (!directory) {
      return null;
    }
    try {
      const file = await this.getFile(directory, key);
      return { name: key, file, signature: this.signatureOf(file) };
    } catch {
      return null;
    }
  }

  /**
   * Removes the file from the watched folder — only if it is still exactly the
   * version that was uploaded (same size + lastModified), so a newer copy that
   * was dropped in meanwhile is never deleted without being uploaded.
   * Returns true when the file is gone from the folder.
   */
  async removeFile(id: string, key: string, expectedSignature: string): Promise<boolean> {
    const directory = this.directories.get(id);
    if (!directory) {
      return false;
    }

    try {
      const parts = key.split('\\');
      const fileName = parts.pop()!;
      let parent = directory;
      for (const folderName of parts) {
        parent = await parent.getDirectoryHandle(folderName);
      }

      const current = await (await parent.getFileHandle(fileName)).getFile();
      if (this.signatureOf(current) !== expectedSignature) {
        return false; // changed after upload — leave it, scan will pick it up as new
      }

      await parent.removeEntry(fileName);
      this.known.get(id)?.delete(key);
      this.candidates.get(id)?.delete(key);
      this.clearUploadedMarker(id, key);
      return true;
    } catch (err) {
      console.error(`[Filesystem Watcher] Could not remove "${key}" after upload`, err);
      return false;
    }
  }

  /*==================================================
  Scanning
  ==================================================*/

  private async start(
    queue: WatchedFilesystemQueue,
    directory: FileSystemDirectoryHandle,
    onStatus: StatusCallback,
    onNewFiles?: FileCallback,
    onInitialFiles?: FileCallback,
  ): Promise<void> {
    try {
      this.directories.set(queue.id, directory);
      const known = new Map<string, string>();
      this.known.set(queue.id, known);
      this.candidates.set(queue.id, new Map());

      const initial: WatchedFilesystemFile[] = [];
      for (const entry of await this.scanDirectory(directory)) {
        known.set(entry.name, entry.signature);
        if (entry.file.size > 0 && !this.isUploaded(queue.id, entry.name, entry.signature)) {
          initial.push(entry);
          this.log(queue, entry.name, 'Existing file');
        }
      }

      if (initial.length) {
        (onInitialFiles ?? onNewFiles)?.(queue.id, initial);
      }
      onStatus(queue.id, 'Healthy');

      const timer = setInterval(
        () => void this.detectNewFiles(queue, directory, onStatus, onNewFiles),
        this.SCAN_INTERVAL_MS,
      );
      this.timers.set(queue.id, timer);
      console.info(`[Filesystem Watcher] Watching "${queue.path}" every ${this.SCAN_INTERVAL_MS / 1000} seconds.`);
    } catch (err) {
      onStatus(queue.id, 'Error');
      console.error(`[Filesystem Watcher] Unable to read "${queue.path}"`, err);
    }
  }

  private async detectNewFiles(
    queue: WatchedFilesystemQueue,
    directory: FileSystemDirectoryHandle,
    onStatus: StatusCallback,
    onNewFiles?: FileCallback,
  ): Promise<void> {
    if (this.scansInProgress.has(queue.id)) {
      return;
    }

    this.scansInProgress.add(queue.id);
    try {
      const known = this.known.get(queue.id);
      const candidates = this.candidates.get(queue.id);
      if (!known || !candidates) {
        return;
      }

      const current = await this.scanDirectory(directory);
      const currentKeys = new Set(current.map(entry => entry.name));

      // forget files that disappeared, so the same name can be added again later
      for (const key of [...known.keys()]) {
        if (!currentKeys.has(key)) known.delete(key);
      }
      for (const key of [...candidates.keys()]) {
        if (!currentKeys.has(key)) candidates.delete(key);
      }

      const ready: WatchedFilesystemFile[] = [];
      for (const entry of current) {
        if (known.get(entry.name) === entry.signature) {
          continue; // already reported
        }
        if (this.isUploaded(queue.id, entry.name, entry.signature)) {
          known.set(entry.name, entry.signature);
          continue;
        }
        if (entry.file.size === 0) {
          continue; // empty placeholder, usually a copy in progress
        }
        if (candidates.get(entry.name) === entry.signature) {
          // unchanged since the previous scan -> copy finished
          candidates.delete(entry.name);
          known.set(entry.name, entry.signature);
          ready.push(entry);
          this.log(queue, entry.name, 'New file detected');
        } else {
          candidates.set(entry.name, entry.signature);
        }
      }

      if (ready.length) {
        onNewFiles?.(queue.id, ready);
      }
      onStatus(queue.id, 'Healthy');
    } catch (err) {
      onStatus(queue.id, 'Error');
      console.error(`[Filesystem Watcher] Could not scan "${queue.path}"`, err);
    } finally {
      this.scansInProgress.delete(queue.id);
    }
  }

  private signatureOf(file: File): string {
    return `${file.size}:${file.lastModified}`;
  }

  private isIgnored(name: string): boolean {
    const lower = name.toLowerCase();
    if (lower.startsWith('~$') || lower.startsWith('.') || lower === 'thumbs.db' || lower === 'desktop.ini') {
      return true;
    }
    if (lower.endsWith('.tmp') || lower.endsWith('.crdownload') || lower.endsWith('.part')) {
      return true;
    }
    const dot = lower.lastIndexOf('.');
    const ext = dot >= 0 ? lower.substring(dot + 1) : '';
    return !WATCHER_SUPPORTED_EXTENSIONS.includes(ext);
  }

  /** Walks the folder (sub-folders included) and returns every supported, readable file. */
  private async scanDirectory(
    directory: FileSystemDirectoryHandle,
    relativePath = '',
  ): Promise<WatchedFilesystemFile[]> {
    const files: WatchedFilesystemFile[] = [];
    for await (const entry of directory.values()) {
      const entryPath = relativePath ? `${relativePath}\\${entry.name}` : entry.name;

      if (entry.kind === 'directory') {
        files.push(...await this.scanDirectory(entry as FileSystemDirectoryHandle, entryPath));
        continue;
      }

      if (this.isIgnored(entry.name)) {
        continue;
      }

      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        files.push({ name: entryPath, file, signature: this.signatureOf(file) });
      } catch {
        // file deleted / locked between listing and reading — pick it up on the next scan
      }
    }
    return files;
  }

  private async getFile(directory: FileSystemDirectoryHandle, relativePath: string): Promise<File> {
    const pathParts = relativePath.split('\\');
    const fileName = pathParts.pop()!;
    let currentDirectory = directory;

    for (const folderName of pathParts) {
      currentDirectory = await currentDirectory.getDirectoryHandle(folderName);
    }

    return (await currentDirectory.getFileHandle(fileName)).getFile();
  }

  private log(queue: WatchedFilesystemQueue, fileName: string, event: 'Existing file' | 'New file detected'): void {
    console.info(`[Filesystem Watcher] ${event}: ${fileName}`, {
      documentType: queue.documentTypeName,
      mode: queue.aiEnabled ? 'AI indexing' : 'Manual index',
      queuePath: queue.path,
    });
  }
}
