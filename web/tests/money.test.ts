import { describe, expect, it } from 'vitest';
import { MAX_AMOUNT_CENTS, parseEurToCents } from '../src/domain/money';

describe('parseEurToCents', () => {
  it.each([
    ['0', 0],
    ['2.01', 201],
    [' 1 345,7 ', 134570],
    ['1\u202f345,71', 134571],
    ['1\u00a0000 000 000,00', MAX_AMOUNT_CENTS],
  ] as const)('converts %s to exact integer cents', (amount, expected) => {
    expect(parseEurToCents(amount)).toBe(expected);
  });

  it.each(['', '1 2', '1\n000', '-1', '1.999', '1,2,3', '1e2', '1000000000.01', '9007199254740993'])(
    'rejects malformed or oversized amounts: %s', (value) => {
      expect(parseEurToCents(value)).toBeNull();
    }
  );
});
