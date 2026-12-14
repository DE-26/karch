import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  LucideAngularModule,
  FileText,
  Mail,
  Archive,
  ArchiveRestore,
  MailOpen,
  Bell,
  CheckCheck
} from 'lucide-angular';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { NotificationItem, NotificationService } from '../../../service/NotificationService/notification-service';
import { LanguageService } from '../../core/language.service';


export interface MessageItem {
  id: string;
  title: string;
  isNew: boolean;
  author: string;
  timestamp: string;
  body: string;
  archived: boolean;
  archivedAt: string | null;
  documentId: string | null; 
  isReminder :boolean ;
}

type Tab = 'inbox' | 'archive';

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, TranslateModule],
  templateUrl: './messages.html',
  styleUrl: './messages.scss'
})
export class Messages implements OnInit {
  readonly FileText = FileText;
  readonly Mail = Mail;
  readonly Archive = Archive;
  readonly ArchiveRestore = ArchiveRestore;
  readonly MailOpen = MailOpen;
  readonly Bell = Bell;
  readonly CheckCheck = CheckCheck;

  private readonly router = inject(Router);
  private readonly notificationService = inject(NotificationService);
  private readonly translate = inject(TranslateService);
  private readonly lang = inject(LanguageService);

  /** Current language as a signal, so the message dates are re-formatted when the language changes. */
  private readonly currentLang = toSignal(
    this.translate.onLangChange.pipe(map(e => e.lang)),
    { initialValue: this.translate.currentLang || 'en' }
  );


  activeTab = signal<Tab>('inbox');

  private toMessageItem = (n: NotificationItem): MessageItem => ({
    id: n.id,
    title: n.title,
    isNew: n.isNew,
    author: n.author,
    timestamp: this.formatTimestamp(n.timestamp),
    body: n.body,
    archived: n.archived,
    archivedAt: n.archivedAt ? this.formatTimestamp(n.archivedAt) : null,
    documentId: n.documentId,
    isReminder:n.isReminder
  });

  inboxMessages = computed(() => this.notificationService.inbox().map(this.toMessageItem));
  archivedMessages = computed(() => this.notificationService.archived().map(this.toMessageItem));

  unreadCount = this.notificationService.unreadCount;
  archivedCount = this.notificationService.archivedCount;

  ngOnInit(): void {
    this.notificationService.refresh();
  }

  setTab(tab: Tab): void {
    this.activeTab.set(tab);
  }

  markUnread(id: string): void {
    this.notificationService.markUnread(id);
  }

  archiveMessage(id: string): void {
    this.notificationService.markRead(id);
    this.notificationService.archive(id);
  }

  restore(id: string): void {
    this.notificationService.restore(id);
  }

  unreadAndRestore(id: string): void {
    this.notificationService.unreadAndRestore(id);
  }

  deleteMessage(id: string): void {
    this.notificationService.deleteNotification(id);
  }

  openRecord(msg: MessageItem): void {
    this.notificationService.markRead(msg.id);
    this.router.navigate(['/document-review'], { queryParams: { docId: msg.documentId } });
    localStorage.setItem('routefrom', 'messages');
}

  browseRecords(): void {
    this.router.navigate(['/records']);
  }

  /**
   * English: "Dec 4, 2:05 PM" (same as before). German: "4. Dez., 14:05".
   * Sinhala: "දෙසැ 4, 2:05 ප.ව." (Chrome has no Sinhala date rules, so Angular's are used).
   */
  private formatTimestamp(timestamp: number): string {
    this.currentLang(); // read the signal, so the list is re-formatted when the language changes
    return this.lang.formatDateIntl(
      timestamp,
      { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
      'MMM d, h:mm a'
    );
  }

  private nowFormatted(): string {
    return this.formatTimestamp(Date.now());
  }
}