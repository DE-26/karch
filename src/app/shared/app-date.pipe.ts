import { Pipe, PipeTransform, inject } from '@angular/core';
import { DateInput, LanguageService } from '../core/language.service';

/**
 * Like Angular's `date` pipe, but always in the language the user selected
 * (month names, day names and AM/PM), e.g. {{ doc.uploadedAt | appDate:'MMM d, y • h:mm a' }}.
 * Not pure, so it updates when the language changes.
 */
@Pipe({ name: 'appDate', standalone: true, pure: false })
export class AppDatePipe implements PipeTransform {
  private readonly lang = inject(LanguageService);

  transform(value: DateInput, pattern = 'mediumDate'): string {
    return this.lang.formatDate(value, pattern);
  }
}
