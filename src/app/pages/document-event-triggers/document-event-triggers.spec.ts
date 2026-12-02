import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DocumentEventTriggers } from './document-event-triggers';

describe('DocumentEventTriggers', () => {
  let component: DocumentEventTriggers;
  let fixture: ComponentFixture<DocumentEventTriggers>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DocumentEventTriggers]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DocumentEventTriggers);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
