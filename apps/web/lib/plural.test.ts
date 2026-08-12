import { describe, it, expect } from 'vitest';
import { pluralRu, POINTS, PLACES } from './plural';

describe('pluralRu', () => {
  it('picks the singular form for 1 and for numbers ending in 1', () => {
    expect(pluralRu(1, POINTS)).toBe('точка');
    expect(pluralRu(21, POINTS)).toBe('точка');
    expect(pluralRu(101, POINTS)).toBe('точка');
  });

  it('picks the few form for 2-4 and numbers ending in 2-4', () => {
    expect(pluralRu(2, POINTS)).toBe('точки');
    expect(pluralRu(4, POINTS)).toBe('точки');
    expect(pluralRu(23, POINTS)).toBe('точки');
  });

  it('picks the many form for 0 and 5-9', () => {
    expect(pluralRu(0, POINTS)).toBe('точек');
    expect(pluralRu(5, POINTS)).toBe('точек');
    expect(pluralRu(9, POINTS)).toBe('точек');
  });

  // The whole reason this helper exists rather than a last-digit check.
  it('picks the many form for the 11-14 teens despite their last digit', () => {
    expect(pluralRu(11, POINTS)).toBe('точек');
    expect(pluralRu(12, POINTS)).toBe('точек');
    expect(pluralRu(13, POINTS)).toBe('точек');
    expect(pluralRu(14, POINTS)).toBe('точек');
    expect(pluralRu(111, POINTS)).toBe('точек');
    expect(pluralRu(112, POINTS)).toBe('точек');
  });

  it('resumes normal agreement at 21 after the teens', () => {
    expect(pluralRu(20, POINTS)).toBe('точек');
    expect(pluralRu(21, POINTS)).toBe('точка');
    expect(pluralRu(22, POINTS)).toBe('точки');
  });

  it('handles the real catalogue sizes the pages print', () => {
    expect(`2 563 ${pluralRu(2563, PLACES)}`).toBe('2 563 места');
    expect(`233 ${pluralRu(233, PLACES)}`).toBe('233 места');
    expect(`82 ${pluralRu(82, PLACES)}`).toBe('82 места');
    expect(`5 ${pluralRu(5, PLACES)}`).toBe('5 мест');
  });

  it('ignores sign and fraction rather than producing a wrong form', () => {
    expect(pluralRu(-2, POINTS)).toBe('точки');
    expect(pluralRu(1.7, POINTS)).toBe('точка');
  });
});
