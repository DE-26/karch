import { CommonModule } from '@angular/common';
import { Component, ElementRef, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { DragDropModule } from '@angular/cdk/drag-drop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatCardModule } from '@angular/material/card';
import { MatRippleModule } from '@angular/material/core';
import { MatListModule } from '@angular/material/list';
import { BehaviorSubject} from 'rxjs';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
// AG Grid modules

import { MatDialogRef } from '@angular/material/dialog';


import { MatSnackBar } from '@angular/material/snack-bar';
import { ThemeService } from '../../../service/themeService/theme.service';
import { BRAND_ADVANCED_MAP, BrandDetails, BrandingFavicon, BrandSummary, CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { ToastService } from '../../../service/ToastService/toast-service';
import { LucideAngularModule, RefreshCw, Save, Upload, X,ArrowLeft } from 'lucide-angular';




interface ThemeVar {
  /** translation KEY of the label shown next to the colour picker */
  labelKey: string;
  cssVar: string;
  default: string;
  current: string;
  showPicker?: boolean;
  /** Advanced only: key inside pp-im-color.advanced.<group> */
  jsonKey?: string;
  /** Advanced only: saved to XML only when loaded from it or edited by the user */
  explicit?: boolean;
  /** Basic only: saved/applied only when the user sets it (otherwise derived from Primary) */
  optional?: boolean;
}

interface ThemeGroup {
  /** Internal name used by the code (NOT shown to the user, do not translate) */
  group: string;
  /** translation KEY of the group title shown to the user */
  titleKey: string;
  /** Advanced only: group key inside pp-im-color.advanced (e.g. 'sidebar') */
  key?: string;
  variables: ThemeVar[];
}

/** Builds an advanced ThemeVar; the css variable comes from BRAND_ADVANCED_MAP. */
function advVar(group: string, jsonKey: string, labelKey: string, fallback: string): ThemeVar {
  const cssKey = BRAND_ADVANCED_MAP[group][jsonKey];
  return { labelKey, jsonKey, cssVar: `--${cssKey}`, default: fallback, current: fallback };
}


@Component({
  selector: 'app-branding-settings',
  imports: [
    CommonModule,
    FormsModule,
    DragDropModule,    
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatListModule,
    MatCardModule,
    MatRippleModule,
    LucideAngularModule,
    TranslateModule
  ],
  templateUrl: './branding-settings.component.html',
  styleUrls: ['./branding-settings.component.scss']
})
export class BrandingSettingsComponent {
  readonly RefreshCw = RefreshCw;
  readonly Save = Save;
  readonly Upload = Upload;
  readonly X = X;
  readonly ArrowLeft = ArrowLeft;   

  

  @ViewChild('logoInput') logoInput!: ElementRef;
  @ViewChild('brandingNameCtrl') brandingNameNgModel!: any; 
  @ViewChild('productNameCtrl') productNameNgModel!: any; 

  isOpen = true;
  showBrandingList = true;
  showAddBranding = true;
  currentView: 'list' | 'update' = 'list';   
  UpdateBrandingClick = false ;
  saving = false;   // shows the full-screen spinner while Add / Update is in progress
  brandingName = '';
  productName = '';
  logoBase64 :any = null;
  logoFile: any;
  brandings: any[] = [];
  private config$ = new BehaviorSubject<any>(null);
  base64 :any ;
  rawLogoUrl: string = 'assets/images/logo.png';
  logoUrl!: SafeUrl;
  logoUrlnew : any;
  titles :any;  
  selectedBranding: any = null;
  themeGroups: ThemeGroup[] = [
    {
      group: 'Basic',
      titleKey: 'BRANDING.GROUPS.BASIC',
      variables: [
        { labelKey: 'BRANDING.COLORS.BASIC.PRIMARY_COLOR', cssVar: '--color-primary', default: '#2f5ce0', current: '#2f5ce0' },
        { labelKey: 'BRANDING.COLORS.BASIC.PRIMARY_HOVER_COLOR', cssVar: '--color-primary-hover', default: '#2748b8', current: '#2748b8', optional: true },
        { labelKey: 'BRANDING.COLORS.BASIC.SECONDARY_COLOR', cssVar: '--color-secondary-button-text', default: '#0f172a', current: '#0f172a', optional: true },
        { labelKey: 'BRANDING.COLORS.BASIC.SIDEBAR_BACKGROUND', cssVar: '--color-navigation-drawer-bg', default: '#ffffff', current: '#ffffff' },
      ]
    }
  ];

  colorTab: 'basic' | 'advanced' = 'basic';

  // ── Favicon (saved as <favicon><title/><bgColor/><textColor/></favicon>) ──
  readonly faviconDefaultBg = '#2f5ce0';
  readonly faviconDefaultText = '#ffffff';
  faviconTitle = '';
  faviconBgColor = this.faviconDefaultBg;
  faviconTextColor = this.faviconDefaultText;
  /** colours are written to the XML only when loaded from it or edited by the user */
  private faviconBgSet = false;
  private faviconTextSet = false;

  get faviconLetter(): string {
    return (Array.from((this.faviconTitle || this.productName || '').trim())[0] ?? '').toUpperCase();
  }

  private currentFavicon(): BrandingFavicon | null {
    const out: BrandingFavicon = {};
    if (this.faviconTitle.trim()) out.title = this.faviconTitle.trim();
    if (this.faviconBgSet) out.bgColor = this.faviconBgColor;
    if (this.faviconTextSet) out.textColor = this.faviconTextColor;
    return out.title || out.bgColor || out.textColor ? out : null;
  }

  previewFavicon(): void {
    this.coreApiService.applyBrandFavicon(this.productName || undefined, this.currentFavicon());
  }

  onFaviconColorChange(which: 'bg' | 'text'): void {
    if (which === 'bg') this.faviconBgSet = true; else this.faviconTextSet = true;
    this.previewFavicon();
  }

  resetFavicon(which: 'title' | 'bg' | 'text'): void {
    if (which === 'title') this.faviconTitle = '';
    else if (which === 'bg') { this.faviconBgColor = this.faviconDefaultBg; this.faviconBgSet = false; }
    else { this.faviconTextColor = this.faviconDefaultText; this.faviconTextSet = false; }
    this.previewFavicon();
  }

  private loadFavicon(fav: BrandingFavicon | null): void {
    this.faviconTitle = fav?.title ?? '';
    this.faviconBgSet = !!fav?.bgColor;
    this.faviconTextSet = !!fav?.textColor;
    this.faviconBgColor = this.toHex(fav?.bgColor) || this.faviconDefaultBg;
    this.faviconTextColor = this.toHex(fav?.textColor) || this.faviconDefaultText;
  }

  /** <input type=color> needs #rrggbb; resolve any CSS colour to that. */
  private toHex(value?: string): string {
    if (!value) return '';
    const probe = document.createElement('span');
    probe.style.color = value;
    if (!probe.style.color) return '';
    document.body.appendChild(probe);
    const resolved = getComputedStyle(probe).color;   // may be rgb(), color(srgb …) for color-mix()
    probe.remove();
    // Paint it on a 1×1 canvas so any CSS colour format becomes plain RGB bytes
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!ctx) return '';
    ctx.canvas.width = ctx.canvas.height = 1;
    ctx.fillStyle = '#000';
    ctx.fillStyle = resolved;
    ctx.fillRect(0, 0, 1, 1);
    const n = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    return '#' + n.map(x => x.toString(16).padStart(2, '0')).join('');
  }

  /** Live CSS values can be color-mix()/rgb()/var(); the colour input and saved XML need #rrggbb. */
  private toPickerColor(value: string): string {
    return /^#[0-9a-f]{6}$/i.test(value) ? value : (this.toHex(value) || value);
  }

  private faviconXml(): string {
    const fav = this.currentFavicon();
    if (!fav) return '';
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const parts = [
      fav.title ? `    <title>${esc(fav.title)}</title>\n` : '',
      fav.bgColor ? `    <bgColor>${fav.bgColor}</bgColor>\n` : '',
      fav.textColor ? `    <textColor>${fav.textColor}</textColor>\n` : '',
    ].join('');
    return `\n  <favicon>\n${parts}  </favicon>\n`;
  }

  advancedGroups: ThemeGroup[] = [
    {
      group: 'Primary',
      titleKey: 'BRANDING.GROUPS.PRIMARY',
      key: 'primary',
      variables: [
        advVar('primary', 'primary-color', 'BRANDING.COLORS.PRIMARY.PRIMARY_COLOR', '#2f5ce0'),
        advVar('primary', 'header-color', 'BRANDING.COLORS.PRIMARY.HEADER_COLOR', '#0f172a'),
        advVar('primary', 'subheader-color', 'BRANDING.COLORS.PRIMARY.SUBHEADER_COLOR', '#6b7280'),
        advVar('primary', 'page-bg-color', 'BRANDING.COLORS.PRIMARY.PAGE_BACKGROUND', '#f4f6fa'),
        advVar('primary', 'card-bg-color', 'BRANDING.COLORS.PRIMARY.CARD_BACKGROUND', '#ffffff'),
      ]
    },
    {
      group: 'Sidebar',
      titleKey: 'BRANDING.GROUPS.SIDEBAR',
      key: 'sidebar',
      variables: [
        advVar('sidebar', 'sidebar-bg-color', 'BRANDING.COLORS.SIDEBAR.BACKGROUND', '#ffffff'),
        advVar('sidebar', 'sidebar-text-color', 'BRANDING.COLORS.SIDEBAR.MENU_TEXT', '#ffffff'),
        advVar('sidebar', 'sidebar-hover-bg-color', 'BRANDING.COLORS.SIDEBAR.MENU_HOVER_BACKGROUND', '#ffffff'),
        advVar('sidebar', 'sidebar-hover-text-color', 'BRANDING.COLORS.SIDEBAR.MENU_HOVER_TEXT', '#225276'),
        advVar('sidebar', 'sidebar-active-bg-color', 'BRANDING.COLORS.SIDEBAR.ACTIVE_ITEM_BACKGROUND', '#eef2ff'),
        advVar('sidebar', 'sidebar-active-text-color', 'BRANDING.COLORS.SIDEBAR.ACTIVE_ITEM_TEXT', '#225276'),
      ]
    },
    {
      group: 'Login',
      titleKey: 'BRANDING.GROUPS.LOGIN',
      key: 'login',
      variables: [
        advVar('login', 'login-brand-panel-bg-color', 'BRANDING.COLORS.LOGIN.BRAND_PANEL_BACKGROUND', '#225276'),
      ]
    },
    {
      group: 'Topbar',
      titleKey: 'BRANDING.GROUPS.TOPBAR',
      key: 'topbar',
      variables: [
        advVar('topbar', 'topbar-bg-color', 'BRANDING.COLORS.TOPBAR.BACKGROUND', '#ffffff'),
        advVar('topbar', 'topbar-border-color', 'BRANDING.COLORS.TOPBAR.BOTTOM_BORDER', '#e5e7eb'),
        advVar('topbar', 'topbar-icon-color', 'BRANDING.COLORS.TOPBAR.ICON_COLOR', '#475569'),
        advVar('topbar', 'topbar-icon-bg-color', 'BRANDING.COLORS.TOPBAR.ICON_BUTTON_BACKGROUND', '#ffffff'),
        advVar('topbar', 'topbar-usercard-bg-color', 'BRANDING.COLORS.TOPBAR.USER_CARD_BACKGROUND', '#ffffff'),
        advVar('topbar', 'topbar-usercard-text-color', 'BRANDING.COLORS.TOPBAR.USER_NAME_TEXT', '#0f172a'),
        advVar('topbar', 'topbar-avatar-bg-color', 'BRANDING.COLORS.TOPBAR.AVATAR_BACKGROUND', '#2f5ce0'),
        advVar('topbar', 'topbar-avatar-text-color', 'BRANDING.COLORS.TOPBAR.AVATAR_TEXT', '#ffffff'),
      ]
    },
    {
      group: 'Table',
      titleKey: 'BRANDING.GROUPS.TABLE',
      key: 'table',
      variables: [
        advVar('table', 'table-title-color', 'BRANDING.COLORS.TABLE.TITLE', '#0f172a'),
        advVar('table', 'table-header-bg-color', 'BRANDING.COLORS.TABLE.HEADER_BACKGROUND', '#f0f1f5'),
        advVar('table', 'table-header-text-color', 'BRANDING.COLORS.TABLE.HEADER_TEXT', '#6b7280'),
        advVar('table', 'table-row-text-color', 'BRANDING.COLORS.TABLE.ROW_TEXT', '#0f172a'),
        advVar('table', 'table-row-muted-text-color', 'BRANDING.COLORS.TABLE.ROW_SECONDARY_TEXT', '#6b7280'),
        advVar('table', 'table-row-border-color', 'BRANDING.COLORS.TABLE.ROW_DIVIDER', '#e5e7eb'),
        advVar('table', 'table-row-hover-bg-color', 'BRANDING.COLORS.TABLE.ROW_HOVER_BACKGROUND', '#eef2ff'),
      ]
    }
  ];

  private get allGroups(): ThemeGroup[] {
    return [...this.themeGroups, ...this.advancedGroups];
  }


  constructor(
    private sanitizer: DomSanitizer,
    private themeService: ThemeService,
    private readonly dialogRef: MatDialogRef<BrandingSettingsComponent>,
    private readonly coreApiService: CoreApiService,
    private readonly toast: ToastService,
    private readonly translate: TranslateService
  ) {
    //this.brandingService.isOpen$.subscribe(open => this.isOpen = open);
    this.logoUrl = this.sanitizer.bypassSecurityTrustUrl(this.rawLogoUrl);
    const rootStyles = getComputedStyle(document.documentElement);
    this.allGroups.forEach(group => {
      group.variables.forEach(variable => {
        const activeValue = rootStyles.getPropertyValue(variable.cssVar).trim();
        if (activeValue) {
          const resolved = this.toPickerColor(activeValue);
          variable.current = resolved;
          variable.default = resolved;
        }
      });
    });
  }

  ngOnInit() {
    /*
    this.brandingService.logoObservable$.subscribe((url: string) => {
      // Sanitize the URL for Angular
      this.logoUrl = this.sanitizer.bypassSecurityTrustUrl(url);
    });

    */

    //this.loadALLBranding();
   
  
  this.allGroups.forEach(group => {
    group.variables.forEach(themeVar => {
      const value = getComputedStyle(document.documentElement).getPropertyValue(themeVar.cssVar).trim();
      if (value) {
        const resolved = this.toPickerColor(value);
        themeVar.default = resolved;
        themeVar.current = resolved;
      }
    });
  });

  this.loadALLBranding();
}

onBrandingClick(branding: any) {
  this.selectedBranding = branding;
  this.coreApiService.getBrandName(branding.brandName || branding.title).subscribe({
    next: (details) => this.applyBrandingContent(details, false),
    error: (err) => console.error('Failed to load branding', err)
  });
}

private applyBrandingContent(details: BrandDetails, forUpdate: boolean): void {
  const content = details.content;
  const branding = this.selectedBranding ?? {};
  branding.content = content;
  branding.brandName = details.brandName;
  branding.title = details.brandName;

  // Start every branding from the app's initial colours: drop the previously applied branding,
  // then re-read the defaults so unset pickers show the initial value, not the last branding's.
  this.coreApiService.resetBrandColors();
  const rootStyle = getComputedStyle(document.documentElement);
  this.allGroups.forEach(group => group.variables.forEach(v => {
    const initial = rootStyle.getPropertyValue(v.cssVar).trim();
    if (initial) {
      const resolved = this.toPickerColor(initial);
      v.default = resolved;
      v.current = resolved;
    }
    if (v.jsonKey || v.optional) v.explicit = false;
  }));

  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(content, 'application/xml');

  const logo = xmlDoc.querySelector('logo')?.textContent || 'assets/images/logo.png';
          //this.ppimservice.setLogo(logo);
          const productName = xmlDoc.querySelector('productname, productname-im')?.textContent || 'AP AUTOMATION';

            // Update the shared signals so the sidebar / topbar show this branding
          const cleanLogo = (xmlDoc.querySelector('logo')?.textContent || '')
            .replace(/\\n/g, '')
            .replace(/\\t/g, '')
            .replace(/\s+/g, '');
          if (cleanLogo) {
            this.coreApiService.brandingLogo.set(cleanLogo);
          }

          const cleanProductName = (xmlDoc.querySelector('productname, productname-im')?.textContent || '')
            .replace(/\s+/g, ' ')
            .trim();
          if (cleanProductName) {
            this.coreApiService.brandingProductName.set(cleanProductName);
          }


          this.updateProductTitle(productName);
          // Extract all colors
          const colors = this.coreApiService.parseBrandColors(xmlDoc);
          if (Object.keys(colors).length === 0) {
            console.warn('No colors found in XML, using defaults');
          }

          const config = { logo, colors };
          this.config$.next(config);

          this.coreApiService.applyBrandColors(colors);

          this.themeService.refreshTheme();
          this.coreApiService.applyBrandFavicon(
            cleanProductName || undefined,
            this.coreApiService.parseFavicon(xmlDoc)
          );
  if (forUpdate) {
    this.loadUpdateForm(details);
  }
}



updateBranding(branding: any) {
  this.selectedBranding = branding;
  this.coreApiService.getBrandName(branding.brandName || branding.title).subscribe({
    next: (details) => {
      this.UpdateBrandingClick = true;
      this.applyBrandingContent(details, true);
      this.currentView = 'update'; 
    },
    error: (err) => console.error('Failed to load branding for update', err)
  });
}

private loadUpdateForm(details: BrandDetails): void {
  const content = details.content;
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(content, 'application/xml');
  const logo = xmlDoc.querySelector('logo')?.textContent || 'assets/images/logo.png';
  this.logoBase64 = logo ; 
  //  this.brandingService.setLogo(logo);
  const productName = xmlDoc.querySelector('productname, productname-im')?.textContent || '';


          this.brandingName = details.brandName;
          this.productName = productName.replace(/\s+/g, ' ').trim();
          this.logoUrlnew = this.sanitizer.bypassSecurityTrustUrl(logo);
          this.loadFavicon(this.coreApiService.parseFavicon(xmlDoc));

          this.updateProductTitle(productName);
          // Extract all colors
          const colors = this.coreApiService.parseBrandColors(xmlDoc);
          if (Object.keys(colors).length === 0) {
            console.warn('No colors found in XML, using defaults');
          }

          const config = { logo, colors };
          this.config$.next(config);


          // Fill the pickers: Basic from legacy + basic, Advanced from advanced.<group>.<key>
        const cfg = this.coreApiService.parseBrandConfig(xmlDoc);
        const basicValues = { ...cfg.legacy, ...cfg.basic };
        this.themeGroups.forEach(group => {
          group.variables.forEach(variable => {
            const value = basicValues[variable.cssVar.replace(/^--/, '')];
            variable.current = value || variable.default;
            if (variable.optional) variable.explicit = !!value;
          });
        });
        this.advancedGroups.forEach(group => {
          group.variables.forEach(variable => {
            const value = cfg.advanced[group.key!]?.[variable.jsonKey!];
            variable.explicit = !!value;
            variable.current = value || variable.default;
          });
        });
        // Basic and Advanced edit the same CSS variables: an Advanced value
        // (applied last at runtime) wins, and both lists show the same colour.
        this.advancedGroups.forEach(group => group.variables.forEach(av => {
          if (av.explicit) this.syncTwins(av);
        }));
        // No Advanced override saved: the Advanced picker must show the Basic (loaded) value,
        // not the colour that happened to be live when the editor opened.
        this.themeGroups.forEach(group => group.variables.forEach(bv => {
          this.advancedGroups.forEach(ag => ag.variables.forEach(av => {
            if (av.cssVar === bv.cssVar && !av.explicit) av.current = bv.current;
          }));
        }));



          // Apply CSS variables (colours not defined by this branding fall back to the app defaults,
          // instead of keeping the previously selected branding's values)
          this.coreApiService.resetBrandColors();
          this.coreApiService.applyBrandColors(colors);


          this.themeService.refreshTheme();
}

setBranding(branding: any) {
  console.log("Set Branding:", branding);
}

removeBranding(branding: any) {
  console.log("Remove Branding:", branding);
}

  closePopup() {
    this.isOpen = false;
    this.dialogRef.close();
  }

  async onLogoUpload(event: any) {
  const input = event.target;
  const file = input.files?.[0] as File | undefined;

  if (!file) {
    return;
  }

  if (!file.type.startsWith('image/')) {
    this.logoFile = null;
    input.value = '';
    this.toast.error(this.translate.instant('BRANDING.MESSAGES.LOGO_NOT_IMAGE'));
    return;
  }

  const maxSizeKB = 500; 
  const fileSizeKB = file.size / 1024;

  if (fileSizeKB > maxSizeKB) {
    this.logoFile = null; 
    input.value = '';  
    this.logoUrlnew = '';
    this.toast.error(this.translate.instant('BRANDING.MESSAGES.LOGO_TOO_LARGE'));
    return;
  }

  this.logoFile = file;
  const logoBase64 = await this.getLogoBase64(file);
  this.logoBase64 = logoBase64;
  this.logoUrlnew = this.sanitizer.bypassSecurityTrustUrl(logoBase64);
  this.coreApiService.brandingLogo.set(logoBase64);
  this.setLogo();
}

   setLogo() {
    
    if (this.logoFile) {
      // Create a temporary URL for preview
      const objectURL = URL.createObjectURL(this.logoFile);
      this.logoUrl = this.sanitizer.bypassSecurityTrustUrl(objectURL);
      //this.brandingService.setLogo(objectURL);
     
    }
  }

  reSetLogo() {
    //this.brandingService.setLogo('assets/images/logo.png');
  }

  toggleColorPicker(themeVar: ThemeVar) {
    themeVar.showPicker = !themeVar.showPicker;
  }

  /** Copies a variable's value to every other picker (Basic or Advanced) bound to the same CSS variable. */
  private syncTwins(source: ThemeVar): void {
    this.allGroups.forEach(group => group.variables.forEach(v => {
      if (v === source || v.cssVar !== source.cssVar) return;
      v.current = source.current;
      if (v.jsonKey || v.optional) v.explicit = !!source.explicit || v.explicit === true;
    }));
  }

  updateColor(themeVar: ThemeVar) {
    this.coreApiService.applyBrandColors({ [themeVar.cssVar.replace(/^--/, '')]: themeVar.current });
    if (themeVar.jsonKey || themeVar.optional) themeVar.explicit = true;
    this.syncTwins(themeVar);

    if(
        themeVar.cssVar == '--color-toolbar-header-bg' ||
        themeVar.cssVar == '--color-toolbar-font'||  
         themeVar.cssVar == '--color-toolbar-body-font'|| 
        themeVar.cssVar == '--color-toolbar-body-bg' 
      )
    {

      this.themeService.refreshTheme();
    }
     
    
  }

  resetColor(themeVar: ThemeVar) {
    themeVar.current = themeVar.default;
    if (themeVar.jsonKey || themeVar.optional) themeVar.explicit = false;
    // reset the same variable in the other tab as well
    this.allGroups.forEach(g => g.variables.forEach(v => {
      if (v !== themeVar && v.cssVar === themeVar.cssVar) {
        v.current = v.default;
        if (v.jsonKey || v.optional) v.explicit = false;
      }
    }));
    if (themeVar.optional) {
      // back to the automatic value derived from Primary
      document.documentElement.style.removeProperty(themeVar.cssVar);
      // re-derive --color-primary-button-hover from the current Primary colour
      const primary = this.themeGroups.find(g => g.group === 'Basic')?.variables.find(v => v.cssVar === '--color-primary');
      if (primary?.current) this.coreApiService.applyBrandColors({ 'color-primary': primary.current });
    } else {
      this.coreApiService.applyBrandColors({ [themeVar.cssVar.replace(/^--/, '')]: themeVar.default });
    }
    if(
        themeVar.cssVar == '--color-toolbar-header-bg' ||
        themeVar.cssVar == '--color-toolbar-font'||  
        themeVar.cssVar == '--color-toolbar-body-bg' 
      )
    {

      this.themeService.refreshTheme();
    }
   
  }

  saveAsNew() {
    alert(this.translate.instant('BRANDING.MESSAGES.SAVED_ALERT', { name: this.brandingName }));
  }

  convertImageUrlToBase64(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous'; // important for cross-origin images
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject('Cannot get canvas context');
      ctx.drawImage(img, 0, 0);
      // Convert to base64 (PNG by default)
      const dataURL = canvas.toDataURL(); // will detect type automatically if needed
      resolve(dataURL); // full Data URL: data:image/png;base64,...
    };
    img.onerror = err => reject(err);
    img.src = url;
  });
}

