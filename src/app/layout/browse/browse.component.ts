import {
  Component, computed, signal, inject,
  Input, Output, EventEmitter,
  OnChanges, OnInit, OnDestroy, SimpleChanges
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, BookOpen } from 'lucide-angular';
import {
  Observable, Subject, Subscription,
  of, catchError, debounceTime, forkJoin, map, shareReplay, switchMap, tap
} from 'rxjs';
import { DynamicField } from '../../../models/document.model';
import {
  MetadataService, ReferenceData, ReferenceValue
} from '../../../service/MetadataService/metadata.service';
import { POPUP_DATASETS, PopupDatasetItem } from './popup-datasets';
import { DynamicFieldsService } from '../../../service/DynamicFieldsService/dynamic-fields.service';

@Component({
  selector: 'app-browse',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  templateUrl: './browse.component.html',
  styleUrl: './browse.component.scss'
})
export class BrowseComponent implements OnChanges, OnInit, OnDestroy {

  readonly BookOpen = BookOpen;

  @Input() field!: DynamicField;
  @Input() value = '';
  /** optional: the name to show for the saved value (e.g. REF -> Reference), supplied by the parent page */
  @Input() displayHint: string | null | undefined = '';
  @Output() valueChange = new EventEmitter<string>();
  @Output() selected = new EventEmitter<PopupDatasetItem>();
  /** remote lookups only: true when the typed text is not a real list value */
  @Output() invalidChange = new EventEmitter<boolean>();

  private readonly metadata = inject(MetadataService);
  private readonly dynamicFieldsSvc = inject(DynamicFieldsService);

  // value of the reference-row column that matches this field's name
  // (e.g. "Book Category Code" -> CategoryCode), or null when none matches
  private readonly columnCache = new WeakMap<ReferenceValue, string | null>();

  // internal signal mirror of @Input value — computed()s track THIS, not the plain @Input
  readonly currentValue = signal('');
  readonly displayText = signal('');

  readonly browserOpen = signal(false);
  readonly filterText = signal('');
  readonly dropdownOpen = signal(false);
  private justSelected = false;

  /*==================================================
  REMOTE MODE (reference data from the backend)
  ==================================================*/

  readonly remoteItems = signal<ReferenceValue[]>([]);
  readonly remoteLoading = signal(false);

  private readonly search$ = new Subject<string>();
  private searchSub?: Subscription;
  private verifySub?: Subscription;

  // last value this component sent to the parent (used to ignore our own echo)
  private lastEmitted: string | null = null;
  // last key confirmed to exist in the reference list
  private lastValidKey: string | null = null;
  private invalidShown = false;

  // reference data list, loaded once and shared by every lookup field
  private static referenceListCache$?: Observable<ReferenceData[]>;

  private columnValue(item: ReferenceValue): string | null {
    if (!this.field) return null;
    const cached = this.columnCache.get(item);
    if (cached !== undefined) return cached;

    const row = this.dynamicFieldsSvc.parseRowData(item.rowData);
    const col = this.dynamicFieldsSvc.findRowColumn(this.field, row, true);
    const v = col ? row[col] : undefined;
    const result = v === undefined || v === null || v === '' ? null : String(v);
    this.columnCache.set(item, result);
    return result;
  }

  /** what a dropdown option shows: the matching column's value, otherwise the display name */
  optionText(item: ReferenceValue): string {
    return this.columnValue(item) ?? item.displayValue;
  }

  /** true for lookup fields that come from Settings (no hardcoded dataset) */
  get isRemote(): boolean {
    return !!this.field &&
      !this.field.open &&
      (!!this.field.referenceId || !!this.field.lookupType);
  }

  /** Browse button: hardcoded lists always, reference data only for Excel lists */
  get showBrowseButton(): boolean {
    if (!this.isRemote) {
      return true;
    }
    return this.field?.sourceType === 'EXCEL';
  }

  /*==================================================
  EXCEL LISTS: Browse popup showing all columns
  ==================================================*/

