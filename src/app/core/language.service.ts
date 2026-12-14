import { Injectable, inject, signal } from '@angular/core';
import {
  FormStyle, TranslationWidth, formatDate as ngFormatDate,
  getLocaleDayNames, getLocaleId, getLocaleMonthNames
} from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { timeAgo } from '../shared/utils';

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

/** Browser (Intl) locale for each language code, used by formatDateIntl(). */
const INTL_LOCALES: Record<string, string> = { en: 'en-US', de: 'de-DE', si: 'si-LK', ta: 'ta-LK' };

/** A date value as the date pipe accepts it. */
export type DateInput = string | number | Date | null | undefined;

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

  // ── Dates ──────────────────────────────────────────────────────────────

  /**
   * The language to use for dates: the current language if its date rules are
   * loaded in main.ts (registerLocaleData), otherwise English.
   */
  get dateLocale(): string {
    try {
      getLocaleId(this.current); // throws if the date rules for this language are not loaded
      return this.current;
    } catch {
      return FALLBACK;
    }
  }

  /**
   * Formats a date with an Angular date pattern, e.g. 'MMM d, y • h:mm a',
   * with month names, day names and AM/PM in the selected language.
   * Same input rules as the date pipe. Returns '' for an empty or invalid date.
   */
  formatDate(value: DateInput, pattern: string): string {
    if (value === null || value === undefined || value === '') return '';
    try {
      return ngFormatDate(value, pattern, this.dateLocale);
    } catch {
      return '';
    }
  }

  /**
   * Formats a date with the browser's own date rules (Intl) for the selected language.
   * Some browsers have no Sinhala date rules (Chrome quietly falls back to English),
   * so for those languages we use Angular's rules with `pattern` instead.
   * `locales` can override the browser locale per language, e.g. { en: 'en-GB' }.
   */
  formatDateIntl(value: DateInput, options: Intl.DateTimeFormatOptions, pattern: string,
                 locales: Record<string, string> = {}): string {
    if (value === null || value === undefined || value === '') return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    const lang = this.current;
    if (Intl.DateTimeFormat.supportedLocalesOf([lang]).length) {
      return new Intl.DateTimeFormat(locales[lang] ?? INTL_LOCALES[lang] ?? lang, options).format(date);
    }
    return this.formatDate(date, pattern);
  }

  /**
   * Swaps English month and weekday names inside a text that the server sends,
   * e.g. the chart label "Jan26" becomes "ජන26" in Sinhala. Other text is kept as it is.
   */
  translateDateWords(text: string): string {
    const locale = this.dateLocale;
    if (!text || locale === FALLBACK) return text;

    const words = new Map<string, string>();
    for (const width of [TranslationWidth.Wide, TranslationWidth.Abbreviated]) {
      const pairs: [readonly string[], readonly string[]][] = [
        [getLocaleMonthNames(FALLBACK, FormStyle.Standalone, width), getLocaleMonthNames(locale, FormStyle.Standalone, width)],
        [getLocaleDayNames(FALLBACK, FormStyle.Standalone, width), getLocaleDayNames(locale, FormStyle.Standalone, width)]
      ];
      for (const [english, local] of pairs) {
        english.forEach((name, i) => words.set(name.toLowerCase(), local[i]));
      }
    }
    // longest names first, so "June" is matched before "Jun"
    const names = [...words.keys()].sort((a, b) => b.length - a.length);
    const pattern = new RegExp(`\\b(${names.join('|')})(?![a-z])`, 'gi');
    return text.replace(pattern, match => words.get(match.toLowerCase()) ?? match);
  }

  /** "3 days ago" style text in the selected language. */
  timeAgo(input: string | Date): string {
    const { key, count } = timeAgo(input);
    return this.translate.instant(key, { count });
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
