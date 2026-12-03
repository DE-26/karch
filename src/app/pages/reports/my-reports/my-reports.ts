import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { TranslateModule } from '@ngx-translate/core';
import * as LucideIcons from 'lucide-angular';
import { CoreApiService } from '../../../../service/CoreApiService/core-api-service';

interface ReportApiItem {
  id: string;
  reportName: string;
  reportDesc: string;
  reportIcon: string;
  reportFilter: string;
  outputType: string;
}

interface ReportTemplate {
  id: string;
  title: string;
  description: string;
  icon: any;
  color: string;
}

interface DocumentTypeApiItem {
  id: string;
  name: string;
  permissions: string;
}

const REPORT_COLORS: string[] = [
  'blue',
  'lightorange',
  'darkorange',
  'red',
  'darkgreen',
  'purple',
  'darkblue',
];

function getColorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return REPORT_COLORS[hash % REPORT_COLORS.length];
}

@Component({
  selector: 'app-my-reports',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, TranslateModule],
  templateUrl: './my-reports.html',
  styleUrl: './my-reports.scss',
})
export class MyReports implements OnInit {
  reports: ReportTemplate[] = [];

  constructor(
    private router: Router,
    private coreApi: CoreApiService
  ) {}

  ngOnInit(): void {
    this.coreApi.getReports()
      .subscribe({
        next: (data: ReportApiItem[]) => {
          this.reports = data.map((item) => ({
            id: item.id,
            title: item.reportName,
            description: item.reportDesc,
            icon: (LucideIcons as any)[item.reportIcon] ?? LucideIcons.FileText,
            color: getColorForId(item.id),
          }));
        },
        error: (err) => console.error('Failed to load reports', err),
      });

    this.coreApi.getDocumentTypes().subscribe({
      next: (data: any[]) => {
        const docTypeNames = data.map((item) => item.name);
        localStorage.setItem('docTypeNames', JSON.stringify(docTypeNames));
      },
      error: (err) => console.error('Failed to load document types', err),
    });
  }

  useTemplate(reportId: string): void {
    localStorage.setItem('routefrom', 'my-reports');
    this.router.navigate(['/reports', reportId]);
  }
}