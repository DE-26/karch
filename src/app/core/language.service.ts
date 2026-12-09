import { Injectable, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** A language code, e.g. 'en', 'si', 'de'. The list now comes from branding, so it is a plain string. */
export type Lang = string;

/** One entry of the branding <language> "options" list. */
export interface LanguageOption {
  code: string;
  name: string;   // the language's own name, e.g. "සිංහල"
  flag: string;   // a flag emoji, e.g. "🇱🇰"
}

/** The JSON inside the branding <language> tag. */
export interface LanguageConfig {
  default: string;
  options: LanguageOption[];
}

const KEY = 'app_lang';
const FALLBACK = 'en';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private translate = inject(TranslateService);

  /** Languages offered in the switcher. English only until branding arrives (or if it fails). */
  readonly options = signal<LanguageOption[]>([{ code: FALLBACK, name: 'English', flag: '🇬🇧' }]);

  /** The language the user picked (it may not have a translation file yet, e.g. Tamil). */
  readonly selected = signal<Lang>(FALLBACK);

  init(): void {
    this.translate.setDefaultLang(FALLBACK);
    this.use(localStorage.getItem(KEY) ?? FALLBACK, false);
  }

  /** Called when branding loads: sets the list and, if the user never picked one, the branding default. */
  applyBranding(config: LanguageConfig | null): void {
    const options = (config?.options ?? []).filter(o => !!o?.code);
    if (!options.length) {
      return; // nothing usable from branding: keep the current list
    }
    this.options.set(options);

    const codes = options.map(o => o.code);
    const saved = localStorage.getItem(KEY);
    if (saved && codes.includes(saved)) {
      return; // the user's own choice wins
    }
    const fallback = config && codes.includes(config.default) ? config.default : codes[0];
    this.use(fallback, false);
  }

  /**
   * Switches the language. If there is no translation file for it yet,
   * the page stays in English but the choice is still shown as selected.
   * `remember` is false when the app picks the language itself (not the user).
   */
  use(lang: Lang, remember = true): void {
    this.selected.set(lang);
    if (remember) {
      localStorage.setItem(KEY, lang);
    }
    this.translate.use(lang).subscribe({
      next: () => (document.documentElement.lang = lang),
      error: () => {
        // no <lang>.json yet → show English
        this.translate.use(FALLBACK);
        document.documentElement.lang = FALLBACK;
      }
    });
  }

  /** The language the page is actually shown in. */
  get current(): string {
    return this.translate.currentLang || FALLBACK;
  }

  /**
   * Turns a flag emoji into its country code: 🇱🇰 → "lk".
   * A flag emoji is two "regional indicator" letters, so we just read them back.
   * Returns '' if it is not a flag emoji.
   */
  flagCode(emoji: string): string {
    const letters = Array.from(emoji ?? '')
      .map(ch => (ch.codePointAt(0) ?? 0) - 0x1f1e6)
      .filter(n => n >= 0 && n < 26);
    return letters.length === 2 ? letters.map(n => String.fromCharCode(97 + n)).join('') : '';
  }
}
