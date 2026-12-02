import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LucideAngularModule, BookOpen, Search, ChevronDown, ChevronRight,
  ArrowRight, ArrowLeft, Home, Clock3, FileText, Compass, LayoutDashboard,
  Bookmark, Upload, Workflow, ClipboardCheck, FolderOpen, Tags, MessageSquare,
  Settings, ShieldCheck, Lightbulb, LifeBuoy, Menu, X, Download
} from 'lucide-angular';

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

@Component({
  selector: 'app-user-manual',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  templateUrl: './user-manual.html',
  styleUrl: './user-manual.scss'
})
export class UserManual {
  readonly BookOpen = BookOpen;
  readonly Download = Download;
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

  searchTerm = signal('');
  selectedChapterId = signal('welcome');
  selectedSectionId = signal('');
  expandedChapters = signal<string[]>(['getting-started', 'user-interface', 'dashboard']);
  mobileNavOpen = signal(false);

  readonly chapters: ManualChapter[] = [
    {
      id: 'about-this-manual', number: '—', title: 'About this manual',
      summary: 'Introduction, conventions, and general information about this user guide.', icon: BookOpen,
      sections: [
        { id: 'introduction', title: 'Introduction', summary: 'Copyright, trademarks, and important information.', paragraphs: ['Yoors holds the copyright to EverStore. The product may only be copied and used in accordance with the license agreement.', 'EverStore is a product of Yoors. The application name and branding may be customized by individual organizations. The screens and available options may differ depending on the organization’s configuration and the permissions assigned to each user.'], note: 'Every effort has been made to supply accurate documentation. EverStore is continuously developed and can be customized, so your application may look different from the examples in this manual.' },
        { id: 'conventions', title: 'Conventions', summary: 'How information, labels, shortcuts, and navigation paths are presented.', paragraphs: ['Important information is displayed in highlighted boxes. Information notes provide helpful additional details, Please note messages identify things to observe, and Warning messages identify essential information that must be followed to avoid significant restrictions or loss of data.', 'Menu names, buttons, tabs, panels, and fields are written in italics. Headings and key terms are written in bold. Keyboard keys are written in UPPER CASE; keys pressed together are joined by a plus sign, for example CTRL + C.', 'Navigation paths describe the order of menu items and buttons to select. They are separated by pointy brackets, for example Reports > My Report Queue.'] },
        { id: 'general-information', title: 'General information', summary: 'Who this manual is for and how it is organized.', paragraphs: ['This manual is written for everyday EverStore users who add, file, find, and manage documents and records. No technical knowledge is needed. Notes for administrators are marked as such.', 'The guide is organized into getting started, the user interface, reference chapters for the main application areas, and appendices covering function overview, tips, FAQ and troubleshooting, and support.'], note: 'Examples and screenshots use sample documents such as exam results and student record forms. Your document types, metadata fields, and classifications may be different.' }
      ]
    },
    {
      id: 'getting-started', number: '01', title: 'Getting started',
      summary: 'Learn what EverStore does, the key concepts, and how to access your account.', icon: Compass,
      sections: [
        { id: 'about-everstore', title: 'About EverStore', summary: 'An introduction to the EverStore document and records management application.', paragraphs: [
          'EverStore is a web-based document management application for adding, filing, organizing, searching, and accessing your organization’s documents and records in one central location.',
          'The application is accessed through a web browser, so no installation is required. The application name, logo, screens, and available options may vary depending on your organization’s branding and configuration.'
        ], bullets: ['Add documents by uploading them or receive them automatically from watched folders and connected systems.', 'Complete document details and file documents manually or with AI assistance.', 'Find documents using Smart Search, Advanced Search, and saved searches.', 'Browse filed and in-progress documents by collection and classification.', 'Manage workflows, approvals, messages, comments, and reminders.', 'View dashboard information and create reports.'] },
        { id: 'key-concepts', title: 'Key concepts', summary: 'Understand the terms used throughout EverStore.', paragraphs: ['The following terms are used throughout this manual.'], bullets: [
          'Document — A file you add to EverStore, such as a PDF, image, or Word document.',
          'Document type — The kind of document, for example Invoices or Exam Results.',
          'Metadata — Information used to describe and identify a document, such as its title, policy number, or type.',
          'Filing — The process of adding a document and associating it with the relevant metadata.',
          'Record — A document that has been successfully filed in EverStore.',
          'AI Index — Automatically analyses document content and identifies and fills in relevant metadata fields using AI.',
          'Classification — Organizes documents into categories for structured access.',
          'Collection — A ready-made group of documents, for example Invoices by Supplier.',
          'Bookmark — A personal shortcut to documents you use often.',
          'Workflow — A process that sends a document to one or more people for approval.',
          'Task — A document waiting for your approval.',
          'Message — A note that someone mentioned you in, or a reminder you set for yourself.'
        ] },
        { id: 'system-requirements', title: 'System requirements and access', summary: 'What you need before opening EverStore.', paragraphs: ['EverStore is a web-based application and does not require installation. Access is provided through the application address (URL) supplied by your organization.'], bullets: ['A supported web browser.', 'An internet connection.', 'A valid EverStore user account or an organization-approved Single Sign-On (SSO) account.', 'The application URL provided by your organization.'], note: 'EverStore can also be accessed through mobile phones and tablets using a supported web browser.' },
        { id: 'signing-in', title: 'Signing in and out', summary: 'Sign in with your username and password, or use your organization’s configured sign-in method.', paragraphs: ['Open the application address (URL) provided by your organization in a web browser. The sign-in page opens.'], image: 'assets/user-manual/image1.png', imageAlt: 'EverStore sign-in page', steps: ['Open the EverStore address provided by your organization in a web browser.', 'In the Username field, enter your username.', 'In the Password field, enter your password. Select the eye icon to show or hide the password as you type.', 'Select Sign In.'], result: 'The Dashboard opens, and your username appears at the top right of the window.', note: 'Your sign-in method depends on your organization’s configuration. If you cannot sign in, check that CAPS LOCK is off. If the problem continues, contact your administrator.' },
        { id: 'signing-in-sso', title: 'Signing in with Single Sign-On (SSO)', summary: 'Sign in using your organization-approved SSO method.', paragraphs: ['EverStore can be accessed using an organization-approved Single Sign-On (SSO) account when this option is configured by your organization. The supplied draft lists this sign-in method but does not include the detailed sign-in steps.'], note: 'If SSO is unavailable or you cannot sign in, contact your administrator.' },
        { id: 'signing-out', title: 'Signing out', summary: 'End your current EverStore session.', paragraphs: ['The sign-out option ends the current EverStore session and returns you to the sign-in page.'], steps: ['At the top right of the window, locate your user initials and username.', 'Select the sign-out icon beside your username.'], result: 'EverStore ends the session and returns to the sign-in page.', note: 'Sign out when you have finished working, especially when using a shared computer.' },
        { id: 'access-permissions', title: 'Access and permissions', summary: 'Why some menu options, records, or actions may not be available.', paragraphs: ['Access to EverStore features and records is controlled by the permissions assigned to your account. Some menu options, records, or actions may therefore not be available to every user.'], note: 'If an error message appears when you open a file, you may not have permission to open it. Contact your administrator or the designated support team.' },
        { id: 'user-profile', title: 'User profile and account settings', summary: 'Find your profile details and change your password.', paragraphs: ['Your profile name and username are displayed in the top navigation area. The User Profile menu provides account management options, including Change Password.'], image: 'assets/user-manual/image8.png', imageAlt: 'User profile menu with Change Password option' }
      ]
    },
    {
      id: 'user-interface', number: '02', title: 'User interface',
      summary: 'Understand the left navigation menu, top navigation bar, and main content area.', icon: LayoutDashboard,
      sections: [
        { id: 'interface-layout', title: 'Interface layout', summary: 'The three main areas of the EverStore window.', paragraphs: ['The interface displayed after sign-in is divided into three main areas. The layout may vary depending on the page or function selected.'], bullets: ['Left navigation menu — Moves between the main areas of EverStore, such as Records, Filing, and Add Content.', 'Top navigation bar — Provides search, Messages, Settings, and your user profile.', 'Main content area — Displays the page selected in the left navigation menu.'], image: 'assets/user-manual/image5.png', imageAlt: 'EverStore interface showing navigation and dashboard' },
        { id: 'left-navigation', title: 'Left navigation menu', summary: 'Open the main features of EverStore.', paragraphs: ['Select a menu item to open the corresponding page. The currently selected page is highlighted in the menu. The menu items displayed depend on your assigned permissions.'], image: 'assets/user-manual/image6.png', imageAlt: 'EverStore left navigation menu', bullets: ['Dashboard — Opens your home page and shows an overview of activity and recent filings.', 'My Bookmarks — Manage your personal document bookmarks.', 'Add Content — Upload documents or use configured ingestion services.', 'Filing — Manually or AI-index documents and manage filing workflows.', 'Records — Browse, search, and open filed records.', 'Collections — Open ready-made groups of documents.', 'Classification — Browse document classifications.', 'Tasks — View documents awaiting your approval.', 'Reports > My Report Queue — Access submitted reports.'] },
        { id: 'top-navigation', title: 'Top navigation bar', summary: 'Use search and access your messages and account controls.', paragraphs: ['The top navigation bar provides search and user-related controls.'], image: 'assets/user-manual/image7.png', imageAlt: 'EverStore top navigation bar', bullets: ['Smart Search — Enter a word or phrase and press ENTER to search for matching records. Smart Search uses AI to understand the query.', 'Advanced Search — Find records using criteria such as document name, filing user, dates, document type, metadata fields, and document contents. Searches can be saved for reuse.', 'Messages — View colleague mentions and personal reminders. Messages can be archived or marked as unread.', 'Settings — Access application configurations, subject to your permissions.', 'User profile — View your initials and username and open account options such as Change Password.', 'Sign out — End your current EverStore session.'] , note: 'AI-assisted search can return incomplete or inaccurate results. Always review the results before taking action.' },
        { id: 'main-content-area', title: 'Main content area', summary: 'Where the selected page is displayed.', paragraphs: ['The main content area displays the page selected from the left navigation menu. By default, the Dashboard is displayed when you sign in to EverStore.'], image: 'assets/user-manual/image9.png', imageAlt: 'EverStore Dashboard in the main content area' }
      ]
    },
    {
      id: 'dashboard', number: '03', title: 'Dashboard',
      summary: 'Monitor EverStore activity, review recent filings, browse reports, and personalize your dashboard.', icon: LayoutDashboard,
      sections: [
        { id: 'dashboard-overview', title: 'Overview', summary: 'Your home page after signing in.', paragraphs: ['The Dashboard is the first page displayed when you sign in to EverStore. It provides an overview of EverStore activity and lists your most recently filed documents.', 'The Dashboard is organized into panels. You can rearrange the panels to suit your preferences; EverStore saves your layout to your account.'], image: 'assets/user-manual/image2.png', imageAlt: 'EverStore Dashboard overview' },
        { id: 'dashboard-panels', title: 'Dashboard panels', summary: 'Understand the information shown in each panel.', paragraphs: ['Each Dashboard panel displays a specific set of information.'], bullets: ['Concurrent Users — A line graph showing how many users were using EverStore at the same time.', 'Total Documents — The current number of documents in EverStore and the number of document types.', 'Storage Used — The amount of storage in use and its share of total capacity.', 'Actions — The number of actions users carried out this month, such as searching, viewing, editing, and filing.', 'Document Ingestion Trends (Monthly) — The number of documents added to EverStore in each month.', 'Document Classification Breakdown — A doughnut chart showing how documents are divided between document types.', 'Recent Activity — The documents you filed most recently.'] , image: 'assets/user-manual/image9.png', imageAlt: 'Dashboard panels and charts' },
        { id: 'summary-panels', title: 'Summary panels', summary: 'Concurrent users, document totals, storage, and monthly actions.', paragraphs: ['The Dashboard summary panels provide a quick view of EverStore usage. Concurrent Users shows how many users were using EverStore at the same time. Total Documents shows the current document count and number of document types. Storage Used shows the amount of storage in use and its share of total capacity. Actions shows the number of actions users carried out this month, such as searching, viewing, editing, and filing.'], image: 'assets/user-manual/image11.png', imageAlt: 'Concurrent Users summary panel' },
        { id: 'ingestion-trends', title: 'Document Ingestion Trends (Monthly)', summary: 'See how many documents were added in each month.', paragraphs: ['The Document Ingestion Trends panel shows how many documents were added to EverStore in each month. Each bar represents one month. Point to a bar to view the exact number of documents added during that month.'], image: 'assets/user-manual/image15.png', imageAlt: 'Document Ingestion Trends monthly chart' },
        { id: 'classification-breakdown', title: 'Document Classification Breakdown', summary: 'See the share of documents in each document type.', paragraphs: ['The Document Classification Breakdown panel uses a doughnut chart to show how documents are divided between document types. Each colored segment represents a document type, while the figure in the center shows the percentage of documents that have been classified. A legend identifies each document type and its percentage of all documents.'], image: 'assets/user-manual/image16.png', imageAlt: 'Document Classification Breakdown chart', note: 'Document types are created in Settings. Users with the necessary permissions can create new document types.' },
        { id: 'recent-activity', title: 'Recent Activity', summary: 'Quickly open documents you filed recently.', paragraphs: ['The Recent Activity panel displays the most recently filed documents, with the latest filing shown at the top. Use this panel to quickly access a recently filed document or open the Records page.'], image: 'assets/user-manual/image17.png', imageAlt: 'Recent Activity panel', steps: ['In the left navigation menu, select Dashboard.', 'In the Recent Activity panel, click the document you want to open.'], result: 'The selected record opens. To view all records, select Open records in the Recent Activity panel.', note: 'Recent Activity lists only the files that you filed.' },
        { id: 'reports-on-dashboard', title: 'Reports on the Dashboard', summary: 'Understand how report panels appear on the Dashboard.', paragraphs: ['Reports pinned from the My Reports page appear on the Dashboard as additional panels alongside the default Dashboard panels. These panels display key figures from each report, allowing you to view important report information directly from the Dashboard.'] },
        { id: 'browse-reports', title: 'Browse reports', summary: 'Open My Reports from the Dashboard.', paragraphs: ['The Browse reports option opens the My Reports page, where you can view available report templates and existing reports. Report categories in the supplied manual include Filing Health, Classification Mix, Potential Aging, Legal Hold, Use Activity, Search of Demand, and Record Access.'], image: 'assets/user-manual/image23.png', steps: ['At the top right of the Dashboard, select Browse reports.'], result: 'The My Reports page opens.' },
        { id: 'pinned-reports', title: 'Pinned reports', summary: 'Display report figures as additional Dashboard panels.', paragraphs: ['You can pin newly created reports or previously created reports available in the My Report Queue. Pinned reports appear on the Dashboard alongside the default panels.'], steps: ['Navigate to the My Reports page.', 'Create a report using an available template, or locate an existing report in Reports > My Report Queue.', 'Select the pin option for the report you want to display on the Dashboard.'], result: 'The selected report appears on the Dashboard as an additional panel.', note: 'You can select Unpin on an individual panel, or Unpin all to remove all pinned report panels. The original reports are not deleted.' },
        { id: 'dashboard-layout', title: 'Changing the layout', summary: 'Rearrange panels or restore the original layout.', paragraphs: ['Dashboard panels can be rearranged to make frequently used information easier to access. EverStore saves your preferred layout to your account; changes do not affect other users.'], steps: ['Find the panel handle (the dotted icon at the top right of the panel).', 'Drag the panel to a new position.', 'Release the mouse button.'], result: 'The panel stays in its new position, and EverStore saves the updated layout to your account.', note: 'To restore the original arrangement, select Reset layout. This changes only your own Dashboard.' }
      ]
    },
    { id: 'my-bookmarks', number: '04', title: 'My Bookmarks', summary: 'Manage personal shortcuts to frequently used documents.', icon: Bookmark, sections: [
      { id: 'bookmark-overview', title: 'Overview', summary: 'Understand and manage your bookmarks.' },
      { id: 'view-bookmarked-documents', title: 'Viewing the documents in a bookmark', summary: 'Open documents saved in a bookmark.' },
      { id: 'add-bookmark-records', title: 'Adding a bookmark from Records', summary: 'Save a record for quick access.' },
      { id: 'add-edit-bookmarks', title: 'Adding and editing bookmarks', summary: 'Create or update a bookmark.' }
    ] },
    { id: 'add-content', number: '05', title: 'Add Content', summary: 'Add documents to EverStore using the available ingestion options.', icon: Upload, sections: [
      { id: 'add-content-overview', title: 'Overview', summary: 'Introduction to adding content.' },
      { id: 'upload-documents', title: 'Upload Documents', summary: 'Upload documents to EverStore.' },
      { id: 'filesystem-watchers', title: 'Filesystem Watchers', summary: 'Receive documents from watched folders.' },
      { id: 'api-ingestion', title: 'API Ingestion Service', summary: 'Receive documents from connected systems.' }
    ] },
    { id: 'filing', number: '06', title: 'Filing', summary: 'Complete document details and file documents manually or with AI assistance.', icon: FileText, sections: [
      { id: 'filing-overview', title: 'Overview', summary: 'Introduction to the filing area.' },
      { id: 'filing-screen', title: 'The Filing screen', summary: 'Understand the Filing screen.' },
      { id: 'filing-document', title: 'Filing a document', summary: 'File a document in EverStore.' },
      { id: 'filing-fields', title: 'Required and optional fields', summary: 'Understand document metadata fields.' },
      { id: 'ai-index', title: 'AI Index', summary: 'Use AI to identify document metadata.' },
      { id: 'filing-comments', title: 'Comments', summary: 'Add comments to a document.' },
      { id: 'start-workflow-filing', title: 'Starting a workflow', summary: 'Start an approval workflow from Filing.' }
    ] },
    { id: 'records', number: '07', title: 'Records', summary: 'Find, open, and manage filed records.', icon: FolderOpen, sections: [
      { id: 'records-page', title: 'The Records page', summary: 'Browse and search filed records.' },
      { id: 'opening-record', title: 'Opening a record', summary: 'Open an individual record.' },
      { id: 'record-view', title: 'The record view', summary: 'Understand the record view.' },
      { id: 'metadata-edit-history', title: 'Metadata, Edit, and History', summary: 'Review record metadata and history.' }
    ] },
    { id: 'collections', number: '08', title: 'Collections', summary: 'Browse ready-made groups of documents.', icon: FolderOpen, sections: [
      { id: 'collections-overview', title: 'Overview', summary: 'Introduction to collections.' },
      { id: 'opening-collection', title: 'Opening a collection', summary: 'Open a collection and browse its documents.' }
    ] },
    { id: 'classification', number: '09', title: 'Classification', summary: 'Browse document classifications.', icon: Tags, sections: [
      { id: 'classification-overview', title: 'Overview', summary: 'Introduction to classification.' },
      { id: 'browse-classification', title: 'Browsing by classification', summary: 'Browse records by classification.' }
    ] },
    { id: 'tasks', number: '10', title: 'Tasks', summary: 'Review documents assigned to you for approval.', icon: ClipboardCheck, sections: [
      { id: 'tasks-overview', title: 'Overview', summary: 'Introduction to Tasks.' },
      { id: 'approve-reject-task', title: 'Approving or rejecting a task', summary: 'Respond to an approval task.' }
    ] },
    { id: 'workflows', number: '11', title: 'Workflows', summary: 'Understand approval workflows and how to respond to them.', icon: Workflow, sections: [
      { id: 'workflows-overview', title: 'Overview', summary: 'Introduction to workflows.' },
      { id: 'serial-parallel', title: 'Serial and parallel approval', summary: 'Understand serial and parallel approval.' },
      { id: 'starting-workflow', title: 'Starting a workflow', summary: 'Start a workflow.' },
      { id: 'responding-workflow', title: 'Responding to a workflow', summary: 'Respond to a workflow request.' },
      { id: 'following-workflow', title: 'Following a workflow', summary: 'Follow workflow progress.' }
    ] },
    { id: 'search', number: '12', title: 'Search', summary: 'Find records using Smart Search, Advanced Search, and saved searches.', icon: Search, sections: [
      { id: 'smart-search', title: 'Smart Search', summary: 'Find records using natural-language search.' },
      { id: 'advanced-search', title: 'Advanced search', summary: 'Search using specific criteria.' },
      { id: 'saved-search', title: 'Saved search', summary: 'Save criteria and reuse a search.' }
    ] },
    { id: 'reports', number: '13', title: 'Reports', summary: 'Create, view, and submit reports.', icon: FileText, sections: [
      { id: 'my-report-queue', title: 'My Report Queue', summary: 'Access submitted reports.' },
      { id: 'opening-report', title: 'Opening a report', summary: 'Open an existing report.' },
      { id: 'submitting-report', title: 'Submitting a report', summary: 'Submit a report.' }
    ] },
    { id: 'messages', number: '14', title: 'Messages', summary: 'Read mentions, archive messages, and set reminders.', icon: MessageSquare, sections: [
      { id: 'messages-page', title: 'The Messages page', summary: 'Understand the Messages page.' },
      { id: 'read-archive-messages', title: 'Reading and archiving messages', summary: 'Read and archive messages.' },
      { id: 'setting-reminder', title: 'Setting a reminder', summary: 'Create a personal reminder.' }
    ] },
    { id: 'settings', number: '15', title: 'Settings', summary: 'Access application settings based on your permissions.', icon: Settings, sections: [
      { id: 'settings-overview', title: 'Overview', summary: 'Introduction to Settings.' }
    ] },
    { id: 'appendix-a', number: 'A', title: 'Appendix A — Function overview', summary: 'Quick reference to EverStore functions.', icon: FileText, sections: [{ id: 'function-overview', title: 'Function overview', summary: 'Quick reference to application functions.' }] },
    { id: 'appendix-b', number: 'B', title: 'Appendix B — Tips', summary: 'Helpful tips for working with EverStore.', icon: Lightbulb, sections: [{ id: 'tips', title: 'Tips', summary: 'Helpful tips for everyday use.' }] },
    { id: 'appendix-c', number: 'C', title: 'Appendix C — FAQ and troubleshooting', summary: 'Frequently asked questions and troubleshooting guidance.', icon: ShieldCheck, sections: [{ id: 'faq', title: 'FAQ and troubleshooting', summary: 'Frequently asked questions and troubleshooting.' }] },
    { id: 'appendix-d', number: 'D', title: 'Appendix D — Support', summary: 'Find support information.', icon: LifeBuoy, sections: [{ id: 'support', title: 'Support', summary: 'Support information.' }] },
    { id: 'appendix-e', number: 'E', title: 'Appendix E — Document history', summary: 'Review manual version history.', icon: Clock3, sections: [{ id: 'document-history', title: 'Document history', summary: 'Manual version history.' }] }
  ];

  readonly popularTopics = [
    { title: 'Getting started', description: 'Sign in and learn the basics of EverStore.', chapter: 'getting-started', section: 'signing-in', icon: Compass, tone: 'blue' },
    { title: 'Explore the Dashboard', description: 'Understand panels, recent activity, and reports.', chapter: 'dashboard', section: 'dashboard-overview', icon: LayoutDashboard, tone: 'purple' },
    { title: 'Find your documents', description: 'Learn about the navigation and search tools.', chapter: 'user-interface', section: 'top-navigation', icon: Search, tone: 'green' }
  ];

  readonly filteredChapters = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    if (!query) return this.chapters;
    return this.chapters.map(chapter => {
      const chapterMatches = chapter.title.toLowerCase().includes(query);
      return {
        ...chapter,
        sections: chapterMatches ? chapter.sections : chapter.sections.filter(section =>
          `${section.title} ${section.summary}`.toLowerCase().includes(query)
        )
      };
    }).filter(chapter => chapter.sections.length > 0);
  });

  readonly selectedChapter = computed(() => this.chapters.find(c => c.id === this.selectedChapterId()) ?? null);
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
