import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';
import { LucideAngularModule, Hand } from 'lucide-angular';

/*==================================================
REUSABLE PDF PREVIEWER
Accepts a raw base64 PDF string (with or without a
`data:application/pdf;base64,` prefix), converts it to
a blob URL, and renders it via ngx-extended-pdf-viewer.

Toolbar exposes only: Scroll, Pagination, Zoom, Fit.
(No "Select text" / "Find" — trimmed on purpose.)

Usage:
  <app-pdf-previewer [base64Data]="record.base64Content"
                      (pdfLoadedEvent)="onLoaded($event)">
  </app-pdf-previewer>
==================================================*/

@Component({
  selector: 'app-pdf-previewer',
  standalone: true,
  imports: [CommonModule, NgxExtendedPdfViewerModule, LucideAngularModule],
  templateUrl: './pdf-previewer.html',
  styleUrl: './pdf-previewer.scss'
})
export class PdfPreviewer implements OnChanges, OnDestroy {

  /** Raw base64 PDF content. Plain base64 or a full data-URL both work. */
  @Input() base64Data: string | null | undefined = null;

  /** Emits the total page count once the document has finished loading. */
  @Output() pdfLoadedEvent = new EventEmitter<number>();

  readonly Hand = Hand;

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly pdfSrc = signal<string | null>(null);
  readonly currentPage = signal(1);
  readonly totalPages = signal(1);
  readonly zoom = signal<number | 'auto'>('auto');
  readonly fitActive = signal(true);

  /** Scroll/pan is the only navigation mode exposed — always on. */
  readonly handToolActive = signal(true);

  private blobUrl: string | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if ('base64Data' in changes) {
      this.loadFromBase64(this.base64Data);
    }
  }

  private loadFromBase64(base64: string | null | undefined): void {
    this.revokeBlobUrl();

    this.pdfSrc.set(null);
    this.error.set(null);
    this.currentPage.set(1);
    this.totalPages.set(1);
    this.zoom.set('auto');
    this.fitActive.set(true);

    if (!base64) {
      return;
    }

    this.loading.set(true);

    try {
      // strip a "data:application/pdf;base64," prefix if present
      const cleaned = base64.includes(',') ? base64.split(',').pop()! : base64;
      const blob = this.base64ToPdfBlob(cleaned);

      this.blobUrl = URL.createObjectURL(blob);
      this.pdfSrc.set(this.blobUrl);
    } catch (err) {
      console.error('Failed to decode base64 PDF', err);
      this.error.set('Could not load this document.');
    } finally {
      this.loading.set(false);
    }
  }

  private base64ToPdfBlob(base64: string): Blob {
    const byteChars = atob(base64);
    const byteNumbers = new Array(byteChars.length);

    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }

    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: 'application/pdf' });
  }

  private revokeBlobUrl(): void {
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
  }

  zoomIn(): void {
    this.fitActive.set(false);
    const current = typeof this.zoom() === 'number' ? (this.zoom() as number) : 100;
    this.zoom.set(Math.min(current + 10, 500));
  }

  zoomOut(): void {
    this.fitActive.set(false);
    const current = typeof this.zoom() === 'number' ? (this.zoom() as number) : 100;
    this.zoom.set(Math.max(current - 10, 20));
  }

  fitWidth(): void {
    this.fitActive.set(true);
    this.zoom.set('auto');
  }

  previousPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.update(v => v - 1);
    }
  }

  nextPage(): void {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update(v => v + 1);
    }
  }

  onPdfLoaded(event: any): void {
    const pages = event?._pdfInfo?.numPages;
    if (pages) {
      this.totalPages.set(pages);
      this.pdfLoadedEvent.emit(pages);
    }
  }

  ngOnDestroy(): void {
    this.revokeBlobUrl();
  }
}
