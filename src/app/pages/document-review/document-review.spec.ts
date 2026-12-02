import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DocumentReview } from './document-review';
import { CoreApiService } from '../../../service/CoreApiService/core-api-service';

describe('DocumentReview', () => {
  let component: DocumentReview;
  let fixture: ComponentFixture<DocumentReview>;
  let api: jasmine.SpyObj<CoreApiService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj('CoreApiService', ['getDocumentBase64']);

    await TestBed.configureTestingModule({
      imports: [DocumentReview],
      providers: [{ provide: CoreApiService, useValue: api }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DocumentReview);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should reject non-PDF files before creating a PDF blob URL', () => {
    const pngBase64 = btoa('PNGDATA');
    api.getDocumentBase64.and.returnValue(of({ base64Content: pngBase64 }));

    component.selectRecord({ id: '123', fileName: 'scan.png', docType: 'Image', metadata: {} });

    expect(component.pdfSrc()).toBeNull();
    expect(component.pdfError()).toContain('PDF');
  });

  it('should allow PDF payloads to render in the viewer', () => {
    const pdfBase64 = btoa('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
    api.getDocumentBase64.and.returnValue(of({ base64Content: pdfBase64 }));

    component.selectRecord({ id: '123', fileName: 'report.pdf', docType: 'PDF', metadata: {} });

    expect(component.pdfSrc()).not.toBeNull();
    expect(component.pdfError()).toBeNull();
  });
});
