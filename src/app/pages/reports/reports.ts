import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer } from '@angular/platform-browser';
import { LucideAngularModule } from 'lucide-angular';
import { TranslateModule } from '@ngx-translate/core';
import * as LucideIcons from 'lucide-angular';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';

 
interface ReportApiItem {
  id: string;
  reportName: string;
  reportDesc: string;
  reportIcon: string;  
  reportFilter: string;
  outputType: string;
}
 
interface ReportTemplate {
  title: string;
  description: string;
  route: string;
  icon: any;
  color: string;
}
 
const REPORT_COLOR_MAP: Record<string, string> = {
  REP1: 'blue',
  REP2: 'lightorange',
  REP3: 'darkorange',
  REP4: 'red',
  REP5: 'darkgreen',
  REP6: 'purple',
  REP7: 'darkblue',
};
 
function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}
 
@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, TranslateModule],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class Reports implements OnInit {
  reports: ReportTemplate[] = [];
 
  constructor(
    private router: Router,
    private http: HttpClient,
    private sanitizer: DomSanitizer,
    private coreApi: CoreApiService
  ) {}
 
  ngOnInit(): void {
    this.coreApi.getReports()
      .subscribe({
        next: (data: ReportApiItem[]) => {
          this.reports = data.map((item) => ({
            title: item.reportName,
            description: item.reportDesc,
            route: slugify(item.reportName),
            icon: (LucideIcons as any)[item.reportIcon] ?? LucideIcons.FileText,
            color: REPORT_COLOR_MAP[item.id] ?? 'blue',
          }));
        },
        error: (err) => console.error('Failed to load reports', err),
      });
     
  }
 
  useTemplate(route: string): void {
    this.router.navigate(['/reports', route]);
  }
}