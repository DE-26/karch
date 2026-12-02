import { Component, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LucideAngularModule, Eye, EyeOff } from 'lucide-angular';
import { AuthService } from '../../../service/auth/auth';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { MentionService } from '../../../service/MentionService/mention-service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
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

  private authService = inject(AuthService);
  private router = inject(Router);
  private mentionService = inject(MentionService);

  email = signal('');
  password = signal('');
  resetEmail = signal('');
  showPassword = signal(false);
  isForgotPasswordOpen = signal(false);
  errorMsg = signal('');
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
      this.resetMessage.set('Please enter your email address.');
      return;
    }

    this.loadingReset.set(true);
    this.resetMessage.set('');

    this.loadingReset.set(false);
    this.resetMessage.set(`If ${submittedEmail} is registered, a password reset link has been sent to your inbox.`);
  }

  onSubmit() {
    if (!this.email() || !this.password()) {
      this.errorMsg.set('Please enter both email and password.');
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
        this.errorMsg.set('Invalid email or password.');
      }
    });
  }

  onSSO() {
    // TODO: wire to real SSO endpoint
  }
}