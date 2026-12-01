import { format, parseISO, type Locale } from "date-fns";
import { enUS, ru } from "date-fns/locale";

const LOCALES: Record<string, Locale> = { en: enUS, ru };

export function formatDate(iso: string, lng = "en", pattern = "PP"): string {
  return format(parseISO(iso), pattern, {
    locale: LOCALES[lng] ?? enUS,
  });
}

export function nowISO(): string {
  return new Date().toISOString();
}

/** Format a number as currency using Intl, following the active locale. */
export function formatMoney(
  amount: number,
  currency: string,
  lng = "en"
): string {
  return new Intl.NumberFormat(lng, {
    style: "currency",
    currency,
  }).format(amount);
}
