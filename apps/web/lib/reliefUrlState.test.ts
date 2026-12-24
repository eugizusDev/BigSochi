import { describe, expect, it } from 'vitest';
import { decodeRelief, encodeRelief } from './reliefUrlState';

const cut = { a: { lat: 43.7, lng: 40.196 }, b: { lat: 43.622, lng: 40.318 } };

describe('relief URL state', () => {
  it('round-trips every tool', () => {
    const state = { tilt: true, contours: true, cut, sun: { day: '2026-12-23', hour: 10.25 } };
    expect(decodeRelief('?' + new URLSearchParams(encodeRelief(state)))).toEqual(state);
  });

  it('adds nothing to the address of a plain map', () => {
    expect(encodeRelief({ tilt: false, contours: false, cut: null, sun: null })).toEqual([]);
  });

  it('rejects broken or impossible sections', () => {
    for (const raw of ['', '43.7,40.1', '43.7,40.1_x,40.3', '143.7,40.1_43.6,40.3', '43.7,40.1_43.6,40.3_1,1']) {
      expect(decodeRelief('?cut=' + encodeURIComponent(raw)).cut).toBeNull();
    }
  });

  it('ignores unknown values', () => {
    expect(decodeRelief('?view=globe&iso=yes&sun=noon')).toEqual({
      tilt: false,
      contours: false,
      cut: null,
      sun: null,
    });
  });
});