async save() {
  if (this.saving) return;   // ignore double clicks while a save is running
  let requestStarted = false;

  try {
    // --- Validation ---
    if (!this.brandingName) {
      this.toast.error(this.translate.instant('BRANDING.MESSAGES.NAME_REQUIRED'));
      return;
    }

    

    if (!this.productName) {
      this.toast.error(this.translate.instant('BRANDING.MESSAGES.PRODUCT_REQUIRED'));
      return;
    }

      this.saving = true;
      let logoBase64 = ''
      if (this.logoFile) {
        logoBase64 = await this.getLogoBase64(this.logoFile);
      }
      else{
         if(this.UpdateBrandingClick){
          
        logoBase64= this.logoBase64 ;

          
        }
        else{
          this.toast.error(this.translate.instant('BRANDING.MESSAGES.LOGO_REQUIRED'));
          return;

        }
        
      }

        
    // <pp-im-color>{ basic: { color-primary: "#..", ... } }</pp-im-color>
    const basicVars = this.themeGroups
      .find(g => g.group === 'Basic')?.variables.filter(v => v.current && (!v.optional || v.explicit)) ?? [];
    const basicEntries = basicVars
      .map(v => `      ${v.cssVar.replace(/^--/, '')}: "${v.current}"`)
      .join(',\n');
    let colorsXml = `  basic: {\n${basicEntries}\n  }`;

    // advanced: { sidebar: { sidebar-bg-color: "#.." } } — only values the user set / loaded
    const advancedParts: string[] = [];
    this.advancedGroups.forEach(group => {
      const entries = group.variables
        .filter(v => v.explicit && v.current)
        .map(v => `      ${v.jsonKey}: "${v.current}"`);
      if (entries.length) {
        advancedParts.push(`    ${group.key}: {\n${entries.join(',\n')}\n    }`);
      }
    });
    if (advancedParts.length) {
      colorsXml += `,\n  advanced: {\n${advancedParts.join(',\n')}\n  }`;
    }

    // Keep every other (old) colour of the branding being edited, so only
    // the Basic colours change and nothing else is lost on save.
    const basicKeys = basicVars.map(v => v.cssVar.replace(/^--/, ''));
    let legacyXml = '';
    if (this.UpdateBrandingClick && this.selectedBranding?.content) {
      const oldDoc = new DOMParser().parseFromString(this.selectedBranding.content, 'application/xml');
      Object.entries(this.coreApiService.parseBrandConfig(oldDoc).legacy)
        .filter(([key]) => !basicKeys.includes(key))
        .forEach(([key, value]) => { legacyXml += `    <${key}>${value}</${key}>\n`; });
    }
    const legacyBlock = legacyXml ? `  <colors>\n${legacyXml}  </colors>\n` : '';

    const xml = `<branding>
${legacyBlock}  <pp-im-color>
{
${colorsXml}
}
  </pp-im-color>
 <productname-im>
    ${this.productName}
  </productname-im>

  <logo>
    ${logoBase64}
  </logo>${this.faviconXml()}
</branding>`;

    const brandingName = this.brandingName.endsWith('branding')
      ? this.brandingName
      : `${this.brandingName}branding`;
    const fileName = `${brandingName}.xml`;
    const xmlFile = new File([xml], fileName, { type: 'text/xml' });

    if(this.UpdateBrandingClick){
      const brandName = this.selectedBranding?.brandName || this.brandingName;
      requestStarted = true;
      this.coreApiService.updateBranding(brandName, xml).subscribe({
        next: () => {
          this.saving = false;
          this.selectedBranding.content = xml;
          this.applySavedBranding(logoBase64, this.productName);
          this.UpdateBrandingClick = false;
          this.currentView = 'list';  
          this.loadALLBranding();
          
        },
        error: (err) => { this.saving = false; console.error('Failed to update branding', err); this.toast.error(this.translate.instant('BRANDING.MESSAGES.UPDATE_FAILED')); }
      });
      return ;
    }

    const fileNamewithoutbranding = `${this.brandingName}branding`;
    const exists = this.brandings.some(b => b.title === fileNamewithoutbranding);

    if (exists) {
      this.toast.error(this.translate.instant('BRANDING.MESSAGES.ALREADY_EXISTS', { name: this.brandingName }));
      return;
    }
      

    

   
    

    requestStarted = true;
    this.coreApiService.updateBranding(brandingName, xml).subscribe({
      next: () => {
        this.saving = false;
        this.applySavedBranding(logoBase64, this.productName);
        this.brandings.push({
          title: brandingName,
          brandName: brandingName,
          content: xml
        });
        this.selectedBranding = this.brandings[this.brandings.length - 1];
        this.resetForm();
        this.toast.success(this.translate.instant('BRANDING.MESSAGES.ADDED', { name: brandingName }));
      },
      error: (err) => { this.saving = false; console.error('Failed to create branding', err); this.toast.error(this.translate.instant('BRANDING.MESSAGES.ADD_FAILED')); }
    });
  } catch (err) {
    console.error('Upload failed', err);
    this.toast.error(this.translate.instant('BRANDING.MESSAGES.SAVE_FAILED'));
  } finally {
    // Validation return / exception paths never reach a request callback
    if (!requestStarted) this.saving = false;
  }
}

  private applySavedBranding(logo: string, productName: string): void {
    this.coreApiService.brandingLogo.set(logo.replace(/\\n/g, '').replace(/\\t/g, '').replace(/\s+/g, ''));
    this.coreApiService.brandingProductName.set(productName.trim());
  }

