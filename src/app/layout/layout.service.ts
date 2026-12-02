import { Injectable, signal } from '@angular/core';

/** Viewport width at or below which the app uses the tablet / phone layout. */
export const COMPACT_LAYOUT_QUERY = '(max-width: 1024px)';

@Injectable({ providedIn: 'root' })
export class LayoutService {
  /** True on tablet and phone widths (sidebar becomes a slide-in drawer). */
  readonly isCompact = signal(false);
  readonly navOpen = signal(false);

  constructor() {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }

    const mql = window.matchMedia(COMPACT_LAYOUT_QUERY);
    this.isCompact.set(mql.matches);

    mql.addEventListener('change', (e) => {
      this.isCompact.set(e.matches);
      if (!e.matches) {
        this.navOpen.set(false);
      }
    });
  }

  toggleNav(): void {
    this.navOpen.update(v => !v);
  }

  closeNav(): void {
    this.navOpen.set(false);
  }
}
