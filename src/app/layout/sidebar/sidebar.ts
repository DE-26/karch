import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs/operators';
import { LayoutService } from '../layout.service';
import {
  X,
  LucideAngularModule,
  LayoutDashboard,
  Upload,
  FileText,
  Layers,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  LayersIcon,
  ChartPie,
  List,
  Search,
  Users,
  Workflow,
  ClipboardCheck,
  LucideTags,
  Route,
  LibraryBig,
  Bookmark
} from 'lucide-angular';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { TranslateModule } from '@ngx-translate/core';
import { LanguageService } from '../../core/language.service';

/** Menu label in every language, sent by the backend, e.g. { en: 'My Reports', de: 'Meine Berichte', ... } */
type MenuLanguageLabels = Record<string, string>;

interface SidebarMenuItem {
  item?: string;
  icon?: string;
  display?: string;
  language?: MenuLanguageLabels;
}

interface SidebarMenuGroup {
  menuGroup: string;
  display?: string;
  language?: MenuLanguageLabels;
  menuItem?: SidebarMenuItem[];
}

type SidebarMenuEntry = SidebarMenuItem | SidebarMenuGroup;

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, LucideAngularModule, TranslateModule],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss'
})
export class Sidebar implements OnInit {
  readonly layout = inject(LayoutService);
  private readonly router = inject(Router);
  private readonly lang = inject(LanguageService);
  readonly logoUrl;
  readonly productName;
  readonly tenantName = signal('');
  appVersion = '';

  // Dynamic menu loaded from the user settings API.
  sidebarMenu: SidebarMenuEntry[] = [];

  private readonly iconRegistry: Record<string, any> = {
    LayoutDashboard,
    Upload,
    FileText,
    Layers,
    Settings,
    PanelLeftClose,
    PanelLeftOpen,
    LayersIcon,
    ChartPie,
    List,
    Search,
    Users,
    Workflow,
    ClipboardCheck,
    LucideTags,
    Route,
    LibraryBig,
    Bookmark
  };

ngOnInit(): void {
  this.loadUserSettings();

  // Load feature configuration
  this.coreApiService.getFeature().subscribe({
    next: (res) => {
      this.AI_SEARCH = this.parseFeatureBoolean(res?.AI_SEARCH);
      this.AI_CLASSIFICATION = this.parseFeatureBoolean(res?.AI_CLASSIFICATION);
      this.CLASSIFICATION_VIEW = this.parseFeatureBoolean(res?.CLASSIFICATION_VIEW);
      this.WORKFLOW = this.parseFeatureBoolean(res?.WORKFLOW);
      if (res?.BUILD_MAJOR_VER && res?.BUILD_BE_VER && res?.BUILD_UI_VER) {
        this.appVersion = `${res.BUILD_MAJOR_VER}.${res.BUILD_BE_VER}.${res.BUILD_UI_VER}`;
      }

    },
    error: (err) => {
      console.error('[Sidebar] Failed to load feature configuration:', err);
    }
  });
}

  private loadUserSettings(): void {
    this.coreApiService.getUserSettings().subscribe({
      next: (res) => {
        // Tenant name comes from the same user-settings response as the menu.
        this.tenantName.set(
          typeof res?.tenant === 'string' ? res.tenant.trim() : ''
        );

        try {
          const rawMenu = res?.menu;

          const parsedMenu: SidebarMenuEntry[] =
            typeof rawMenu === 'string'
              ? JSON.parse(rawMenu)
              : Array.isArray(rawMenu)
                ? rawMenu
                : [];

          this.sidebarMenu = parsedMenu.filter(entry => {
            // Ignore tenant information and other metadata.
            if (!('item' in entry) && !('menuGroup' in entry)) {
              return false;
            }

            if (this.isMenuGroup(entry)) {
              return (
                this.isVisible(entry.display) &&
                !!entry.menuItem?.some(item =>
                  this.isVisible(item.display) && !!item.item
                )
              );
            }

            return !!entry.item && this.isVisible(entry.display);
          });
        } catch (error) {
          console.error('[Sidebar] Failed to parse user menu:', error);
          this.sidebarMenu = [];
        }
      },
      error: (err) => {
        console.error('[Sidebar] Failed to load user settings:', err);
        this.sidebarMenu = [];
      }
    });
  }

