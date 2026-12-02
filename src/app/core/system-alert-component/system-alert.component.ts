import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AlertData, AlertService } from '../../../service/alert/alert-service';

@Component({
  selector: 'app-system-alert',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './system-alert.component.html',
  styleUrl: './system-alert.component.scss'
})
export class SystemAlertComponent {

  alertService = inject(AlertService);
  router = inject(Router);

  alert$ = this.alertService.alert$;

  action(alert: AlertData) {
    this.alertService.close();

    if (alert.redirectToLogin) {
      this.router.navigate(['/login']);
    }
  }
}