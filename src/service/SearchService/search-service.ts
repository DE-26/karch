import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

export interface SmartSearchState {
  q: string;
  sort: string;
  rawQuery: string;
  start: number;
  rows: number;
}

@Injectable({ providedIn: 'root' })
export class SearchService {

  private searchSubject = new Subject<string>();
  readonly search$ = this.searchSubject.asObservable();
  private topbarText = new Subject<string>();
	readonly topbarText$ = this.topbarText.asObservable();

  setSearch(value: string): void {
    this.searchSubject.next(value);
  }

  readonly smartSearch = signal<SmartSearchState | null>(null);

  // ── fires when records page is already open, so it can react directly ──
  private smartSearchTrigger = new Subject<void>();
  readonly smartSearchTrigger$ = this.smartSearchTrigger.asObservable();

  setTopbarText(value: string): void {
		this.topbarText.next(value);
  }

  setSmartSearch(state: SmartSearchState): void {
    this.smartSearch.set(state);
  }

  triggerSmartSearchNow(): void {
    this.smartSearchTrigger.next();
  }

  clearSmartSearch(): void {
    this.smartSearch.set(null);
  }

  private resetTrigger = new Subject<void>();
  readonly resetTrigger$ = this.resetTrigger.asObservable();

  triggerReset(): void {
    this.resetTrigger.next();
  }

  // ── NEW: open advanced search panel on records page ──
  private openAdvancedTrigger = new Subject<void>();
  readonly openAdvancedTrigger$ = this.openAdvancedTrigger.asObservable();

  triggerOpenAdvanced(): void {
    this.openAdvancedTrigger.next();
  }

  private lastState: any = null;

  saveState(state: any): void {
    this.lastState = state;
  }

  getState(): any {
    return this.lastState;
  }

  clearState(): void {
    this.lastState = null;
  }
}
export interface GroqSearchConditions {
  document_type: string | null;
  filed_by: string | null;
  filename: string | null;
  content: string | null;
  date_from: string | null;
  date_to: string | null;
  start: number;
  rows: number;
  sort: string;
}