// ── Document type label formatting ──
// "Scan_On_Demand" → "Scan On Demand"
export function formatDocTypeLabel(name: string): string {
  if (!name) return '';
  return name
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

const SERVER_UTC_OFFSET_MINUTES = 330;

// ── Parse Y_FILED_DATE format: yyyyMMddHHmmss → Date ──
// export function parseYFiledDate(dateStr: string): Date {
//   if (!dateStr) return new Date();
//   const match = dateStr.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
//   if (!match) return new Date();

//   const [, y, mo, d, h, mi, s] = match;
//   return new Date(
//   Number(y),
//   Number(mo) - 1,
//   Number(d),
//   Number(h),
//   Number(mi),
//   Number(s)
//   );  
// }
export function parseYFiledDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const match = dateStr.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (!match) return new Date();

  const [, y, mo, d, h, mi, s] = match;
  return new Date(
    Date.UTC(
      Number(y), Number(mo) - 1, Number(d),
      Number(h), Number(mi), Number(s)
    ) - SERVER_UTC_OFFSET_MINUTES * 60 * 1000
  );
}

// ── Format a Date (or raw yyyyMMddHHmmss string) as dd/mm/yyyy ──
// export function formatToDDMMYYYY(input: string | Date): string {
//   const date = typeof input === 'string' ? parseYFiledDate(input) : input;
//   const dd = String(date.getUTCDate()).padStart(2, '0');
//   const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
//   const yyyy = date.getUTCFullYear();
//   return `${dd}/${mm}/${yyyy}`;
// }
export function formatToDDMMYYYY(input: string | Date): string {
  const date = typeof input === 'string' ? parseYFiledDate(input) : input;
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

// ── Format a Date/string as dd/mm/yyyy HH:mm ──
// export function formatToDDMMYYYY_HHMM(input: string | Date): string {
//   const date = typeof input === 'string' ? parseYFiledDate(input) : input;
//   const dd = String(date.getUTCDate()).padStart(2, '0');
//   const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
//   const yyyy = date.getUTCFullYear();
//   const hh = String(date.getUTCHours()).padStart(2, '0');
//   const min = String(date.getUTCMinutes()).padStart(2, '0');
//   return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
// }

export function formatToDDMMYYYY_HHMM(input: string | Date): string {
  const date = typeof input === 'string' ? parseYFiledDate(input) : input;
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

// ── yyyy-mm-dd → used when sending dates to API ──
export function formatToYMD(input: string | Date | null | undefined): string {
  if (!input) return '';
  const date = typeof input === 'string' ? new Date(input) : input;
  if (isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

//*Replaced formatTimeAgo() 

// ── Relative "time ago" — Just now / 2 hours ago / yesterday / a week ago / one month ago / one year ago ──
// export function formatTimeAgo(input: string | Date): string {
//   const date = typeof input === 'string' ? parseYFiledDate(input) : input;
//   const now = new Date();
//   const diffMs = now.getTime() - date.getTime();
//   const diffSec = Math.floor(diffMs / 1000);
//   const diffMin = Math.floor(diffSec / 60);
//   const diffHour = Math.floor(diffMin / 60);
//   const diffDay = Math.floor(diffHour / 24);

//   if (diffSec < 60) return 'Just now';
//   if (diffMin < 60) return diffMin === 1 ? '1 minute ago' : `${diffMin} minutes ago`;
//   if (diffHour < 24) return diffHour === 1 ? '1 hour ago' : `${diffHour} hours ago`;

//   // Same calendar day check for "Today"
//   const isToday = now.toDateString() === date.toDateString();
//   if (isToday) return 'Today';

//   const yesterday = new Date(now);
//   yesterday.setDate(now.getDate() - 1);
//   const isYesterday = yesterday.toDateString() === date.toDateString();
//   if (isYesterday) return 'Yesterday';

//   if (diffDay < 7) return diffDay === 1 ? '1 day ago' : `${diffDay} days ago`;
//   if (diffDay < 30) {
//     const weeks = Math.floor(diffDay / 7);
//     return weeks === 1 ? 'A week ago' : `${weeks} weeks ago`;
//   }
//   if (diffDay < 365) {
//     const months = Math.floor(diffDay / 30);
//     return months === 1 ? 'One month ago' : `${months} months ago`;
//   }
//   const years = Math.floor(diffDay / 365);
//   return years === 1 ? 'One year ago' : `${years} years ago`;
// }

/**
 * Relative "time ago" as a translation key + number, e.g. { key: 'COMMON.TIME_AGO.DAYS', count: 3 }.
 * LanguageService.timeAgo() turns it into text in the selected language ("3 days ago", "දින 3කට පෙර").
 */
export function timeAgo(input: string | Date): { key: string; count: number } {
  const ago = (unit: string, count: number) => ({
    key: `COMMON.TIME_AGO.${count === 1 ? unit : unit + 'S'}`,
    count
  });

  const date = typeof input === 'string'
    ? parseYFiledDate(input)
    : input;

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();

  // Protect against invalid/future dates
  if (isNaN(date.getTime()) || diffMs < 0) {
    return { key: 'COMMON.TIME_AGO.JUST_NOW', count: 0 };
  }

  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);

  // A month only counts once the day of month has been reached
  let diffMonths =
    (now.getFullYear() - date.getFullYear()) * 12 +
    (now.getMonth() - date.getMonth());
  if (now.getDate() < date.getDate()) {
    diffMonths -= 1;
  }
  diffMonths = Math.max(diffMonths, 0);
  const diffYears = Math.floor(diffMonths / 12);

  // Less than 1 minute
  if (diffMinutes < 1) {
    return { key: 'COMMON.TIME_AGO.JUST_NOW', count: 0 };
  }

  // 1–59 minutes
  if (diffMinutes < 60) {
    return ago('MINUTE', diffMinutes);
  }

  // 1–23 hours
  if (diffHours < 24) {
    return ago('HOUR', diffHours);
  }

  // 1–6 days
  if (diffDays < 7) {
    return ago('DAY', diffDays);
  }

  // 1–4 weeks (until a full calendar month has passed)
  if (diffMonths < 1) {
    return ago('WEEK', diffWeeks);
  }

  // 1–11 months
  if (diffMonths < 12) {
    return ago('MONTH', diffMonths);
  }

  // 1+ years
  return ago('YEAR', diffYears);
}


// ── Turn a raw field key into a nice label ──
// Strips a leading "PREFIX_" segment, splits camelCase, and swaps
// underscores for spaces. e.g. "Y_STUDENT_ID" → "STUDENT ID"
export function generateNiceLabel(key: string): string {
  if (!key) return key;
  let name = key.replace(/^[A-Za-z]+_/, '');
  name = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  name = name.replace(/_/g, ' ');
  name = name.replace(/\s+/g, ' ').trim();
  return name;
}
 
// ── Turn a raw field key into Title Case, spaces instead of underscores ──
export function makeHumanReadable(field: string): string {
  if (!field) return '';
  return field
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}
 
// ── Strip the file extension from a filename ──
export function removeExtension(fileName: string): string {
  if (!fileName) return '';
  return fileName.substring(0, fileName.lastIndexOf('.')) || fileName;
}