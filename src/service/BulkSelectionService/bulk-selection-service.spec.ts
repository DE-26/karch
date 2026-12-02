import { TestBed } from '@angular/core/testing';

import { BulkSelectionService } from './bulk-selection-service';

describe('BulkSelectionService', () => {
  let service: BulkSelectionService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(BulkSelectionService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
