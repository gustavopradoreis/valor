import type { Cents } from './types';

export const MAX_PRICE_CENTS: Cents = 9_999_999;

/** Formats cents as "$1,234.56". */
export function formatUSD(cents: Cents): string {
  const negative = cents < 0;
  const absolute = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(absolute / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = (absolute % 100).toString().padStart(2, '0');
  return `${negative ? '-' : ''}$${dollars}.${fraction}`;
}

export function formatDecimal(cents: Cents): string {
  return formatUSD(cents).replace('$', '');
}

export function parseUSD(text: string): Cents | null {
  const cleaned = text.replace(/\s|\$/g, '');
  if (cleaned === '') return null;

  let integerPart: string;
  let decimalPart = '';

  if (cleaned.includes('.')) {
    const pieces = cleaned.split('.');
    if (pieces.length !== 2) return null;
    integerPart = (pieces[0] ?? '').replace(/,/g, '');
    decimalPart = pieces[1] ?? '';
  } else if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    // "1,234" is thousands; any other lone comma is tolerated as the decimal mark ("35,5")
    integerPart = cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    const pieces = cleaned.split(',');
    if (pieces.length !== 2) return null;
    integerPart = pieces[0] ?? '';
    decimalPart = pieces[1] ?? '';
  } else {
    integerPart = cleaned;
  }

  if (!/^\d+$/.test(integerPart) || !/^\d{0,2}$/.test(decimalPart)) return null;

  const cents = Number(integerPart) * 100 + Number(decimalPart.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

export type PriceValidation =
  | { ok: true; priceCents: Cents }
  | { ok: false; message: string };

export function validatePriceInput(text: string): PriceValidation {
  const cents = parseUSD(text);
  if (cents === null) {
    return { ok: false, message: 'Enter an amount in dollars, for example 35.00.' };
  }
  if (cents <= 0) {
    return { ok: false, message: 'The price must be greater than zero.' };
  }
  if (cents > MAX_PRICE_CENTS) {
    return { ok: false, message: `The maximum price is ${formatUSD(MAX_PRICE_CENTS)}.` };
  }
  return { ok: true, priceCents: cents };
}
