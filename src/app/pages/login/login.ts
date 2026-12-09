import { Component, signal, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule, Eye, EyeOff, ChevronDown, Check } from 'lucide-angular';
import { AuthService } from '../../../service/auth/auth';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { MentionService } from '../../../service/MentionService/mention-service';
import { LanguageService, LanguageOption } from '../../core/language.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, TranslateModule],
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class Login {
  readonly logoUrl;
  
  constructor(private readonly coreApiService: CoreApiService) {
  this.logoUrl = this.coreApiService.brandingLogo;
  }

  ngOnInit(): void {   
    this.coreApiService.loadBranding().subscribe({
      error: (err) => {
        console.error('Failed to load branding on login page, using defaults', err);
      }
    });
  }

  readonly Eye = Eye;
  readonly EyeOff = EyeOff;
  readonly ChevronDown = ChevronDown;
  readonly Check = Check;

  // ── Language switcher (list comes from branding <language>) ──
  readonly lang = inject(LanguageService);
  readonly languages = this.lang.options;
  readonly currentLanguage = computed(() =>
    this.languages().find(l => l.code === this.lang.selected()) ?? this.languages()[0]
  );
  isLangOpen = signal(false);

  toggleLanguageMenu(): void {
    this.isLangOpen.update(v => !v);
  }

  chooseLanguage(option: LanguageOption): void {
    this.isLangOpen.set(false);
    this.lang.use(option.code);
  }

  /** Flag image path from the emoji (🇱🇰 → assets/flags/lk.svg). */
  flagSrc(option: LanguageOption | undefined): string {
    const cc = option ? this.lang.flagCode(option.flag) : '';
    return cc ? `./assets/flags/${cc}.svg` : '';
  }

  /** Hide a flag image whose file is missing, so no broken icon shows. */
  hideBrokenFlag(event: Event): void {
    (event.target as HTMLImageElement).style.visibility = 'hidden';
  }

  /**
   * The language's name in the language the page is shown in (e.g. "Sinhala"),
   * shown under its own name. Empty when it is the same text.
   */
  localName(option: LanguageOption): string {
    try {
      const name = new Intl.DisplayNames([this.lang.current, 'en'], { type: 'language' }).of(option.code) ?? '';
      return name.toLowerCase() === option.name.toLowerCase() ? '' : name;
    } catch {
      return '';
    }
  }

  private authService = inject(AuthService);
  private router = inject(Router);
  private mentionService = inject(MentionService);
  private translate = inject(TranslateService);

  email = signal('');
  password = signal('');
  resetEmail = signal('');
  showPassword = signal(false);
  isForgotPasswordOpen = signal(false);
  // holds a translation KEY (the template translates it with the pipe)
  errorMsg = signal('');
  // already-translated text (it contains the email address)
  resetMessage = signal('');
  loading = signal(false);
  loadingReset = signal(false);

  togglePassword() {
    this.showPassword.update(v => !v);
  }

  openForgotPassword() {
    this.resetEmail.set(this.email() || '');
    this.resetMessage.set('');
    this.isForgotPasswordOpen.set(true);
  }

  closeForgotPassword() {
    this.isForgotPasswordOpen.set(false);
    this.resetMessage.set('');
    this.loadingReset.set(false);
  }

  submitForgotPassword() {
    const submittedEmail = this.resetEmail().trim();

    if (!submittedEmail) {
      this.resetMessage.set(this.translate.instant('LOGIN.MESSAGES.ENTER_EMAIL'));
      return;
    }

    this.loadingReset.set(true);
    this.resetMessage.set('');

    this.loadingReset.set(false);
    this.resetMessage.set(this.translate.instant('LOGIN.MESSAGES.RESET_SENT', { email: submittedEmail }));
  }

  onSubmit() {
    if (!this.email() || !this.password()) {
      this.errorMsg.set('LOGIN.MESSAGES.ENTER_BOTH');
      return;
    }

    this.loading.set(true);
    this.errorMsg.set('');

    this.authService.login(this.email(), this.password()).subscribe({
      next: (res: any) => {
        
        this.mentionService.setCurrentUserName(this.email());
        this.mentionService.ensureMembersLoaded();
        this.loading.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: () => {
        this.loading.set(false);
        this.errorMsg.set('LOGIN.MESSAGES.INVALID_CREDENTIALS');
      }
    });
  }

  onSSO() {
    // TODO: wire to real SSO endpoint
  }
}