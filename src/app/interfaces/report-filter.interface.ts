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
  value: string;
}
