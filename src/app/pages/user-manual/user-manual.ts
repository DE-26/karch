import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { merge } from 'rxjs';
import { scan, startWith } from 'rxjs/operators';
import {
  LucideAngularModule, BookOpen, Search, ChevronDown, ChevronRight,
  ArrowRight, ArrowLeft, Home, Clock3, FileText, Compass, LayoutDashboard,
  Bookmark, Upload, Workflow, ClipboardCheck, FolderOpen, Tags, MessageSquare,
  Settings, ShieldCheck, Lightbulb, LifeBuoy, Menu, X, Download
} from 'lucide-angular';

/** A section after its texts were translated (this is what the template uses). */
interface ManualSection {
  id: string;
  title: string;
  summary: string;
  paragraphs?: string[];
  bullets?: string[];
  steps?: string[];
  result?: string;
  note?: string;
  image?: string;
  imageAlt?: string;
}
interface ManualChapter {
  id: string;
  number: string;
  title: string;
  summary: string;
  icon: any;
  sections: ManualSection[];
}

/** Structure only (ids, images, icons). ALL texts live in en.json / de.json under USER_MANUAL.CHAPTERS.<id>... */
interface SectionDef { id: string; image?: string; }
interface ChapterDef { id: string; number: string; icon: any; sections: SectionDef[]; }

const CHAPTER_DEFS: ChapterDef[] = [
  { id: 'about-this-manual', number: '—', icon: BookOpen, sections: [
    { id: 'introduction' }, { id: 'conventions' }, { id: 'general-information' }
  ] },
  { id: 'getting-started', number: '01', icon: Compass, sections: [
    { id: 'about-everstore' }, { id: 'key-concepts' }, { id: 'system-requirements' },
    { id: 'signing-in', image: 'assets/user-manual/image1.png' },
    { id: 'signing-in-sso' }, { id: 'signing-out' }, { id: 'access-permissions' },
    { id: 'user-profile', image: 'assets/user-manual/image8.png' }
  ] },
  { id: 'user-interface', number: '02', icon: LayoutDashboard, sections: [
    { id: 'interface-layout', image: 'assets/user-manual/image5.png' },
    { id: 'left-navigation', image: 'assets/user-manual/image6.png' },
    { id: 'top-navigation', image: 'assets/user-manual/image7.png' },
    { id: 'main-content-area', image: 'assets/user-manual/image9.png' }
  ] },
  { id: 'dashboard', number: '03', icon: LayoutDashboard, sections: [
    { id: 'dashboard-overview', image: 'assets/user-manual/image2.png' },
    { id: 'dashboard-panels', image: 'assets/user-manual/image9.png' },
    { id: 'summary-panels', image: 'assets/user-manual/image11.png' },
    { id: 'ingestion-trends', image: 'assets/user-manual/image15.png' },
    { id: 'classification-breakdown', image: 'assets/user-manual/image16.png' },
    { id: 'recent-activity', image: 'assets/user-manual/image17.png' },
    { id: 'reports-on-dashboard' },
    { id: 'browse-reports', image: 'assets/user-manual/image23.png' },
    { id: 'pinned-reports' },
    { id: 'dashboard-layout' }
  ] },
  { id: 'my-bookmarks', number: '04', icon: Bookmark, sections: [
    { id: 'bookmark-overview' }, { id: 'view-bookmarked-documents' }, { id: 'add-bookmark-records' }, { id: 'add-edit-bookmarks' }
  ] },
  { id: 'add-content', number: '05', icon: Upload, sections: [
    { id: 'add-content-overview' }, { id: 'upload-documents' }, { id: 'filesystem-watchers' }, { id: 'api-ingestion' }
  ] },
  { id: 'filing', number: '06', icon: FileText, sections: [
    { id: 'filing-overview' }, { id: 'filing-screen' }, { id: 'filing-document' }, { id: 'filing-fields' },
    { id: 'ai-index' }, { id: 'filing-comments' }, { id: 'start-workflow-filing' }
  ] },
  { id: 'records', number: '07', icon: FolderOpen, sections: [
    { id: 'records-page' }, { id: 'opening-record' }, { id: 'record-view' }, { id: 'metadata-edit-history' }
  ] },
  { id: 'collections', number: '08', icon: FolderOpen, sections: [
    { id: 'collections-overview' }, { id: 'opening-collection' }
  ] },
  { id: 'classification', number: '09', icon: Tags, sections: [
    { id: 'classification-overview' }, { id: 'browse-classification' }
  ] },
  { id: 'tasks', number: '10', icon: ClipboardCheck, sections: [
    { id: 'tasks-overview' }, { id: 'approve-reject-task' }
  ] },
  { id: 'workflows', number: '11', icon: Workflow, sections: [
    { id: 'workflows-overview' }, { id: 'serial-parallel' }, { id: 'starting-workflow' },
    { id: 'responding-workflow' }, { id: 'following-workflow' }
  ] },
  { id: 'search', number: '12', icon: Search, sections: [
    { id: 'smart-search' }, { id: 'advanced-search' }, { id: 'saved-search' }
  ] },
  { id: 'reports', number: '13', icon: FileText, sections: [
    { id: 'my-report-queue' }, { id: 'opening-report' }, { id: 'submitting-report' }
  ] },
  { id: 'messages', number: '14', icon: MessageSquare, sections: [
    { id: 'messages-page' }, { id: 'read-archive-messages' }, { id: 'setting-reminder' }
  ] },
  { id: 'settings', number: '15', icon: Settings, sections: [{ id: 'settings-overview' }] },
  { id: 'appendix-a', number: 'A', icon: FileText, sections: [{ id: 'function-overview' }] },
  { id: 'appendix-b', number: 'B', icon: Lightbulb, sections: [{ id: 'tips' }] },
  { id: 'appendix-c', number: 'C', icon: ShieldCheck, sections: [{ id: 'faq' }] },
  { id: 'appendix-d', number: 'D', icon: LifeBuoy, sections: [{ id: 'support' }] },
  { id: 'appendix-e', number: 'E', icon: Clock3, sections: [{ id: 'document-history' }] }
];