resetForm() {
  // --- Clear variables ---
  this.brandingName = '';
  this.productName = '';
  this.loadFavicon(null);
  this.logoFile = null;
  this.logoUrlnew = null;
  this.setLogo();

  this.allGroups.forEach(group => {
    group.variables.forEach(variable => {
      if (variable.current) {  // If there is a current value
        this.coreApiService.applyBrandColors({ [variable.cssVar.replace(/^--/, '')]: variable.default });
      }
    });
  });
  // --- Reset file input ---
 
    if(this.logoInput.nativeElement.value){
      this.logoInput.nativeElement.value = '';
    }
    
  

  // --- Reset Branding Name validation ---
  if (this.brandingNameNgModel) {
    this.brandingNameNgModel.reset(); // clears value and touched/dirty state
  }
  if (this.productNameNgModel) {
    this.productNameNgModel.reset(); // clears value and touched/dirty state
  }

  

  // --- Reset theme groups ---
  this.allGroups.forEach(group => {
    group.variables.forEach(v => {
      v.current = v.default;
      if (v.jsonKey || v.optional) v.explicit = false;
    });
  });
  this.colorTab = 'basic';
}

goToAllBrandings(): void {
  this.UpdateBrandingClick = false;
  this.currentView = 'list';
  this.loadALLBranding();
}