  // display: "enable"  -> shown and clickable
  //          "disable" -> shown but not clickable
  //          "hide"    -> not shown at all
  isEnabled(display?: string): boolean {
    return display?.toLowerCase() === 'enable';
  }

  isDisabled(display?: string): boolean {
    return display?.toLowerCase() === 'disable';
  }

  isVisible(display?: string): boolean {
    return this.isEnabled(display) || this.isDisabled(display);
  }

  // A disabled group disables all of its items.
  isItemDisabled(groupDisplay: string | undefined, itemDisplay?: string): boolean {
    return this.isDisabled(groupDisplay) || this.isDisabled(itemDisplay);
  }

  isMenuGroup(entry: SidebarMenuEntry): entry is SidebarMenuGroup {
    return 'menuGroup' in entry;
  }

  /**
   * The label to show for a menu item or group, in the language the user selected.
   * 1. the backend label for the selected language  (language.de -> "Meine Berichte")
   * 2. if that language is missing, the English label (language.en -> "My Reports")
   * 3. if the backend sent no labels at all, the old way: my_reports -> "My Reports"
   */
  getMenuLabel(entry: SidebarMenuEntry): string {
    const labels = entry.language;
    const selected = labels?.[this.lang.current]?.trim();
    if (selected) return selected;

    const english = labels?.['en']?.trim();
    if (english) return english;

    const name = this.isMenuGroup(entry) ? entry.menuGroup : (entry.item ?? '');
    return name
      .replace(/_/g, ' ')
      .replace(/\b\w/g, char => char.toUpperCase());
  }

  // my_bookmark -> /my-bookmark
  getMenuRoute(item: string): string {
    return '/' + item.replace(/_/g, '-');
  }

  getMenuIcon(iconName?: string): any {
    if (!iconName) {
      return FileText;
    }

    return this.iconRegistry[iconName] ?? FileText;
  }

  private parseFeatureBoolean(value: any): boolean {
  if (typeof value === 'boolean') {
    return value;
  }

  return String(value).toLowerCase() === 'true';
}
  constructor(private readonly coreApiService: CoreApiService) {
    this.logoUrl = this.coreApiService.brandingLogo;
    this.productName = this.coreApiService.brandingProductName;

    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.layout.closeNav());
  }

  readonly X = X;

  readonly LayoutDashboard = LayoutDashboard;
  readonly LayersIcon=LayersIcon
  readonly Upload = Upload;
  readonly FileText = FileText;
  readonly Workflow = Workflow;
  readonly ClipboardCheck = ClipboardCheck;
  readonly Layers = Layers;
  readonly Settings = Settings;
  readonly PanelLeftClose = PanelLeftClose;
  readonly PanelLeftOpen = PanelLeftOpen;
  readonly Search = Search;
  readonly Users = Users;
  readonly Route = Route;
  readonly FolderTree = LibraryBig;
  readonly lucideTags = LucideTags;
  readonly BookmarkIcon = Bookmark;
  AI_SEARCH = false;
  AI_CLASSIFICATION = false;
  CLASSIFICATION_VIEW = false;
  WORKFLOW = false;
   
  collapsed = signal(false);

  /** Icon-rail mode: only on desktop; the tablet/phone drawer always shows labels. */
  readonly compact = computed(() => this.collapsed() && !this.layout.isCompact());

  toggleCollapse() {
    this.collapsed.update(v => !v);
  }

  listIcon = List;
  lucideChartPie = ChartPie
}