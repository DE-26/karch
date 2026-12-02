import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, X, Check, AlertCircle, Info } from 'lucide-angular';
import { ToastService } from '../../service/ToastService/toast-service';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <div class="toast-container">
      @for(toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class]="'toast-' + toast.type" [attr.data-testid]="'toast-' + toast.type">
          <div class="toast-icon">
            @switch(toast.type) {
              @case('success') {
                <lucide-icon [img]="CheckIcon" [size]="18"></lucide-icon>
              }
              @case('error') {
                <lucide-icon [img]="AlertIcon" [size]="18"></lucide-icon>
              }
              @case('info') {
                <lucide-icon [img]="InfoIcon" [size]="18"></lucide-icon>
              }
              @case('warning') {
                <lucide-icon [img]="AlertIcon" [size]="18"></lucide-icon>
              }
            }
          </div>

          <div class="toast-message" data-testid="toast-message">{{ toast.message }}</div>

          <button
            class="toast-close"
            data-testid="toast-close-btn"
            type="button"
            (click)="toastService.dismiss(toast.id)">
            <lucide-icon [img]="XIcon" [size]="16"></lucide-icon>
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .toast-container {
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      gap: 10px;
      pointer-events: none;
    }

    .toast {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      animation: slideIn 0.3s ease-out;
      pointer-events: auto;
      font-size: 14px;
      font-weight: 500;
    }

    .toast-icon {
      flex-shrink: 0;
      display: flex;
      align-items: center;
    }

    .toast-message {
      flex: 1;
    }

    .toast-close {
      flex-shrink: 0;
      background: none;
      border: none;
      cursor: pointer;
      padding: 0;
      display: flex;
      align-items: center;
      opacity: 0.7;
      transition: opacity 0.2s ease;

      &:hover {
        opacity: 1;
      }
    }

    .toast-success {
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;

      .toast-icon {
        color: #10b981;
      }

      .toast-close {
        color: #065f46;
      }
    }

    .toast-error {
      background: #fef2f2;
      color: #7f1d1d;
      border: 1px solid #fca5a5;

      .toast-icon {
        color: #ef4444;
      }

      .toast-close {
        color: #7f1d1d;
      }
    }

    .toast-info {
      background: #eff6ff;
      color: #0c2d6b;
      border: 1px solid #bfdbfe;

      .toast-icon {
        color: #3b82f6;
      }

      .toast-close {
        color: #0c2d6b;
      }
    }

    .toast-warning {
      background: #fffbeb;
      color: #78350f;
      border: 1px solid #fde68a;

      .toast-icon {
        color: #f59e0b;
      }

      .toast-close {
        color: #78350f;
      }
    }

    @keyframes slideIn {
      from {
        transform: translateX(400px);
        opacity: 0;
      }
      to {
        transform: translateX(0);
        opacity: 1;
      }
    }
  `]
})
export class ToastComponent {
  readonly CheckIcon = Check;
  readonly AlertIcon = AlertCircle;
  readonly InfoIcon = Info;
  readonly XIcon = X;

  constructor(public toastService: ToastService) {}
}