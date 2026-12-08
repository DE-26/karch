import { Component, OnInit, inject, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { filter, map } from 'rxjs/operators';
import { LucideAngularModule, Menu, ChevronDown, Sparkles, Bell, LogOut, Search ,Settings, Eye, EyeOff, RotateCcwKey, Info, BookOpen, Languages} from 'lucide-angular';
import { LayoutService } from '../layout.service';
import { SearchService } from '../../../service/SearchService/search-service';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { MentionService } from '../../../service/MentionService/mention-service';
import { NotificationService } from '../../../service/NotificationService/notification-service';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ToastService } from '../../../service/ToastService/toast-service';
import { UserService } from '../../../service/UserService/user.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService, Lang } from '../../core/language.service';

 
@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, ReactiveFormsModule, TranslateModule],
  templateUrl: './topbar.html',
  styleUrl: './topbar.scss'
})
export class Topbar implements OnInit {
  readonly Menu = Menu;
  readonly ChevronDown = ChevronDown;
  readonly Sparkles = Sparkles;
  readonly Info = Info;
  readonly Bell = Bell;
  readonly LogOut = LogOut;
  readonly Search = Search;
  readonly Settings = Settings;
  readonly RotateCcwKey = RotateCcwKey;
  readonly BookOpen = BookOpen;
  readonly Languages = Languages;
  readonly Eye = Eye;
  readonly EyeOff = EyeOff;
 
