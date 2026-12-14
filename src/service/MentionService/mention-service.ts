import { Injectable, signal, computed,inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { UserService, ApiUser } from '../UserService/user.service';
import { LanguageService } from '../../app/core/language.service';

/*==================================================
MentionServiceTEAM_MEMBERS
- Single source of truth for "who can be @mentioned"
  and for the notifications those mentions create.
- Hardcoded directory for now (TODO below) — swap
  searchMembers()/getAllMembers() for a real
  GET /api/users call once that endpoint exists.
- Notifications live here (in memory, app-wide) so the
  Topbar bell and the Messages inbox both read the same
  signal instead of drifting out of sync.
==================================================*/

export interface TeamMember {
  id: string;
  name: string;
  initials: string;
  color: string;
}

export interface MentionNotification {
  id: string;
  targetUser: string;        // team member this notification is FOR
  mentionedBy: string;
  mentionedByInitials: string;
  mentionedByColor: string;
  documentId: string | null;
  documentTitle: string;
  commentText: string;
  timestamp: string;
  isNew: boolean;
}

const USERLIST_SIZE = 100;

// Palette cycled through for avatars, since searchUser doesn't return a color.
const AVATAR_COLORS = ['#7C3AED', '#DC26BB', '#2563EB', '#16A34A', '#DC2626', '#D97706', '#0EA5E9', '#DB2777'];


@Injectable({
  providedIn: 'root'
})
export class MentionService {
  private readonly userService = inject(UserService);
  private readonly lang = inject(LanguageService);

  private readonly members = signal<TeamMember[]>([]);
  readonly membersLoaded = signal(false);

  private readonly notifications = signal<MentionNotification[]>([]);
   private loadingPromise: Promise<void> | null = null;

  constructor() {
    //this.loadMembers();
  }


   /** Fetches every user via searchUser (paging 100 at a time) and caches them as TeamMembers. */
  private async loadMembers(): Promise<void> {
    try {
      const users = await this.fetchAllUsers();
      this.members.set(users.map((u, i) => this.toTeamMember(u, i)));
    } catch (err) {
      console.error('Failed to load users for @mentions', err);
      this.members.set([]);
    } finally {
      this.membersLoaded.set(true);
    }
  }
/** Pages through searchUser (limit 100) until every user has been retrieved. */
  private async fetchAllUsers(): Promise<ApiUser[]> {
    const all: ApiUser[] = [];
    let start = 0;
    let total = Infinity;

    while (start < total) {
      const page = await firstValueFrom(
        this.userService.getUsers({ start, limit: USERLIST_SIZE })
      );

      const users = page.users ?? [];
      all.push(...users);
      total = page.totalRecords ?? all.length;
      start += USERLIST_SIZE;

      // Safety net: stop if the API stops returning rows so we never loop forever.
      if (users.length === 0) break;
    }

    return all;
  }

  private toTeamMember(u: ApiUser, index: number): TeamMember {
    const fullName = `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.userId;
    return {
      id: u.userId,
      name: fullName,
      initials: this.initialsFor(u.firstName, u.lastName, fullName),
      color: AVATAR_COLORS[index % AVATAR_COLORS.length]
    };
  }

  private initialsFor(firstName: string | undefined, lastName: string | undefined, fallback: string): string {
    const first = (firstName ?? '').trim().charAt(0);
    const last = (lastName ?? '').trim().charAt(0);
    const initials = `${first}${last}`.toUpperCase();
    return initials || fallback.charAt(0).toUpperCase();
  }

  /** Re-fetches the directory from searchUser — call after a user is added/edited elsewhere. */
  refreshMembers(): void {
    this.membersLoaded.set(false);
    this.loadMembers();
  }

  ensureMembersLoaded(): Promise<void> {
    if (this.membersLoaded()) {
      return Promise.resolve();
    }
    // avoid double-fetching if called twice before the first one finishes
    if (!this.loadingPromise) {
      this.loadingPromise = this.loadMembers();
    }
    return this.loadingPromise;
  }

    


  private readonly _currentUserName = signal(localStorage.getItem('username') || 'Kevin DeSilva');
  readonly currentUserName = this._currentUserName.asReadonly();
 
  setCurrentUserName(name: string): void {
    localStorage.setItem('username', name);
    this._currentUserName.set(name);
  }
 
  clearCurrentUserName(): void {
    localStorage.removeItem('username');
  }


  // Notifications addressed to whoever is currently logged in.
  readonly myNotifications = computed(() =>
    this.notifications().filter(
      n => n.targetUser.toLowerCase() === this.currentUserName().toLowerCase()
    )
  );

  readonly unreadCount = computed(() =>
    this.myNotifications().filter(n => n.isNew).length
  );

  getAllMembers(): TeamMember[] {
    return this.members();
  }

  /** Used by the @mention dropdown as the user types after "@". */
  searchMembers(query: string): TeamMember[] {
    const q = query.trim().toLowerCase();
    if (!q) {
      return this.members();
    }
    return this.members().filter(m => m.name.toLowerCase().includes(q));
  }

  findMemberByName(name: string): TeamMember | undefined {
    return this.members().find(m => m.name.toLowerCase() === name.toLowerCase());
  }

   /** Pulls every "@Full Name" out of a comment that matches a known team member. */
  extractMentions(text: string): TeamMember[] {
    const found: TeamMember[] = [];
    const foundIds = new Set<string>();
    for (const member of this.members()) {
      const pattern = new RegExp(`@${this.escapeRegExp(member.name)}(?!\\w)`, 'i');
      if (pattern.test(text) && !foundIds.has(member.id)) {
        found.push(member);
        foundIds.add(member.id);
      }
    }
    return found;
  }

  /** Call this after a comment is posted — creates one notification per mentioned user. */
  notifyMentions(params: {
    mentionedBy: string;
    mentionedByInitials: string;
    mentionedByColor: string;
    documentId: string | null;
    documentTitle: string;
    commentText: string;
  }): void {
    const mentioned = this.extractMentions(params.commentText);
      // don't notify someone for mentioning themselves
      // .filter(m => m.name.toLowerCase() !== params.mentionedBy.toLowerCase());

    if (!mentioned.length) {
      return;
    }

    const timestamp = this.formatTimestamp(new Date());

    const newNotifications: MentionNotification[] = mentioned.map(m => ({
      id: crypto.randomUUID(),
      targetUser: m.name,
      mentionedBy: params.mentionedBy,
      mentionedByInitials: params.mentionedByInitials,
      mentionedByColor: params.mentionedByColor,
      documentId: params.documentId,
      documentTitle: params.documentTitle,
      commentText: params.commentText,
      timestamp,
      isNew: true
    }));

    this.notifications.update(list => [...newNotifications, ...list]);
  }

  markAllMineRead(): void {
    const mine = new Set(this.myNotifications().map(n => n.id));
    this.notifications.update(list =>
      list.map(n => (mine.has(n.id) ? { ...n, isNew: false } : n))
    );
  }

  markRead(id: string): void {
    this.notifications.update(list =>
      list.map(n => (n.id === id ? { ...n, isNew: false } : n))
    );
  }

  markUnread(id: string): void {
    this.notifications.update(list =>
      list.map(n => (n.id === id ? { ...n, isNew: true } : n))
    );
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** e.g. "Dec 4, 2:05 PM" in English, "දෙසැ 4, 2:05 ප.ව." in Sinhala (was always English). */
  private formatTimestamp(d: Date): string {
    return this.lang.formatDateIntl(
      d,
      { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
      'MMM d, h:mm a'
    );
  }
}
