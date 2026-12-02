import { Injectable, computed, inject, signal } from '@angular/core';
import { CoreApiService } from '../CoreApiService/core-api-service';

/*==================================================
NotificationService
- Topbar (bell count) and Messages (inbox/archive lists)
  both read from the SAME signal here, instead of each
  calling getNotifications() and keeping a private copy.
==================================================*/

export interface NotificationItem {
  id: string;
  title: string;
  isNew: boolean;
  author: string;
  timestamp: number;
  body: string;
  archived: boolean;
  archivedAt: number | null;
  documentId: string | null;
  isReminder: boolean;
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly api = inject(CoreApiService);

  private readonly notifications = signal<NotificationItem[]>([]);
  private loaded = false;

  readonly all = computed(() => this.notifications());
  readonly inbox = computed(() => this.notifications().filter(n => !n.archived));
  readonly archived = computed(() => this.notifications().filter(n => n.archived));

  // Same "loose" unread check everywhere — no strict `=== false` checks,
  // since is_read/is_archived can come back as 0/1/null depending on the API.
  readonly unreadCount = computed(() => this.inbox().filter(n => n.isNew).length);
  readonly archivedCount = computed(() => this.archived().length);

  /** Call once (idempotent) from anywhere that needs the list — safe to call from both Topbar and Messages. */
  ensureLoaded(): void {
    if (this.loaded) {
      return;
    }
    this.loaded = true;
    this.refresh();
  }

  /** Force a re-fetch from the server. */
  refresh(): void {
    this.api.getNotifications().subscribe({
      next: (res: any) => {
        const mapped: NotificationItem[] = (res.content ?? []).map((n: any) => ({
          id: n.id,
          title: n.documentTitle || n.document_title,
          isNew: !n.is_read,
          author: n.from_user_id,
          timestamp: n.created_at,
          body: n.message,
          archived: !!n.is_archived,
          archivedAt: n.archived_at ?? null,
          documentId: n.document_id != null ? String(n.document_id) : null,
          isReminder: this.isCurrentUser(n.from_user_id)
        }));
        this.notifications.set(mapped);
      },
      error: (err) => console.error('Failed to load notifications', err)
    });
  }

  /**
   * Makes a self-mention visible immediately while the notification API
   * finishes indexing it. The next refresh replaces this temporary item with
   * the server record.
   */
  addOptimisticReminder(documentId: number, title: string, author: string, body: string): void {
    this.notifications.update(list => [
      {
        id: `pending-${crypto.randomUUID()}`,
        title: title || 'New document',
        isNew: true,
        author,
        timestamp: Date.now(),
        body,
        archived: false,
        archivedAt: null,
        documentId: String(documentId),
        isReminder: true
      },
      ...list
    ]);
  }

  markRead(id: string): void {
    this.patchLocal(id, { isNew: false });
    this.api.updateNotification(id, { is_read: true }).subscribe({
      error: (err) => {
        // Angular can report an HttpErrorResponse even when the write
        // succeeded server-side, if the response body isn't valid JSON.
        // Only revert on a genuine failure (network error or non-2xx status).
        if (err.status >= 400 || err.status === 0) {
          console.error('Failed to mark notification read', err);
          this.patchLocal(id, { isNew: true });
        }
      }
    });
  }

  markUnread(id: string): void {
    this.patchLocal(id, { isNew: true });
    this.api.updateNotification(id, { is_read: false }).subscribe({
      error: (err) => {
        if (err.status >= 400 || err.status === 0) {
          console.error('Failed to mark notification unread', err);
          this.patchLocal(id, { isNew: false });
        }
      }
    });
  }

  archive(id: string): void {
    const stamp = Date.now();
    this.patchLocal(id, { archived: true, archivedAt: stamp });
    // Archiving also marks read (mirrors previous messages.ts behavior).
    this.api.updateNotification(id, { is_archived: true, is_read: true }).subscribe({
      error: (err) => {
        if (err.status >= 400 || err.status === 0) {
          console.error('Failed to archive notification', err);
          this.patchLocal(id, { archived: false, archivedAt: null });
        }
      }
    });
  }

  restore(id: string): void {
    this.patchLocal(id, { archived: false });
    this.api.updateNotification(id, { is_archived: false }).subscribe({
      error: (err) => {
        if (err.status >= 400 || err.status === 0) {
          console.error('Failed to restore notification', err);
          this.patchLocal(id, { archived: true });
        }
      }
    });
  }

  unreadAndRestore(id: string): void {
    this.restore(id);
    this.markUnread(id);
  }

  deleteNotification(id: string): void {
    const fromUserId = localStorage.getItem('username') ?? '';
    this.api.updateNotification(id, { from_user_id: fromUserId, status: 'DELETED' }).subscribe({
      next: () => this.notifications.update(list => list.filter(n => n.id !== id)),
      error: (err) => console.error('Failed to delete notification', err)
    });
  }

  private patchLocal(id: string, patch: Partial<NotificationItem>): void {
    this.notifications.update(list =>
      list.map(n => (n.id === id ? { ...n, ...patch } : n))
    );
  }

  private isCurrentUser(fromUserId: string | null | undefined): boolean {
				const current = (localStorage.getItem('username') ?? '').trim().toLowerCase();
				return !!current && !!fromUserId && fromUserId.trim().toLowerCase() === current;
	}
}