loadALLBranding(){
  this.coreApiService.listBrands().subscribe({
    next: (brands: BrandSummary[]) => {
      this.brandings = brands.map((brand) => ({
        title: brand.brandName,
        brandName: brand.brandName
      }));
    },
    error: (err) => {
      console.error('Failed to load brandings', err);
      this.brandings = [];
    }
  });
  
}

openAddBranding(): void {
  this.showBrandingList = false;
  this.showAddBranding = true;
  this.UpdateBrandingClick = false; 
}

openUpdateBranding(): void {
  this.showBrandingList = true;
  this.showAddBranding = false;
  this.UpdateBrandingClick = false;  
}

fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string); // full Data URL
    reader.onerror = error => reject(error);
    reader.readAsDataURL(file);
  });
}


async getLogoBase64(file?: File): Promise<string> {
  if (!file) {
    console.warn('No file provided for Base64 conversion.');
    return '';
  }

  try {
    const base64Data = await this.fileToBase64(file);
    return base64Data; // return Base64 string
  } catch (err) {
    console.error('Failed to convert file to Base64', err);
    return '';
  }
}

getDisplayTitle(title: string): string {
  return title.replace(/branding$/i, '');
}

onProductNameBlur() {
  this.updateProductTitle(this.productName);
}

onProductNameChange(name: string) {
  if (name == null) return;   // ngModel.reset() emits null
  this.coreApiService.brandingProductName.set(name);
  this.updateProductTitle(name);
}

updateProductTitle(name: string) {
  // If using a shared service to notify other components
  this.themeService.updateTitle(name);
}



selectBranding(branding: any) {
  this.selectedBranding = branding;
}

}