  readonly layout = inject(LayoutService);
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly searchService = inject(SearchService);
  private readonly coreApiService = inject(CoreApiService);
  private readonly mentionService = inject(MentionService);
  private readonly notificationService = inject(NotificationService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly userService = inject(UserService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  readonly lang = inject(LanguageService);

  readonly languages: { code: Lang; short: string; flag: string; nameKey: string }[] = [
    { code: 'en', short: 'EN', flag: 'gb', nameKey: 'LANGUAGE.EN' },
    { code: 'de', short: 'DE', flag: 'de', nameKey: 'LANGUAGE.DE' },
    { code: 'si', short: 'SIN', flag: 'lk', nameKey: 'LANGUAGE.SI' },
  ];

  isLangOpen = false;

  get currentLang() {
    return this.languages.find(l => l.code === this.lang.current) ?? this.languages[0];
  }

  chooseLanguage(code: Lang): void {
    this.isLangOpen = false;
    this.lang.use(code);
  }

  readonly productName = this.coreApiService.brandingProductName;
  readonly logoUrl = this.coreApiService.brandingLogo;
 
  pageTitle = 'Dashboard';
  readonly notificationCount = this.notificationService.unreadCount;


  readonly userName = this.mentionService.currentUserName;
  userRole = 'Admin';
 
  searchText: string = '';
  isSearching: boolean = false;
  AI_SEARCH = false;
  GROQ_SEARCH = false;

  isProfileOpen = false;
  isChangePasswordOpen = false;
  showNewPassword = false;
  showConfirmPassword = false;
  showOldPassword = false;
  isChangingPassword = false;
  isValidatingPassword = false;
  isPasswordValidated = false;
  passwordValidationErrors: string[] = [];
  
  passwordForm!: FormGroup; 

  constructor() {
    this.passwordForm = this.formBuilder.nonNullable.group(
      {
        oldPassword: ['', Validators.required],
        newPassword: ['', Validators.required],
        confirmPassword: ['', Validators.required]
      },
      { validators: this.passwordsMatch }
    );
  }
 
ngOnInit(): void {

  this.searchService.topbarText$
					.pipe(takeUntilDestroyed(this.destroyRef))
					.subscribe(value => this.searchText = value); 

  // Load feature configuration
  
this.coreApiService.getFeature().subscribe({
  next: (res) => {
    const isEnabled = (value: unknown): boolean =>
      typeof value === 'boolean'
        ? value
        : String(value).toLowerCase() === 'true';

    this.AI_SEARCH = isEnabled(res?.AI_SEARCH);
    this.GROQ_SEARCH = isEnabled(res?.GROQ_SEARCH);

  },
  error: (err) => {
    console.error(
      '[Topbar] Failed to load feature configuration:',
      err
    );

    this.AI_SEARCH = false;
    this.GROQ_SEARCH = false;
  }
});

  this.searchService.search$.subscribe(value => {
    this.searchText = value;
  });

  console.log(
    'Topbar constructed, userName at init:',
    this.mentionService.currentUserName()
  );

  this.router.events.pipe(
    filter(event => event instanceof NavigationEnd),
    map(() => this.getDeepestRouteTitle())
  ).subscribe(title => {
    this.pageTitle = title;
  });

  this.pageTitle = this.getDeepestRouteTitle();
  this.notificationService.ensureLoaded();
}
 
  
 
  onSearch(event: Event): void {
    this.searchText = (event.target as HTMLInputElement).value;
  }
 
  onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.onSearchTrigger();
    }
  }
 
onSearchTrigger(): void {

  if (!this.AI_SEARCH) {
    console.warn('[Topbar] AI_SEARCH is disabled.');
    return;
  }

  if (this.isSearching) {
    console.warn(
      'SEARCH ALREADY IN PROGRESS - IGNORING DUPLICATE REQUEST'
    );
    return;
  }

  // ── Empty search text: reset to normal listing, no AI call ──
  if (!this.searchText.trim()) {
    this.searchService.triggerReset();

    if (this.router.url === '/records') {
      // already on records, triggerReset$ subscription handles it
    } else {
      this.router.navigate(['/records']);
    }

    return;
  }

  // ── Has text: run AI smart search (existing flow) ──
  this.isSearching = true;
  const userQuery = this.searchText;

  
    // OLD IMPLEMENTATION — kept for reference
   
if (this.GROQ_SEARCH) {
  // NEW IMPLEMENTATION: Groq extracts conditions
  this.coreApiService
    .getGroqSmartSearchConditions(userQuery)
    .subscribe({
      next: ({ conditions, q }) => {
        console.log('[Groq] Extracted conditions:', conditions);
        console.log('[Groq] Generated Solr query:', q);

        this.searchService.setSmartSearch({
          q,
          sort: conditions.sort || 'Y_FILED_DATE desc',
          rawQuery: userQuery,
          start: conditions.start ?? 0,
          rows: conditions.rows ?? 10
        });

        if (this.router.url === '/records') {
          this.searchService.triggerSmartSearchNow();
        } else {
          this.router.navigate(['/records']);
        }

        this.isSearching = false;
      },
      error: (err) => {
        console.error('[Groq] Smart search failed:', err);
        this.toastService.error(this.getGroqSearchErrorMessage(err));
        this.isSearching = false;
      }
    });

} else {
  // OLD IMPLEMENTATION: retain existing backend search
  this.coreApiService.getSmartSearchQuery(userQuery).subscribe({
    next: (response) => {
      try {
        const json = response.generatedQuery;

        this.searchService.setSmartSearch({
          q: json.q,
          sort: json.sort ?? 'Y_FILED_DATE desc',
          rawQuery: userQuery,
          start: 0,
          rows: 10
        });

        if (this.router.url === '/records') {
          this.searchService.triggerSmartSearchNow();
        } else {
          this.router.navigate(['/records']);
        }
      } catch (e) {
        console.error('Smart search parse error:', e, response);
      } finally {
        this.isSearching = false;
      }
    },
    error: (err) => {
      console.error('Search error:', err.error);
      this.isSearching = false;
    }
  });
}
}

private getGroqSearchErrorMessage(err: any): string {
  const parts = [
    err?.error?.message,
    typeof err?.error?.error === 'string' ? err.error.error : err?.error?.error?.message,
    err?.error?.detail,
    err?.message
  ].filter((value): value is string => typeof value === 'string');
  const text = parts.join(' ').toLowerCase();
  const status = Number(err?.status ?? err?.error?.status);
  const tokenLimitError = /token|context|prompt|input|request|payload/.test(text) &&
    /(exceed|limit|too long|too large|maximum|max(?:imum)? context|length)/.test(text);

  if (tokenLimitError || status === 413) {
    return this.translate.instant('TOPBAR.TOASTS.GROQ_TOO_LONG');
  }

  // parts[0] is the SERVER's message, so it stays as it is
  return parts[0] || this.translate.instant('TOPBAR.TOASTS.GROQ_FAILED');
}
 
  private getDeepestRouteTitle(): string {
    let route = this.activatedRoute.root;
    while (route.firstChild) {
      route = route.firstChild;
    }
    return route.snapshot.data['title'] ?? 'Dashboard';
  }
 
  onLogout(): void {
    this.mentionService.clearCurrentUserName();
    localStorage.removeItem('authToken');
    this.coreApiService.clearSmartSearchPromptCache();
    this.coreApiService.clearUserSettingsCache();
    this.router.navigate(['/login']);
  }
 
  goToRecords(): void {
    this.router.navigate(['/records']);
  }
 
