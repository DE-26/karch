import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import localeSi from '@angular/common/locales/si';
import localeTa from '@angular/common/locales/ta';

// German date / number formats for the date pipe (e.g. "2. Dez. 2026")
registerLocaleData(localeDe);
// Sinhala date / number formats for the date pipe (without this, dates throw "Missing locale data for 'si'")
registerLocaleData(localeSi);
// Tamil date / number formats for the date pipe (e.g. "டிச. 2, 2026")
registerLocaleData(localeTa);

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
