import { describe, it, expect } from 'vitest';
import { ok, err, isOk, isErr, map, andThen, unwrapOr, type Result } from './result';

describe('Result', () => {
  it('constructs and narrows ok/err', () => {
    expect(isOk(ok(1))).toBe(true);
    expect(isErr(err('boom'))).toBe(true);
  });

  it('maps over ok and passes err through untouched', () => {
    expect(map(ok(2), (n: number) => n * 2)).toEqual(ok(4));
    const e: Result<string, number> = err('bad');
    expect(map(e, (n: number) => n * 2)).toEqual(e);
  });

  it('chains with andThen', () => {
    const parse = (s: string): Result<string, number> => (s === '1' ? ok(1) : err('nope'));
    expect(andThen(ok('1'), parse)).toEqual(ok(1));
    expect(andThen(err<string>('early'), parse)).toEqual(err('early'));
  });

  it('unwrapOr falls back on err', () => {
    expect(unwrapOr(ok(3), 7)).toBe(3);
    expect(unwrapOr(err('x') as Result<string, number>, 7)).toBe(7);
  });
});
