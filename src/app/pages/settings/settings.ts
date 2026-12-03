import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  LucideAngularModule,
  FileText,
  Trash2,
  Upload,
  Download,
  Users,
  ArrowLeft,
  BrainCircuit,
  Plus,
  Pencil,
  Palette,
  Database,
  Workflow,
  LibraryBig,
  Lock,
  Zap
} from 'lucide-angular';
import { ToastService } from '../../../service/ToastService/toast-service';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { BrandingSettingsComponent } from '../branding-settings/branding-settings.component';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, MatDialogModule, LucideAngularModule, TranslateModule],
  templateUrl: './settings.html',
  styleUrl: './settings.scss'
})
export class Settings implements OnInit {
  readonly FileText = FileText;
  readonly Trash2 = Trash2;
  readonly Upload = Upload;
  readonly Download = Download;
  readonly Users = Users;
  readonly ArrowLeft = ArrowLeft;
  readonly BrainCircuit = BrainCircuit;
  readonly Plus = Plus;
  readonly Pencil = Pencil;
  readonly Palette = Palette;
  readonly Database = Database;
  readonly Workflow = Workflow;
  readonly FolderTree = LibraryBig;
  readonly Lock = Lock;
  readonly Zap = Zap;

  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private toast = inject(ToastService);
  private api = inject(CoreApiService);
  private readonly translate = inject(TranslateService);

  uploading = false;
  downloading = false;
  rolesLoading = true;
  rolesLoadFailed = false;
  canViewAdminSettings = false;
  canManageUsers = false;

  ngOnInit(): void {
    // Roles come from getUserSettings (already loaded by the sidebar and
    // shared through CoreApiService), so there is no separate getRoles call.
    this.api.getUserSettings().subscribe({
      next: (res) => {
        const roles: string[] = Array.isArray(res?.roles) ? res.roles : [];
        const normalizedRoles = roles.map(role => String(role).trim().toLowerCase());
        this.canViewAdminSettings = normalizedRoles.includes('im-admin');
        this.canManageUsers =
          this.canViewAdminSettings || normalizedRoles.includes('tennant-admin');
        this.rolesLoading = false;
      },
      error: (error) => {
        console.error('[Settings] Failed to load user roles:', error);
        this.rolesLoadFailed = true;
        this.rolesLoading = false;
      }
    });
  }

  goBack(): void {
    this.router.navigate(['/records']);
  }

  goToUserManagement(): void {
    this.router.navigate(['/user-management']);
  }

  goToDocumentTypes(): void {
    this.router.navigate(['/metadata-management'], { queryParams: { tab: 'docTypes' } });
  }

  goToReferenceData(): void {
    this.router.navigate(['/metadata-management'], { queryParams: { tab: 'refData' } });
  }

  goToWorkflowDesigner(): void {
    this.router.navigate(['/workflows']);
  }
  goToDocumentEventTriggers(): void {
    this.router.navigate(['/document-event-triggers']);
  }
  onAddBranding(): void {
    const ref = this.dialog.open(BrandingSettingsComponent, {
      width: '400px',
      maxWidth: '400px',
      hasBackdrop: false,
      position: {
        right: '24px',
        bottom: '24px'
      }
    });

    ref.componentInstance.openAddBranding();

    ref.afterClosed().subscribe((result) => {
      if (result) {
        this.toast.info(this.translate.instant('SETTINGS.MESSAGES.BRANDING_SAVED'));
      }
    });
  }

  onUpdateBranding(): void {
    const ref = this.dialog.open(BrandingSettingsComponent, {
      width: '400px',
      maxWidth: '400px',
      hasBackdrop: false,
      position: {
        right: '24px',
        bottom: '24px'
      }
    });

    ref.componentInstance.openUpdateBranding();

    ref.afterClosed().subscribe((result) => {
      if (result) {
        this.toast.success(this.translate.instant('SETTINGS.MESSAGES.BRANDING_UPDATED'));
      }
    });
  }

  onFeaturNotAvailable(): void {
     this.toast.info(this.translate.instant('SETTINGS.MESSAGES.FEATURE_NOT_AVAILABLE'));
  }

  async onPromptFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const text = await file.text();
    input.value = ''; // allows reselecting the same file

    if (!text.trim()) {
      this.toast.error(this.translate.instant('SETTINGS.MESSAGES.PROMPT_EMPTY'));
      return;
    }

    this.uploading = true;
    this.api.uploadSmartSearchPrompt(text).subscribe({
      next: () => {
        this.api.clearSmartSearchPromptCache();   
        this.toast.success(this.translate.instant('SETTINGS.MESSAGES.PROMPT_UPLOADED'));
        this.uploading = false;
      },
      error: (err) => {
        // err.error?.error is the SERVER's message, so it stays as it is
        this.toast.error(err.status === 403
          ? this.translate.instant('SETTINGS.MESSAGES.PROMPT_UPLOAD_FORBIDDEN')
          : err.error?.error ?? this.translate.instant('SETTINGS.MESSAGES.PROMPT_UPLOAD_FAILED'));
        this.uploading = false;
      }
    });
  }

  onDownloadPrompt(): void {
    this.downloading = true;
    this.api.downloadSmartSearchPrompt().subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'smart-search-system-prompt.txt';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        this.toast.success(this.translate.instant('SETTINGS.MESSAGES.DOWNLOAD_STARTED'));
        this.downloading = false;
      },
      error: (err) => {
        this.toast.error(err.status === 403
          ? this.translate.instant('SETTINGS.MESSAGES.PROMPT_DOWNLOAD_FORBIDDEN')
          : this.translate.instant('SETTINGS.MESSAGES.PROMPT_DOWNLOAD_FAILED'));
        this.downloading = false;
      }
    });
  }

  
  goToCollectionsDesigner(): void {
    this.router.navigate(['/collections-designer']);
  }
}