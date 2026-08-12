import { z } from 'zod';
import { pointSchema } from './geo';
import { photoSchema } from './poi';

// Developments (новостройки) are a SEPARATE map layer from POIs, not a POI
// category. They answer a different question - "where is capital being built,
// by whom, at what price" - and carry a different fact set (price floor, class,
// escrow compliance, hotel operator, delivery date). Modelling them as POIs
// with a factual_attrs bag would push all of that into an untyped record and
// lose every constraint the catalogue depends on.

// Market segmentation used by every Sochi listing portal. Ordered cheapest to
// dearest so the UI can sort and colour-ramp by index rather than by a lookup.
export const propertyClass = z.enum(['comfort', 'business', 'premium', 'elite', 'luxury']);
export type PropertyClass = z.infer<typeof propertyClass>;

export const PROPERTY_CLASS_ORDER: readonly PropertyClass[] = [
  'comfort',
  'business',
  'premium',
  'elite',
  'luxury',
];

// What the buyer actually acquires. This is a legal distinction, not a styling
// one: an apartment carries 0,1% property tax, an apart-hotel unit 0,5-2% and
// higher utility tariffs, so it must never be inferred from the marketing name.
export const propertyType = z.enum(['apartment', 'apart_hotel', 'hotel', 'townhouse']);
export type PropertyType = z.infer<typeof propertyType>;

// Administrative districts of Greater Sochi plus the federal territory Sirius,
// which is legally separate from the city but part of the same market.
export const sochiDistrict = z.enum([
  'Центральный',
  'Хостинский',
  'Адлерский',
  'Лазаревский',
  'Сириус',
]);
export type SochiDistrict = z.infer<typeof sochiDistrict>;

// How well the geocoder pinned this record. Carried into the UI because a
// street-level pin must not be drawn with the same confidence as a building
// hit - "somewhere on this street" and "this building" are different claims.
export const geoPrecision = z.enum(['exact', 'street']);
export type GeoPrecision = z.infer<typeof geoPrecision>;

export const developerScale = z.enum(['federal', 'local', 'boutique']);
export type DeveloperScale = z.infer<typeof developerScale>;

export const developmentStatus = z.enum(['draft', 'published', 'archived']);
export type DevelopmentStatus = z.infer<typeof developmentStatus>;

export const developerSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  legalName: z.string().nullable(),
  scale: developerScale,
  officeAddress: z.string().nullable(),
  officeLocation: pointSchema.nullable(),
  geoPrecision: geoPrecision.nullable(),
  phones: z.array(z.string()),
  email: z.string().nullable(),
  website: z.string().nullable(),
  // Track record. All nullable: the research covers some developers in depth
  // and others only by their projects, and a missing figure must read as
  // "unknown" rather than as zero.
  projectsDelivered: z.number().int().nonnegative().nullable(),
  builtAreaM2: z.number().nonnegative().nullable(),
  experienceYears: z.number().int().nonnegative().nullable(),
  foundedYear: z.number().int().nullable(),
  // Единый ресурс застройщиков reliability score, 0-5.
  erzRating: z.number().min(0).max(5).nullable(),
  description: z.string().nullable(),
  status: developmentStatus,
  source: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export type Developer = z.infer<typeof developerSchema>;

