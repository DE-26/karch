import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export type StatVariant = 'neutral' | 'positive' | 'warning' | 'danger';
export type PanelPalette = 'sequential' | 'categorical';
export type AggType = 'count' | 'sum' | 'avg' | 'countDistinct';

export interface StatCard {
  label: string;
  value: string;
  subtitle?: string;
  variant: StatVariant;
}

export interface PanelItem {
  label: string;
  value: number;
}

export interface ReportPanel {
  title: string;
  palette: PanelPalette;
  items: PanelItem[];
}

// ---- Rules: describe HOW to derive a stat/panel from raw rows ----
export interface StatRule {
  label: string;
  agg: AggType;
  field?: string;                          // needed for sum/avg/countDistinct
  filter?: (row: any) => boolean;
  variant?: StatVariant | ((value: number) => StatVariant);
  format?: (value: number) => string;      // e.g. append "%", "days"
}

export interface PanelRule {
  title: string;
  groupBy: string;                         // field to bucket rows by
  agg: AggType;                            // usually 'count' or 'sum'
  valueField?: string;                     // needed for sum
  palette?: PanelPalette;
  topN?: number;                           // collapse the rest into "Other"
}

export interface ReportTemplate {
  reportId: string;
  stats: StatRule[];
  panels: PanelRule[];
  tableColumns?: string[];                 // optional override of auto columns
}

// ============================================================================
// report-template.engine.ts — the generic engine (write once, reuse always)
// ============================================================================

function runAgg(rows: any[], agg: AggType, field?: string): number {
  switch (agg) {
    case 'count':
      return rows.length;
    case 'sum':
      return rows.reduce((s, r) => s + (Number(r[field!]) || 0), 0);
    case 'avg':
      return rows.length ? runAgg(rows, 'sum', field) / rows.length : 0;
    case 'countDistinct':
      return new Set(rows.map(r => r[field!])).size;
  }
}

export function computeStats(rows: any[], rules: StatRule[]): StatCard[] {
  return rules.map(rule => {
    const filtered = rule.filter ? rows.filter(rule.filter) : rows;
    const value = runAgg(filtered, rule.agg, rule.field);
    const variant =
      typeof rule.variant === 'function' ? rule.variant(value) : rule.variant ?? 'neutral';
    return {
      label: rule.label,
      value: rule.format ? rule.format(value) : String(value),
      variant,
    };
  });
}

export function computePanels(rows: any[], rules: PanelRule[]): ReportPanel[] {
  return rules.map(rule => {
    const groups = new Map<string, any[]>();
    for (const row of rows) {
      const key = String(row[rule.groupBy] ?? 'Unknown');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }

    let items: PanelItem[] = Array.from(groups.entries())
      .map(([label, groupRows]) => ({ label, value: runAgg(groupRows, rule.agg, rule.valueField) }))
      .sort((a, b) => b.value - a.value);

    if (rule.topN && items.length > rule.topN) {
      const kept = items.slice(0, rule.topN);
      const restTotal = items.slice(rule.topN).reduce((s, i) => s + i.value, 0);
      items = [...kept, { label: 'Other', value: restTotal }];
    }

    return { title: rule.title, palette: rule.palette ?? 'sequential', items };
  });
}

// ============================================================================
// report-templates.registry.ts — per-report config
// Start hardcoded here; later move this map to a Spring Boot endpoint
// (GET /api/report-templates/{reportId}) so ops can tune it w/o a redeploy.
// ============================================================================

export const REPORT_TEMPLATES: Record<string, ReportTemplate> = {
  REP1: {
    // Filing Health
    reportId: 'REP1',
    stats: [
      { label: 'Total Filed', agg: 'count', variant: 'neutral' },
      { label: 'Unique Filers', agg: 'countDistinct', field: 'filedby', variant: 'positive' },
      { label: 'Form Types Used', agg: 'countDistinct', field: 'formname', variant: 'neutral' },
    ],
    panels: [
      { title: 'By Form Type', groupBy: 'formname', agg: 'count', palette: 'categorical' },
      { title: 'By Filer', groupBy: 'filedby', agg: 'count', palette: 'sequential', topN: 5 },
    ],
  },
  REP7: {
    // Record Access — same engine, different rules
    reportId: 'REP7',
    stats: [{ label: 'Total Accesses', agg: 'count', variant: 'neutral' }],
    panels: [{ title: 'Accessed By', groupBy: 'filedby', agg: 'count', palette: 'sequential', topN: 5 }],
  },
  // REP2..REP6: add the same way — just data, no new code.
};

// ============================================================================
// Usage inside ReportView component (replaces the old hardcoded TODO map)
// ============================================================================
//
// private loadReportDataFromApi(): void {
//   this.isLoadingData = true;
//   this.reportingService.getReportData(this.queueId).subscribe({
//     next: (data) => {
//       this.reportData = data ?? [];
//       this.reportColumns = this.reportData.length ? Object.keys(this.reportData[0]) : [];
//
//       const template = REPORT_TEMPLATES[this.reportMeta?.reportId ?? ''];
//       if (template) {
//         this.statCards = computeStats(this.reportData, template.stats);
//         this.panels = computePanels(this.reportData, template.panels).map(p => this.toPanelView(p));
//       }
//       this.isLoadingData = false;
//     },
//     error: (err) => { console.error(err); this.isLoadingData = false; },
//   });
// }

// ============================================================================
// export.util.ts — CSV (zero deps) + PDF (jspdf + jspdf-autotable)
// npm i jspdf jspdf-autotable
// ============================================================================

//new exportAsCsv() 
export function exportTableToCsv(table: HTMLTableElement, filename: string): void {
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;

  const header = Array.from(table.querySelectorAll('thead th'))
    .map(th => escape((th.textContent ?? '').trim()));

  const bodyRows = Array.from(table.querySelectorAll('tbody tr'))
    .filter(row => !row.classList.contains('empty-row')); // skip the "No records found" row

  if (!header.length || !bodyRows.length) return;

  const rows = bodyRows.map(row =>
    Array.from(row.querySelectorAll('td'))
      .map(td => escape((td.textContent ?? '').replace(/\s+/g, ' ').trim()))
      .join(',')
  );

  const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportCsv(rows: any[], columns: string[], filename: string): void {
  if (!rows.length) return;
  const escape = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [columns.join(','), ...rows.map(row => columns.map(c => escape(row[c])).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportPdf(
  rows: any[],
  columns: string[],
  title: string,
  filename: string
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF();
  doc.text(title, 14, 15);
  autoTable(doc, {
    startY: 20,
    head: [columns],
    body: rows.map(row => columns.map(c => row[c])),
    styles: { fontSize: 8 },
  });
  doc.save(`${filename}.pdf`);
}