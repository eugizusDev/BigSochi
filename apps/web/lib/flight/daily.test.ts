import { describe, expect, it } from 'vitest';
import { awardDay, invitation, sochiDay } from './daily.js';

describe('shared daily flights', () => {
  it('changes at Sochi midnight and counts successful days rather than attempts', () => {
    const before = sochiDay(Date.parse('2026-12-31T20:59:59Z'));
    const after = sochiDay(Date.parse('2027-01-01T04:00:00+07:00'));
    expect(after).toBe(before + 1);
    const won = awardDay(undefined, before, 2);
    expect(awardDay(won, before, 1)).toEqual(won);
    expect(awardDay(won, after, 0)).toEqual(won);
    expect(awardDay(won, after, 3)).toEqual({ day: after, streak: 2, feathers: 3 });
    expect(awardDay(won, after + 1, 3)?.streak).toBe(1);
  });

  it('shares flight conditions but leaves device settings and the previous target behind', () => {
    const url = new URL('https://example.org/polet/?trial=photo&camera=eye&tier=low&backend=webgl&meter=1&beat=2');
    expect(invitation(url, 9.5, 3).search).toBe('?trial=photo&camera=eye&hour=9.5&beat=3');
    expect(invitation(url, 10).searchParams.has('beat')).toBe(false);
    const route = new URL('https://example.org/polet/?wp=43,39_44,40&label=A&label=B&air=1');
    expect(invitation(route, 13, 3).searchParams.getAll('label')).toEqual(['A', 'B']);
    expect(invitation(route, 13, 3).searchParams.has('beat')).toBe(false);
  });
});