  goToMessages(): void {
    this.router.navigate(['/messages']);
  }

  onSettingsClick(): void {  
      this.router.navigate(['/settings'])
  }
 
onAdvancedClick(): void {

  if (!this.AI_SEARCH) {
    console.warn('[Topbar] AI_SEARCH is disabled.');
    return;
  }

  if (this.router.url === '/records') {
    this.searchService.triggerOpenAdvanced();
  } else {
    this.router.navigate(['/records']).then(() => {
      setTimeout(() => this.searchService.triggerOpenAdvanced(), 0);
    });
  }
}
 
  getUserInitials(name: string): string {
    if (!name) {
      return '';
    }
 
    const parts = name.trim().split(/\s+/);
 
    if (parts.length === 1) {
      return parts[0].charAt(0).toUpperCase();
    }
 
    return (
      parts[0].charAt(0) +
      parts[parts.length - 1].charAt(0)
    ).toUpperCase();
  }

  private passwordsMatch(control: AbstractControl): ValidationErrors | null {
    const newPassword = control.get('newPassword')?.value;
    const confirmPassword = control.get('confirmPassword')?.value;
 
    return newPassword && confirmPassword && newPassword !== confirmPassword
      ? { passwordMismatch: true }
      : null;
  }
 
  toggleProfileMenu(): void {
    this.isProfileOpen = !this.isProfileOpen;
    this.isLangOpen = false;
  }
 
  openUserManual(): void {
    this.isProfileOpen = false;
    this.router.navigate(['/user-manual']);
  }

  openChangePassword(): void {
    this.isProfileOpen = false;
    this.isChangePasswordOpen = true;
    this.showNewPassword = false;
    this.showConfirmPassword = false;
    this.isValidatingPassword = false;
    this.isPasswordValidated = false;
    this.passwordValidationErrors = [];
    this.passwordForm.reset();
  }
 
  closeChangePassword(): void {
    this.isChangePasswordOpen = false;
    this.showNewPassword = false;
    this.showConfirmPassword = false;
    this.isValidatingPassword = false;
    this.isPasswordValidated = false;
    this.passwordValidationErrors = [];
    this.passwordForm.reset();
  }
 
  get passwordsDoNotMatch(): boolean {
    return !!this.passwordForm.get('confirmPassword')?.value &&
      this.passwordForm.hasError('passwordMismatch');
  }
 
  get canChangePassword(): boolean {
    return this.passwordForm.valid && this.isPasswordValidated && !this.isValidatingPassword && !this.isChangingPassword;
  }
 
  onNewPasswordInput(): void {
    this.isPasswordValidated = false;
    this.passwordValidationErrors = [];
  }
 
  validateNewPassword(): void {
    const newPassword = this.passwordForm.get('newPassword')?.value as string;
 
    if (!newPassword) {
      return;
    }
 
    this.isValidatingPassword = true;
    this.isPasswordValidated = false;
    this.passwordValidationErrors = [];
 
    this.userService.validatePassword(this.userName(), newPassword).subscribe({
      next: (errors: string[]) => {
        // these rule messages come from the SERVER, so they are shown as they are
        this.passwordValidationErrors = errors ?? [];
        this.isPasswordValidated = this.passwordValidationErrors.length === 0;
        this.isValidatingPassword = false;
      },
      error: () => {
        this.passwordValidationErrors = [this.translate.instant('TOPBAR.TOASTS.VALIDATE_FAILED')];
        this.isPasswordValidated = false;
        this.isValidatingPassword = false;
      }
    });
  }
 
  changePassword(): void {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
 
    if (!this.isPasswordValidated) {
      this.validateNewPassword();
      return;
    }
 
    this.isChangingPassword = true;
 
    const userId = this.userName();
    const oldPassword = this.passwordForm.get('oldPassword')?.value as string;
    const newPassword = this.passwordForm.get('newPassword')?.value as string;
 
    this.userService.changePassword({ userId, oldPassword, newPassword }).subscribe({
      next: (response: any) => {
        if (response?.error) {
          this.toastService.error(response.error);
          this.isChangingPassword = false;
          return;
        }
        this.toastService.success(this.translate.instant('TOPBAR.TOASTS.PASSWORD_CHANGED'));
        this.closeChangePassword();
        this.isChangingPassword = false;
      },
      error: (error) => {
        this.toastService.error(
          error?.error?.message || this.translate.instant('TOPBAR.TOASTS.CHANGE_FAILED')
        );
        this.isChangingPassword = false;
      }
    });
  }
 

 
}