// Russian numeric agreement. Getting this wrong is not cosmetic on a Russian
// language site - "4 точек" reads as machine output and undermines every other
// claim on the page.
//
// The rule has three forms and one trap: 11-14 take the "many" form even though
// they end in 1-4, so the teens must be checked before the last digit.
//
// Intl.PluralRules would also work, but it returns CLDR category names, so a
// caller still has to supply the three strings and map them - this is the same
// data with less indirection and no locale-loading dependency.

export type PluralForms = {
  // 1, 21, 31 ... (but not 11)
  readonly one: string;
  // 2-4, 22-24 ... (but not 12-14)
  readonly few: string;
  // 0, 5-20, 25-30 ...
  readonly many: string;
};

export function pluralRu(n: number, forms: PluralForms): string {
  const abs = Math.abs(Math.trunc(n));
  const teens = abs % 100;
  if (teens >= 11 && teens <= 14) {
    return forms.many;
  }
  const last = abs % 10;
  if (last === 1) return forms.one;
  if (last >= 2 && last <= 4) return forms.few;
  return forms.many;
}

export const PLACES: PluralForms = { one: 'место', few: 'места', many: 'мест' };
export const OBJECTS: PluralForms = { one: 'объект', few: 'объекта', many: 'объектов' };
export const POINTS: PluralForms = { one: 'точка', few: 'точки', many: 'точек' };
export const STOPS: PluralForms = {
  one: 'остановка',
  few: 'остановки',
  many: 'остановок',
};
