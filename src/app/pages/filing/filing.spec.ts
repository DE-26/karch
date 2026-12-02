import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Filing } from './filing';

describe('Filing', () => {
  let component: Filing;
  let fixture: ComponentFixture<Filing>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Filing]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Filing);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should preserve notes in the draft when re-opening the document', () => {
    const note = {
      id: 'note-1',
      text: 'Customer asked for follow-up',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      synced: false,
      author: 'Alice',
      initials: 'AL',
      color: '#7C3AED'
    };

    const doc = {
      id: 'doc-1',
      name: 'sample.pdf',
      size: 123,
      sizeText: '123 B',
      uploadedAt: new Date('2026-01-01T00:00:00Z'),
      status: 'Pending',
      openQueue: false,
      documentTypeId: 9,
      documentType: 'Invoice',
      fieldValues: { InvoiceNo: 'INV-101' },
      notes: [note]
    } as any;

    (component as any).saveDraft(doc);
    const restored = (component as any).applyDraftsToDocs([doc]);

    expect(restored[0].notes).toEqual(doc.notes);
  });
});
