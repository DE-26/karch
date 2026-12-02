import { Component,OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Sidebar } from '../sidebar/sidebar';
import { Topbar } from '../topbar/topbar';
import { SystemAlertComponent } from '../../core/system-alert-component/system-alert.component';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';
import { ToastComponent } from '../ToastComponent';



@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterOutlet, Sidebar, Topbar,SystemAlertComponent,ToastComponent],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss'
})
export class MainLayout implements OnInit {
  constructor(private readonly coreApiService: CoreApiService) {}

  ngOnInit(): void {
    this.loadBranding();
  }

 

  loadBranding(): void {
    this.coreApiService.loadBranding().subscribe({
      error: (err) => {
        console.error('Failed to load branding, using defaults', err);
      }
    });
  }

}