  readonly remoteColumns = signal<{ columnName: string; columnLabel: string; searchable: boolean }[]>([]);
  readonly remoteRows = signal<{ item: ReferenceValue; data: Record<string, any> }[]>([]);
  readonly remoteBrowserLoading = signal(false);
  readonly remoteBrowserError = signal<string | null>(null);

  readonly filteredRemoteRows = computed(() => {
    const query = this.filterText().trim().toLowerCase();
    const rows = this.remoteRows();
    if (!query) {
      return rows;
    }

    const searchable = this.remoteColumns().filter(c => c.searchable);
    const columns = searchable.length ? searchable : this.remoteColumns();

    return rows.filter(row =>
      columns.some(c => String(row.data[c.columnName] ?? '').toLowerCase().includes(query))
    );
  });

  private loadRemoteBrowser(): void {
    this.remoteBrowserLoading.set(true);
    this.remoteBrowserError.set(null);

    this.resolveReferenceId$().pipe(
      switchMap(id =>
        id
          ? forkJoin({
              columns: this.metadata.getColumns(id),
              values: this.metadata.getValues(id)
            })
          : of(null)
      )
    ).subscribe({
      next: result => {
        if (!result) {
          this.remoteBrowserError.set('This field is not linked to a reference list.');
          this.remoteBrowserLoading.set(false);
          return;
        }

        const columns = [...result.columns]
          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          .map(c => ({
            columnName: c.columnName,
            columnLabel: c.columnLabel || c.columnName,
            searchable: !!c.searchable
          }));

        // lists without column definitions: show the key and the name
        this.remoteColumns.set(columns.length ? columns : [
          { columnName: 'lookupKey', columnLabel: 'Key', searchable: true },
          { columnName: 'displayValue', columnLabel: 'Name', searchable: true }
        ]);

        this.remoteRows.set(result.values.map(item => ({
          item,
          data: {
            lookupKey: item.lookupKey,
            displayValue: item.displayValue,
            ...this.metadata.parseRowData(item)
          }
        })));

        this.remoteBrowserLoading.set(false);
      },
      error: err => {
        console.error('[Lookup] could not load the browse list', err);
        this.remoteBrowserError.set('Could not load the list.');
        this.remoteBrowserLoading.set(false);
      }
    });
  }

  /** user clicked a row in the Excel popup: save the KEY, same as the dropdown */
  selectFromRemoteModal(item: ReferenceValue): void {
    this.verifySub?.unsubscribe();
    this.acceptItem(item);
    this.dropdownOpen.set(false);
    this.closeBrowser();
  }

    isRemoteSelected(item: ReferenceValue): boolean {
    return this.currentValue() === (this.columnValue(item) ?? item.lookupKey);
  }

  ngOnInit(): void {
    this.searchSub = this.search$.pipe(
      debounceTime(250),
      tap(() => this.remoteLoading.set(true)),
      switchMap(query =>
        this.resolveReferenceId$().pipe(
          switchMap(id =>
            id ? this.metadata.searchValues(id, query, 50) : of([] as ReferenceValue[])
          ),
          catchError(err => {
            console.error('[Lookup] reference data search failed', err);
            return of([] as ReferenceValue[]);
          })
        )
      )
    ).subscribe(items => {
      this.remoteItems.set(items);
      this.remoteLoading.set(false);
    });
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
    this.verifySub?.unsubscribe();
  }

  /** referenceId when Settings saved one, otherwise find the list by its name */
  private resolveReferenceId$(): Observable<number | null> {
    if (this.field?.referenceId) {
      return of(this.field.referenceId);
    }

    const name = this.field?.lookupType?.trim().toLowerCase();
    if (!name) {
      return of(null);
    }

    if (!BrowseComponent.referenceListCache$) {
      BrowseComponent.referenceListCache$ = this.metadata.getReferenceData().pipe(
        catchError(err => {
          console.error('[Lookup] could not load reference data list', err);
          BrowseComponent.referenceListCache$ = undefined; // try again next time
          return of([] as ReferenceData[]);
        }),
        shareReplay(1)
      );
    }

    return BrowseComponent.referenceListCache$.pipe(
      map(list => list.find(r => r.name.trim().toLowerCase() === name)?.id ?? null)
    );
  }

