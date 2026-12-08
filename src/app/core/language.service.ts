import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

export type Lang = 'en' | 'de' | 'si';
const KEY = 'app_lang';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private translate = inject(TranslateService);
  readonly supported: Lang[] = ['en', 'de', 'si'];

  init(): void {
    this.translate.addLangs(this.supported);
    this.translate.setDefaultLang('en');
    const saved = localStorage.getItem(KEY) as Lang | null;
    const browser = this.translate.getBrowserLang() as Lang | undefined;
    const lang = saved ?? (browser && this.supported.includes(browser) ? browser : 'en');
    this.use(lang);
  }

  use(lang: Lang): void {
    this.translate.use(lang);
    localStorage.setItem(KEY, lang);
    document.documentElement.lang = lang;
  }

  get current(): string {
    return this.translate.currentLang || 'en';
  }
}