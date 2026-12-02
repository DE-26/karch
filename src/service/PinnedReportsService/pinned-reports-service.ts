import { Injectable, signal, computed } from '@angular/core';

export interface PinnedReportMetric {
  title: string;
  value: string;
  subtext?: string;
  bg: string;
  border: string;
}

export interface PinnedReportBar {
  label: string;
  value: string;
  widthPct: number;
  color: string;
}

export interface PinnedReportPanel {
  title: string;
  bars: PinnedReportBar[];
}

export interface PinnedReport {
  id: string;            // reportId
  queueId: number;
  reportName: string;    // "EVERSTORE REPORT"
  title: string;         // report name
  subtitle: string;      // the filters line
  route: string;
  generatedAt: string;
  metrics: PinnedReportMetric[];
  panels: PinnedReportPanel[];
  sourceCompletedAt?: number;
}

const STORAGE_KEY = 'everstore_pinned_reports';

@Injectable({
  providedIn: 'root'
})
export class PinnedReportsService {

  private readonly pinned = signal<PinnedReport[]>(this.loadFromStorage());

  readonly pinnedReports = computed(() => this.pinned());

  isPinned(id: string): boolean {
    return this.pinned().some(r => r.id === id);
  }

  pin(report: PinnedReport): void {
    const withoutExisting = this.pinned().filter(r => r.id !== report.id);
    this.update([report, ...withoutExisting]);
  }

  unpin(id: string): void {
    this.update(this.pinned().filter(r => r.id !== id));
  }

  updateRefreshedReports(reports: PinnedReport[]): void {
    if (!reports.length) return;

    const refreshedById = new Map(reports.map(report => [report.id, report]));

    this.update(
      this.pinned().map(report => refreshedById.get(report.id) ?? report)
    );
  }

  togglePin(report: PinnedReport): boolean {
    if (this.isPinned(report.id)) {
      this.unpin(report.id);
      return false;
    }
    this.pin(report);
    return true;
  }

  private update(next: PinnedReport[]): void {
    this.pinned.set(next);
    this.saveToStorage(next);
  }

  private loadFromStorage(): PinnedReport[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private saveToStorage(reports: PinnedReport[]): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
  }
}
