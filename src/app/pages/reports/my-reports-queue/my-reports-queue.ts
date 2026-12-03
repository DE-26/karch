import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { LucideAngularModule, Eye, FileText } from 'lucide-angular';
import { TranslateModule } from '@ngx-translate/core';
import * as LucideIcons from 'lucide-angular';
import {
  ReportingService,
  ReportQueueItem,
} from '../../../../service/ReportingService/reporting-service';

interface ReportQueueRow {
  id: number;
  reportName: string;
  reportIcon: any;
  color: string;
  submitted: number;
  status: string;
  completed: number;
}
/** Status code -> translation key. The HTML translates it, so it follows the selected language. */
const STATUS_LABELS: Record<string, string> = {
  C: 'REPORTS.QUEUE.STATUS.COMPLETED',
  P: 'REPORTS.QUEUE.STATUS.IN_PROGRESS',
  Q: 'REPORTS.QUEUE.STATUS.QUEUED',
  E: 'REPORTS.QUEUE.STATUS.ERROR',
};

@Component({
  selector: 'app-my-reports-queue',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, TranslateModule],
  templateUrl: './my-reports-queue.html',
  styleUrl: './my-reports-queue.scss',
})
export class MyReportsQueue implements OnInit {
  readonly eyeIcon = Eye;
  queueItems: ReportQueueRow[] = [];

  constructor(
    private readonly reportingService: ReportingService,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    this.loadQueue();
  }

  viewReport(queueId: number): void {
    localStorage.setItem('routefrom', 'my-report-queue');
    this.router.navigate(['/report-view', queueId]);
  }

  statusLabel(status: string): string {
    return STATUS_LABELS[status] ?? status;
  }

  canViewReport(status: string): boolean {
    return status === 'C';
  }

  private loadQueue(): void {
    this.reportingService.listReportQueue().subscribe({
      next: (data: ReportQueueItem[]) => {
        this.queueItems = data.map((item) => this.toQueueRow(item));
      },
      error: (err) => console.error('Failed to load report queue', err),
    });
  }

private toQueueRow(item: ReportQueueItem): ReportQueueRow {
  return {
    id: item.id,
    reportName: item.reportName,
    reportIcon: this.resolveIcon(item.reportIcon),
    color: this.resolveColor(item.reportName),
    submitted: item.submitted,
    status: item.status,
    completed: item.completed,
  };
}

private resolveColor(reportName: string): string {
  const colors: Record<string, string> = {
    'Search Demand': 'blue',
    'Record Access': 'lightorange',
    'Filing Health': 'darkorange',
    'Classification Mix': 'red',
    'Retention Aging': 'darkgreen',
    'Legal Hold': 'purple',
    'User Activity': 'darkblue',
  };

  return colors[reportName] ?? 'blue';
}
  private resolveIcon(iconName: string): any {
    return (LucideIcons as any)[iconName] ?? FileText;
  }
}