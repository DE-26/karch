import { Injectable, signal, computed } from '@angular/core';


export interface SelectedRecord {
  id: string;
  fileName: string;
  docType: string;
  metadata: Record<string, any>;
}

@Injectable({
  providedIn: 'root'
})
export class BulkSelectionService {

  // Map keyed by id — cheap add/remove/lookup, and naturally
  // dedupes if the same row gets toggled twice across pages.
  private readonly selected = signal<Map<string, SelectedRecord>>(new Map());

  readonly selectedRecords = computed(() => Array.from(this.selected().values()));
  readonly selectedCount = computed(() => this.selected().size);

  isSelected(id: string): boolean {
    return this.selected().has(id);
  }

  toggle(record: SelectedRecord): void {
    const current = new Map(this.selected());
    if (current.has(record.id)) {
      current.delete(record.id);
    } else {
      current.set(record.id, record);
    }
    this.selected.set(current);
  }

  selectMany(records: SelectedRecord[]): void {
    const current = new Map(this.selected());
    records.forEach(r => current.set(r.id, r));
    this.selected.set(current);
  }

  deselectMany(ids: string[]): void {
    const current = new Map(this.selected());
    ids.forEach(id => current.delete(id));
    this.selected.set(current);
  }

  clear(): void {
    this.selected.set(new Map());
  }

  getRecord(id: string): SelectedRecord | undefined {
    return this.selected().get(id);
  }

  updateRecordMetadata(id: string, metadata: Record<string, any>): void {
  const current = new Map(this.selected());
  const existing = current.get(id);
  if (existing) {
    current.set(id, { ...existing, metadata: { ...existing.metadata, ...metadata } });
    this.selected.set(current);
  }
}
}