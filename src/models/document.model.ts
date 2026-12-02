export interface DocumentNote {
  id: string;
  text: string;
  createdAt: Date;
  synced: boolean;
  author?: string;
  initials?: string;
  color?: string;
}

export interface DynamicField {
  fieldName: string;
  label: string;
  fieldType: 'text' | 'number' | 'date' | 'checkbox' | 'select' | 'popup';
  required?: boolean;
  maxLen?: number;
  minLen?: number;
  options?: string[];
  onLabel?: string;
  offLabel?: string;
  storeAsBoolean?: boolean;
  open?: string;       
  set?: string;       
  dependsOn?: string;  
  lookupChild?: boolean;
  disabled?: boolean; 
  displayOrder?: number; 
  regex?: string; 
  lookupType?: string;    
  referenceId?: number;   
  sourceType?: 'DATABASE' | 'EXCEL';
}

export interface StoredDocument {
  id: string;                 // local id, used before filing
  serverDocumentId?: number;  // real backend id — only set after successful filing/indexing
  name: string;
  size: number;
  sizeText: string;
  uploadedAt: Date;
  status: 'Pending' | 'Filed';
  openQueue: boolean;

  documentTypeId?: number;
  documentType?: string;
  fieldValues: Record<string, any>;

  notes: DocumentNote[];
}