export const developmentSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  developerId: z.string().uuid(),
  propertyClass,
  propertyType,
  district: sochiDistrict,
  locality: z.string().nullable(),
  address: z.string(),
  location: pointSchema,
  geoPrecision,
  // Prices in whole rubles. Integer rather than a float: 6,6 млн is exactly
  // 6600000, and money that drifts by a kopeck through binary rounding is a
  // defect even when it never reaches an invoice.
  priceFromRub: z.number().int().nonnegative().nullable(),
  priceToRub: z.number().int().nonnegative().nullable(),
  pricePerM2FromRub: z.number().int().nonnegative().nullable(),
  areaMinM2: z.number().positive().nullable(),
  areaMaxM2: z.number().positive().nullable(),
  buildingsCount: z.number().int().positive().nullable(),
  floorsMax: z.number().int().positive().nullable(),
  unitsCount: z.number().int().positive().nullable(),
  readinessPercent: z.number().int().min(0).max(100).nullable(),
  // Free text ("III квартал 2026", "конец 2027"): developers publish delivery
  // dates at inconsistent granularity, and coercing them to a date invents a
  // precision the source never had.
  deadline: z.string().nullable(),
  isCompleted: z.boolean(),
  // Sold under 214-ФЗ with escrow accounts - the single strongest buyer
  // protection signal on this market, so it is a first-class field.
  escrow214: z.boolean(),
  starRating: z.number().int().min(1).max(5).nullable(),
  hotelOperator: z.string().nullable(),
  expectedYieldPercent: z.number().nonnegative().nullable(),
  amenities: z.array(z.string()),
  description: z.string().nullable(),
  photos: z.array(photoSchema),
  website: z.string().nullable(),
  salesPhone: z.string().nullable(),
  salesAddress: z.string().nullable(),
  // Surfaces a contradiction in the source material (conflicting districts,
  // a missing building number). Rendered to the user rather than hidden: a
  // caveat the reader can see beats a coordinate that is quietly wrong.
  dataNote: z.string().nullable(),
  status: developmentStatus,
  source: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export type Development = z.infer<typeof developmentSchema>;

export const newDeveloperSchema = developerSchema.omit({ id: true, createdAt: true });
export type NewDeveloper = z.infer<typeof newDeveloperSchema>;

export const newDevelopmentSchema = developmentSchema.omit({ id: true, createdAt: true });
export type NewDevelopment = z.infer<typeof newDevelopmentSchema>;

// Read model for the map and the catalogue: a development always renders with
// its developer's name, so joining once server-side beats N lookups client-side.
export const developmentWithDeveloperSchema = developmentSchema.extend({
  developerName: z.string(),
  developerSlug: z.string(),
  developerScale,
});
export type DevelopmentWithDeveloper = z.infer<typeof developmentWithDeveloperSchema>;

// --- Display helpers (pure) -------------------------------------------------

export const PROPERTY_CLASS_LABEL: Readonly<Record<PropertyClass, string>> = {
  comfort: 'Комфорт',
  business: 'Бизнес',
  premium: 'Премиум',
  elite: 'Элит',
  luxury: 'Люкс',
};

export const PROPERTY_TYPE_LABEL: Readonly<Record<PropertyType, string>> = {
  apartment: 'Квартиры',
  apart_hotel: 'Апартаменты',
  hotel: 'Гостиничный комплекс',
  townhouse: 'Таунхаусы',
};

export const DEVELOPER_SCALE_LABEL: Readonly<Record<DeveloperScale, string>> = {
  federal: 'Федеральный',
  local: 'Локальный',
  boutique: 'Бутиковый',
};

// Compact ruble formatting for map labels and cards: 6600000 -> "6,6 млн",
// 599400000 -> "599 млн". Intl alone would render "6,6 млн ₽" only under
// notation:"compact", which also turns 950000 into "950 тыс." - correct, but
// the currency symbol placement differs per locale build, so the unit is
// appended explicitly for a stable layout.
export function formatPriceRub(rub: number | null): string | null {
  if (rub === null || rub <= 0) {
    return null;
  }
  if (rub >= 1_000_000) {
    const mln = rub / 1_000_000;
    // One decimal below 100 млн, none above: "6,6 млн" is informative,
    // "599,4 млн" is noise at that magnitude.
    const text = mln >= 100 ? Math.round(mln).toString() : mln.toFixed(1).replace(/[.,]0$/, '');
    return `${text.replace('.', ',')} млн ₽`;
  }
  return `${Math.round(rub / 1000)} тыс. ₽`;
}

export function formatAreaRange(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) {
    return `${min} – ${max} м²`;
  }
  if (min !== null) {
    return `от ${min} м²`;
  }
  if (max !== null) {
    return `до ${max} м²`;
  }
  return null;
}
