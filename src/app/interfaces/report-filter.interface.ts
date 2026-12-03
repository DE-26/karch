export interface FilterControl {
  fieldName: string;
  fieldLabel: string;
  fieldType: 'select' | 'doctype';
  fieldValues: string;
}

export interface FilterState {
  [key: string]: string;
}

export interface ParsedFilter {
  fieldName: string;
  fieldLabel: string;
  fieldType: 'select' | 'doctype';
  options: ReportFilterOption[];
}

export interface ReportFilterOption {
  label: string;
  /** Set only for our own options (e.g. "Any"); the HTML translates it. Server values use label as is. */
  labelKey?: string;
  value: string;
}