  private emitValue(value: string): void {
    this.lastEmitted = value;
    this.valueChange.emit(value);
  }

  private setInvalid(invalid: boolean): void {
    if (invalid) {
      this.invalidShown = true;
      this.invalidChange.emit(true);
    } else if (this.invalidShown) {
      this.invalidShown = false;
      this.invalidChange.emit(false);
    }
  }

    private acceptItem(item: ReferenceValue): void {
    // a field named after a column (e.g. Book Category Code) shows and saves that column;
    // any other lookup keeps showing the name and saving the key
    const col = this.columnValue(item);
    const saved = col ?? item.lookupKey;
    const shown = col ?? item.displayValue;

    this.lastValidKey = saved;
    this.currentValue.set(saved);
    this.displayText.set(shown);
    this.emitValue(saved);
    this.selected.emit({ ...item });
    this.setInvalid(false);
  }

  /** the text is not a list value: keep the text, save nothing, flag the error */
  private rejectText(): void {
    this.lastValidKey = null;
    this.emitValue('');
    this.setInvalid(true);
  }

    private verify$(text: string): Observable<ReferenceValue | null | 'error'> {
    const wanted = text.trim().toLowerCase();

    const find = (items: ReferenceValue[]): ReferenceValue | null =>
      items.find(i => this.columnValue(i)?.toLowerCase() === wanted) ??
      items.find(i => i.lookupKey.toLowerCase() === wanted) ??
      items.find(i => i.displayValue.toLowerCase() === wanted) ??
      null;

    return this.resolveReferenceId$().pipe(
      switchMap(id => {
        if (!id) return of(null);
        return this.metadata.searchValues(id, text.trim(), 50).pipe(
          switchMap(items => {
            const hit = find(items);
            if (hit) return of(hit);
            // the server search only looks at key and display name, so a column value
            // that differs from the key is checked against the full list
            return this.metadata.getValues(id).pipe(map(all => find(all)));
          })
        );
      }),
      catchError(err => {
        console.error('[Lookup] could not verify value', err);
        return of('error' as const);   // network problem: don't change anything
      })
    );
  }

  private verifyAndApply(text: string): void {
    const typed = text.trim();
    if (!typed) {
      this.setInvalid(false);
      return;
    }

    this.verifySub?.unsubscribe();
    this.verifySub = this.verify$(typed).subscribe(result => {
      if (result === 'error') return;
      if (this.currentValue().trim() !== typed) return; // user changed it meanwhile

      if (result) {
        this.acceptItem(result);
      } else {
        this.rejectText();
      }
    });
  }

  /** user picked a value from the remote dropdown */
  selectFromRemote(item: ReferenceValue): void {
    this.justSelected = true;
    this.verifySub?.unsubscribe();
    this.acceptItem(item);
    this.dropdownOpen.set(false);
  }

  /*==================================================
  EXISTING BEHAVIOUR (hardcoded datasets, e.g. rdaClauses)
  ==================================================*/

  ngOnChanges(changes: SimpleChanges): void {
    // the name for the saved key arrived after the key itself: swap the raw key on screen for its name
    const hintChange = changes['displayHint'];
    if (hintChange && !changes['value'] && this.isRemote) {
      const hint = String(hintChange.currentValue ?? '');
      if (hint && this.displayText() === this.currentValue() && this.currentValue() === this.value) {
        this.displayText.set(hint);
      }
    }

    const change = changes['value'];
    if (!change) return;

    const incoming: string = change.currentValue ?? '';

    if (change.firstChange) {
      this.currentValue.set(incoming);
      this.displayText.set(this.isRemote && this.displayHint ? this.displayHint : incoming);
      if (this.isRemote && incoming) {
        this.verifyAndApply(incoming);   // e.g. restored draft
      }
      return;
    }

    // remote lookups: ignore the echo of what this component just emitted
    if (this.isRemote && incoming === this.lastEmitted) {
      return;
    }

    // only sync from parent when parent's value actually differs — avoids clobbering mid-type
    if (incoming !== this.currentValue()) {
      this.currentValue.set(incoming);
      this.displayText.set(this.isRemote && this.displayHint ? this.displayHint : incoming);
      if (this.isRemote && incoming) {
        this.verifyAndApply(incoming);   // e.g. AI Index or a word clicked from the PDF
      }
    }
  }

