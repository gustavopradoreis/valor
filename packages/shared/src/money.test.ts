import { describe, expect, it } from 'vitest';
import { MAX_PRICE_CENTS, formatDecimal, formatUSD, parseUSD, validatePriceInput } from './money';

describe('formatUSD', () => {
  it.each([
    [0, '$0.00'],
    [5, '$0.05'],
    [950, '$9.50'],
    [3200, '$32.00'],
    [7850, '$78.50'],
    [123456, '$1,234.56'],
    [100000000, '$1,000,000.00'],
    [-1450, '-$14.50'],
  ])('formats %i cents as %s', (cents, expected) => {
    expect(formatUSD(cents)).toBe(expected);
  });

  it('formats the edit field value without the symbol', () => {
    expect(formatDecimal(3500)).toBe('35.00');
    expect(formatDecimal(123456)).toBe('1,234.56');
  });
});

describe('parseUSD', () => {
  it.each([
    ['35', 3500],
    ['35.5', 3550],
    ['35.00', 3500],
    ['$35.00', 3500],
    ['  14.50 ', 1450],
    ['0.05', 5],
    ['1,234.56', 123456],
    ['1,234', 123400],
    ['35,50', 3550],
    ['35,5', 3550],
    ['0', 0],
  ])('reads "%s" as %i cents', (text, expected) => {
    expect(parseUSD(text)).toBe(expected);
  });

  it.each(['', '   ', 'abc', '35.555', '3.5.0', '-10', '1e3', '12.3x', '$'])(
    'rejects "%s"',
    (text) => {
      expect(parseUSD(text)).toBeNull();
    },
  );

  it('is the inverse of formatUSD for whole cent values', () => {
    for (const cents of [1, 99, 100, 950, 3200, 7850, 123456, MAX_PRICE_CENTS]) {
      expect(parseUSD(formatUSD(cents))).toBe(cents);
    }
  });
});

describe('validatePriceInput', () => {
  it('accepts a positive price', () => {
    expect(validatePriceInput('35.00')).toEqual({ ok: true, priceCents: 3500 });
  });

  it('requires a price greater than zero', () => {
    expect(validatePriceInput('0')).toEqual({
      ok: false,
      message: 'The price must be greater than zero.',
    });
    expect(validatePriceInput('0.00').ok).toBe(false);
  });

  it('rejects text that is not an amount in dollars', () => {
    for (const text of ['', 'free', '-5', '12.345']) {
      expect(validatePriceInput(text)).toEqual({
        ok: false,
        message: 'Enter an amount in dollars, for example 35.00.',
      });
    }
  });

  it('rejects amounts above the demo limit', () => {
    expect(validatePriceInput('99,999.99')).toEqual({ ok: true, priceCents: MAX_PRICE_CENTS });
    expect(validatePriceInput('100,000.00').ok).toBe(false);
  });
});