/** `testId` keeps the old English title so the data-testid values stay the same in every language. */
const POPULAR_TOPIC_DEFS = [
  { key: 'GETTING_STARTED', testId: 'Getting started', chapter: 'getting-started', section: 'signing-in', icon: Compass, tone: 'blue' },
  { key: 'DASHBOARD', testId: 'Explore the Dashboard', chapter: 'dashboard', section: 'dashboard-overview', icon: LayoutDashboard, tone: 'purple' },
  { key: 'FIND_DOCUMENTS', testId: 'Find your documents', chapter: 'user-interface', section: 'top-navigation', icon: Search, tone: 'green' }
];

@Component({
  selector: 'app-user-manual',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, TranslateModule],
  templateUrl: './user-manual.html',
  styleUrl: './user-manual.scss'
})
export class UserManual {
  readonly BookOpen = BookOpen;
  readonly Download = Download;
  // NOTE: this PDF is the English manual. A German PDF would need its own file.
  readonly manualPdfUrl = "assets/user-manual/EverStore_User_Manual.pdf";
  readonly Search = Search;
  readonly ChevronDown = ChevronDown;
  readonly ChevronRight = ChevronRight;
  readonly ArrowRight = ArrowRight;
  readonly ArrowLeft = ArrowLeft;
  readonly Home = Home;
  readonly Clock3 = Clock3;
  readonly FileText = FileText;
  readonly Menu = Menu;
  readonly X = X;
  readonly LifeBuoy = LifeBuoy;

  private readonly translate = inject(TranslateService);

  /** Changes every time the language (or the loaded translations) change, so the computed values below refresh. */
  private readonly langTick = toSignal(
    merge(
      this.translate.onLangChange,
      this.translate.onTranslationChange,
      this.translate.onDefaultLangChange
    ).pipe(scan(n => n + 1, 0), startWith(0)),
    { initialValue: 0 }
  );

