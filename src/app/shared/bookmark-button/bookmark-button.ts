import { Component, ElementRef, HostBinding, Input, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Bookmark, Folder, FolderTree, Check } from 'lucide-angular';
import { BookmarkService } from '../../../service/BookmarkService/bookmark-service';

export interface BookmarkDoc {
  id: string;
  fileName: string;
  docType?: string;
}

/**
 * Reusable bookmark button with a menu for organizing saved documents.
 * Use it on ANY page that lists a document:
 *
 *   <app-bookmark-button [doc]="{ id: row.id, fileName: row.title }"></app-bookmark-button>
 */
@Component({
  selector: 'app-bookmark-button',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <button
      type="button"
      class="bm-btn"
      [class.on]="inAny()"
      [class.with-label]="showLabel"
      [title]="inAny() ? 'Saved — click to manage' : 'Bookmark / Add to bookmark'"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      (click)="toggle($event)">
      <lucide-icon [img]="Bookmark" [size]="size" [attr.fill]="inAny() ? 'currentColor' : 'none'"></lucide-icon>
      <span *ngIf="showLabel">{{ inAny() ? 'Saved' : 'Bookmark' }}</span>
    </button>

    <div
      class="bm-menu"
      role="menu"
      *ngIf="open()"
      [style.top.px]="position().top"
      [style.left.px]="position().left"
      (click)="$event.stopPropagation()">

      <button class="bm-item" role="menuitem">
        <lucide-icon [img]="Bookmark" [size]="15" [attr.fill]="isBookmarked() ? 'currentColor' : 'none'"></lucide-icon>
        <span>{{ isBookmarked() ? 'Remove bookmark' : 'Bookmark' }}</span>
      </button>

      <div class="bm-divider"></div>
      <div class="bm-label">Add to bookmark</div>

      <div class="bm-folder" *ngFor="let folder of userCollections()">
        <button type="button" class="bm-item" role="menuitem" (click)="expandedFolder.set(expandedFolder() === folder.name ? null : folder.name); $event.stopPropagation()">
          <lucide-icon [img]="Folder" [size]="15"></lucide-icon>
          <span>{{ folder.name }}</span>
          <span class="bm-arrow">{{ expandedFolder() === folder.name ? '⌄' : '›' }}</span>
        </button>

        <div class="bm-sub" *ngIf="expandedFolder() === folder.name">
          <button type="button" class="bm-item" role="menuitem" (click)="toggleInCollection(folder.name, undefined, $event)">
            <lucide-icon [img]="Check" [size]="14" [style.visibility]="has(folder.name) ? 'visible' : 'hidden'"></lucide-icon>
            <span>Save in {{ folder.name }}</span>
          </button>
          <button
            type="button"
            class="bm-item"
            role="menuitem"
            *ngFor="let sub of folder.subfolders"
            (click)="toggleInCollection(folder.name, sub.name, $event)">
            <lucide-icon [img]="Check" [size]="14" [style.visibility]="has(folder.name, sub.name) ? 'visible' : 'hidden'"></lucide-icon>
            <span>{{ sub.name }}</span>
          </button>
          <span class="bm-empty" *ngIf="folder.subfolders.length === 0">No subfolders</span>
        </div>
      </div>

      <span class="bm-empty" *ngIf="userCollections().length === 0">
        No bookmarks yet. <br>Create one in <strong>My Bookmark</strong>.
      </span>
    </div>
  `,
  styles: [`
    :host { display: inline-flex; position: relative; }

    .bm-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      padding: 4px; border: none; border-radius: 6px; background: transparent;
      color: var(--text-light, #94a3b8); line-height: 1; cursor: pointer;
      transition: color .15s ease, background .15s ease;
    }
    .bm-btn:hover { color: #f59e0b; }
    .bm-btn.on { color: #f59e0b; }
    .bm-btn.with-label {
      padding: 0 10px; height: 30px; border: 1px solid var(--panel-border, #e2e8f0);
      background: #fff; color: var(--text-primary, #0f172a); font-size: 12px;
    }
    .bm-btn.with-label.on { color: #b45309; background: #fef3c7; border-color: #fde68a; }

   
    .bm-menu {
      position: fixed;
      z-index: 1000;
      box-sizing: border-box;
      width: min(230px, calc(100vw - 16px));
      max-height: calc(100vh - 16px);
      overflow-y: auto;
      padding: 5px;
      border: 1px solid var(--panel-border, #e2e8f0);
      border-radius: 8px;
      background: #fff;
      box-shadow: 0 8px 24px rgba(15, 23, 42, .16);
      text-align: left;
      cursor: default;
    }

    .bm-item {
      display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px;
      padding: 0 8px; border: 0; border-radius: 5px; background: transparent;
      color: var(--text-primary, #0f172a); font-size: 12px; text-align: left;
    }
    .bm-item span:nth-child(2) { flex: 1; }
    
    .bm-arrow { margin-left: auto; color: var(--text-secondary, #64748b); font-size: 16px; line-height: 1; }
    .bm-divider { height: 1px; margin: 4px 0; background: var(--panel-border, #e2e8f0); }
    .bm-label { padding: 4px 8px; color: var(--text-secondary, #64748b); font-size: 10px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
    .bm-sub { margin: 0 0 4px 12px; padding: 3px; border-left: 1px solid var(--panel-border, #e2e8f0); }
    .bm-empty { display: block; padding: 8px; color: var(--text-secondary, #64748b); font-size: 11px; }
  `]
})
export class BookmarkButton implements OnDestroy {

  @Input({ required: true }) doc!: BookmarkDoc;
  @Input() showLabel = false;
  @Input() size = 16;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly bookmarks = inject(BookmarkService);

  readonly Bookmark = Bookmark;
  readonly Folder = Folder;
  readonly FolderTree = FolderTree;
  readonly Check = Check;

  readonly open = signal(false);
  readonly position = signal({ top: 8, left: 8 });
  readonly expandedFolder = signal<string | null>(null);

  readonly userCollections = computed(() =>
    this.bookmarks.collections().filter(folder => folder.name.toLowerCase() !== 'bookmark')
  );

  // host classes -> parent scss can keep the icon visible when saved / menu open
  @HostBinding('class.saved') get saved(): boolean { return this.inAny(); }
  @HostBinding('class.open') get isOpen(): boolean { return this.open(); }

  // capture phase => closes even when a row/button stops propagation
  private readonly onDocClick = (event: Event): void => {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  };
  private readonly onScroll = (event: Event): void => {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  };
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this.close();
  };

  constructor() {
    document.addEventListener('click', this.onDocClick, true);
    document.addEventListener('keydown', this.onKey);
    window.addEventListener('scroll', this.onScroll, true);
    window.addEventListener('resize', this.close);
  }

  ngOnDestroy(): void {
    document.removeEventListener('click', this.onDocClick, true);
    document.removeEventListener('keydown', this.onKey);
    window.removeEventListener('scroll', this.onScroll, true);
    window.removeEventListener('resize', this.close);
  }

  inAny(): boolean {
    return !!this.doc && this.bookmarks.isInAnyCollection(this.doc.id);
  }

  isBookmarked(): boolean {
    return !!this.doc && this.bookmarks.isBookmarked(this.doc.id);
  }

  has(folder: string, subfolder?: string): boolean {
    return this.bookmarks.isInCollection(this.doc.id, folder, subfolder);
  }

 


  toggle(event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    if (this.open()) {
      this.close();
      return;
    }

    this.bookmarks.reload();

    const button = event.currentTarget as HTMLElement;
    const rect = button.getBoundingClientRect();

    const menuWidth = Math.min(230, window.innerWidth - 16);
    const gap = 6;
    const edgePadding = 8;

    // Prefer opening to the right of the bookmark button.
    let left = rect.right + gap;

    // If there is not enough room, open to the left.
    if (left + menuWidth > window.innerWidth - edgePadding) {
      left = rect.left - menuWidth - gap;
    }

    // Keep the popup inside the viewport horizontally.
    left = Math.max(
      edgePadding,
      Math.min(left, window.innerWidth - menuWidth - edgePadding)
    );

    // Initially align the popup with the bookmark button.
    const estimatedMenuHeight = Math.min(
      320,
      window.innerHeight - edgePadding * 2
    );

    let top = rect.top;

    // Move upwards if the estimated menu would exceed the viewport.
    if (top + estimatedMenuHeight > window.innerHeight - edgePadding) {
      top = window.innerHeight - estimatedMenuHeight - edgePadding;
    }

    top = Math.max(edgePadding, top);

    this.position.set({ top, left });
    this.expandedFolder.set(null);
    this.open.set(true);
  }


  toggleBookmark(event: Event): void {
    event.stopPropagation();
    this.bookmarks.toggle(this.doc);
    this.close();
  }

  toggleInCollection(folder: string, subfolder: string | undefined, event: Event): void {
    event.stopPropagation();
    if (this.has(folder, subfolder)) {
      this.bookmarks.removeFromCollection(this.doc.id, folder, subfolder);
    } else {
      this.bookmarks.addToCollection(this.doc, folder, subfolder);
    }
    this.close();
  }

  readonly close = (): void => {
    this.open.set(false);
    this.expandedFolder.set(null);
  };
}