  get dataset() {
    return this.field?.open ? POPUP_DATASETS[this.field.open] : undefined;
  }

  private parseSet(set?: string): { dataset: string; prop: string } | null {
    if (!set) return null;
    const idx = set.indexOf('-');
    if (idx === -1) return null;
    return { dataset: set.substring(0, idx), prop: set.substring(idx + 1) };
  }

  readonly filteredModalItems = computed(() => {
    const ds = this.dataset;
    if (!ds) return [];
    const query = this.filterText().trim().toLowerCase();
    if (!query) return ds.items;
    return ds.items.filter(item =>
      ds.searchKeys.some(k => String(item[k] ?? '').toLowerCase().includes(query))
    );
  });

  readonly filteredInlineOptions = computed(() => {
    const ds = this.dataset;
    if (!ds) return [];
    const query = this.currentValue().trim().toLowerCase();
    if (!query) return ds.items;
    return ds.items.filter(item =>
      ds.searchKeys.some(k => String(item[k] ?? '').toLowerCase().includes(query))
    );
  });

  openBrowser(): void {
    this.filterText.set('');
    this.browserOpen.set(true);

    if (this.isRemote) {
      this.loadRemoteBrowser();
    }
  }

  closeBrowser(): void {
    this.browserOpen.set(false);
  }

  selectFromModal(item: PopupDatasetItem): void {
    this.applySelection(item);
    this.closeBrowser();
  }

  isSelected(item: PopupDatasetItem): boolean {
    const ds = this.dataset;
    return !!ds && this.currentValue() === item[ds.displayKey];
  }

  displayValue(item: PopupDatasetItem): string {
    const ds = this.dataset;
    return ds ? String(item[ds.displayKey] ?? '') : '';
  }

  onInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.currentValue.set(val);
    this.displayText.set(val);

    if (this.isRemote) {
      // typing means there is no confirmed value yet:
      // clear the saved value, keep the text the user is typing
      this.verifySub?.unsubscribe();
      this.lastValidKey = null;
      if (this.lastEmitted !== '') {
        this.emitValue('');
      }
      this.setInvalid(false);
      this.search$.next(val);
      return;
    }

    this.valueChange.emit(val);
  }

  onFocus(): void {
    this.dropdownOpen.set(true);

    if (this.isRemote) {
      this.search$.next('');
    }
  }

  onBlur(): void {
    setTimeout(() => {
      if (this.justSelected) {
        this.justSelected = false;
        this.dropdownOpen.set(false);
        return;
      }

      // remote lookups: the text must be a real list value
      if (this.isRemote) {
        this.dropdownOpen.set(false);

        const typed = this.currentValue().trim();
        if (typed === (this.lastValidKey ?? '')) {
          this.setInvalid(false);   // empty, or already confirmed
          return;
        }

        this.verifyAndApply(typed);
        return;
      }

      const ds = this.dataset;
      const set = this.parseSet(this.field?.set);
      const typed = this.currentValue();
      const matched = ds && set
        ? ds.items.find(item => String(item[set.prop]) === typed)
        : undefined;

      if (typed && !matched) {
        this.currentValue.set('');
        this.displayText.set('');
        this.valueChange.emit('');
      }

      this.dropdownOpen.set(false);
    }, 200);
  }

  selectFromDropdown(item: PopupDatasetItem): void {
    this.justSelected = true;
    this.applySelection(item);
    this.dropdownOpen.set(false);
  }

  private applySelection(item: PopupDatasetItem): void {
    const set = this.parseSet(this.field?.set);
    const newValue = set ? String(item[set.prop] ?? '') : '';
    this.currentValue.set(newValue);
    this.displayText.set(newValue);
    this.valueChange.emit(newValue);
    this.selected.emit(item);
  }
}