  searchTerm = signal('');
  selectedChapterId = signal('welcome');
  selectedSectionId = signal('');
  expandedChapters = signal<string[]>(['getting-started', 'user-interface', 'dashboard']);
  mobileNavOpen = signal(false);

  // ---- translation helpers ----
  private text(key: string): string {
    const value = this.translate.instant(key);
    return typeof value === 'string' ? value : key;
  }

  /** Optional text: undefined when the key does not exist. */
  private optText(key: string): string | undefined {
    const value = this.translate.instant(key);
    return typeof value === 'string' && value !== key ? value : undefined;
  }

  /** Optional list (paragraphs, bullets, steps): undefined when the key does not exist. */
  private list(key: string): string[] | undefined {
    const value = this.translate.instant(key);
    return Array.isArray(value) ? value : undefined;
  }

  readonly chapters = computed<ManualChapter[]>(() => {
    this.langTick(); // re-run when the language changes
    return CHAPTER_DEFS.map(def => {
      const base = `USER_MANUAL.CHAPTERS.${def.id}`;
      return {
        id: def.id,
        number: def.number,
        icon: def.icon,
        title: this.text(`${base}.TITLE`),
        summary: this.text(`${base}.SUMMARY`),
        sections: def.sections.map(s => {
          const sb = `${base}.SECTIONS.${s.id}`;
          return {
            id: s.id,
            image: s.image,
            title: this.text(`${sb}.TITLE`),
            summary: this.text(`${sb}.SUMMARY`),
            paragraphs: this.list(`${sb}.PARAGRAPHS`),
            bullets: this.list(`${sb}.BULLETS`),
            steps: this.list(`${sb}.STEPS`),
            result: this.optText(`${sb}.RESULT`),
            note: this.optText(`${sb}.NOTE`),
            imageAlt: this.optText(`${sb}.IMAGE_ALT`)
          };
        })
      };
    });
  });

  readonly popularTopics = computed(() => {
    this.langTick();
    return POPULAR_TOPIC_DEFS.map(def => ({
      ...def,
      title: this.text(`USER_MANUAL.POPULAR_TOPICS.${def.key}.TITLE`),
      description: this.text(`USER_MANUAL.POPULAR_TOPICS.${def.key}.DESCRIPTION`)
    }));
  });

  readonly filteredChapters = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    const chapters = this.chapters();
    if (!query) return chapters;
    return chapters.map(chapter => {
      const chapterMatches = chapter.title.toLowerCase().includes(query);
      return {
        ...chapter,
        sections: chapterMatches ? chapter.sections : chapter.sections.filter(section =>
          `${section.title} ${section.summary}`.toLowerCase().includes(query)
        )
      };
    }).filter(chapter => chapter.sections.length > 0);
  });

  readonly selectedChapter = computed(() => this.chapters().find(c => c.id === this.selectedChapterId()) ?? null);
  readonly selectedSection = computed(() => this.selectedChapter()?.sections.find(s => s.id === this.selectedSectionId()) ?? null);
  readonly isWelcome = computed(() => this.selectedChapterId() === 'welcome');

  selectChapter(chapter: ManualChapter): void {
    this.selectedChapterId.set(chapter.id);
    this.selectedSectionId.set(chapter.sections[0]?.id ?? '');
    this.mobileNavOpen.set(false);
    this.expandedChapters.update(items => items.includes(chapter.id) ? items : [...items, chapter.id]);
  }

  selectSection(chapter: ManualChapter, section: ManualSection): void {
    this.selectedChapterId.set(chapter.id);
    this.selectedSectionId.set(section.id);
    this.mobileNavOpen.set(false);
  }

  toggleChapter(id: string, event: Event): void {
    event.stopPropagation();
    this.expandedChapters.update(items => items.includes(id) ? items.filter(item => item !== id) : [...items, id]);
  }

  isExpanded(id: string): boolean { return this.expandedChapters().includes(id); }

  openTopic(topic: { chapter: string; section: string }): void {
    this.selectedChapterId.set(topic.chapter);
    this.selectedSectionId.set(topic.section);
    this.mobileNavOpen.set(false);
  }

  clearSearch(): void { this.searchTerm.set(''); }
}