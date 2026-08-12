import { describe, it, expect } from 'vitest';
import {
  newDevelopmentSchema,
  developmentWithDeveloperSchema,
  formatPriceRub,
  formatAreaRange,
  PROPERTY_CLASS_ORDER,
} from './development';

const validNewDevelopment = {
  slug: 'zhk-kislorod',
  name: 'ЖК «Кислород»',
  developerId: '3f1a9c40-1f2a-4f8e-8f1b-2a0c5d9e7b11',
  propertyClass: 'business' as const,
  propertyType: 'apartment' as const,
  district: 'Хостинский' as const,
  locality: 'Бытха',
  address: 'Сочи, ул. Ясногорская, 16/2',
  location: { type: 'Point' as const, coordinates: [39.7658, 43.5689] as [number, number] },
  geoPrecision: 'exact' as const,
  priceFromRub: 6_600_000,
  priceToRub: null,
  pricePerM2FromRub: null,
  areaMinM2: 36.8,
  areaMaxM2: null,
  buildingsCount: 15,
  floorsMax: 19,
  unitsCount: null,
  readinessPercent: 90,
  deadline: null,
  isCompleted: false,
  escrow214: true,
  starRating: null,
  hotelOperator: null,
  expectedYieldPercent: null,
  amenities: ['Детский сад'],
  description: null,
  photos: [],
  website: 'avadom.ru',
  salesPhone: '8 (800) 222-08-08',
  salesAddress: null,
  dataNote: null,
  status: 'published' as const,
  source: 'research',
};

describe('development schema', () => {
  it('accepts a valid new development', () => {
    expect(newDevelopmentSchema.safeParse(validNewDevelopment).success).toBe(true);
  });

  it('rejects an unknown property class', () => {
    const bad = { ...validNewDevelopment, propertyClass: 'econom' };
    expect(newDevelopmentSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a district outside Greater Sochi', () => {
    const bad = { ...validNewDevelopment, district: 'Центральный АО' };
    expect(newDevelopmentSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a non-integer price', () => {
    // Guards the mlnToRub conversion in the seed: 6.6 * 1e6 is 6600000.000000001
    // in IEEE-754, and letting that through would fail at the bigint column.
    const bad = { ...validNewDevelopment, priceFromRub: 6_600_000.000000001 };
    expect(newDevelopmentSchema.safeParse(bad).success).toBe(false);
  });

  it('requires geoPrecision so an approximate pin cannot pass as exact', () => {
    const { geoPrecision: _omitted, ...withoutPrecision } = validNewDevelopment;
    expect(newDevelopmentSchema.safeParse(withoutPrecision).success).toBe(false);
  });

  it('accepts the joined read model with developer fields', () => {
    const joined = {
      ...validNewDevelopment,
      id: '9c2b7e10-55aa-4c3d-9e01-77b3f0c2a4d5',
      createdAt: '2026-08-10T12:00:00.000Z',
      developerName: 'AVA Group',
      developerSlug: 'ava-group',
      developerScale: 'federal' as const,
    };
    expect(developmentWithDeveloperSchema.safeParse(joined).success).toBe(true);
  });
});

describe('formatPriceRub', () => {
  it('renders millions with one decimal below 100 млн', () => {
    expect(formatPriceRub(6_600_000)).toBe('6,6 млн ₽');
  });

  it('drops a trailing zero decimal', () => {
    expect(formatPriceRub(15_000_000)).toBe('15 млн ₽');
  });

  it('rounds to whole millions at or above 100 млн', () => {
    expect(formatPriceRub(599_400_000)).toBe('599 млн ₽');
  });

  it('falls back to thousands below a million', () => {
    expect(formatPriceRub(950_000)).toBe('950 тыс. ₽');
  });

  it('returns null for missing or non-positive input', () => {
    expect(formatPriceRub(null)).toBeNull();
    expect(formatPriceRub(0)).toBeNull();
  });
});

describe('formatAreaRange', () => {
  it('renders a closed band', () => {
    expect(formatAreaRange(20.3, 80.7)).toBe('20.3 – 80.7 м²');
  });

  it('renders open-ended bands', () => {
    expect(formatAreaRange(36.8, null)).toBe('от 36.8 м²');
    expect(formatAreaRange(null, 250)).toBe('до 250 м²');
  });

  it('returns null when neither bound is known', () => {
    expect(formatAreaRange(null, null)).toBeNull();
  });
});

describe('PROPERTY_CLASS_ORDER', () => {
  it('runs cheapest to dearest and covers every class exactly once', () => {
    expect(PROPERTY_CLASS_ORDER).toEqual(['comfort', 'business', 'premium', 'elite', 'luxury']);
    expect(new Set(PROPERTY_CLASS_ORDER).size).toBe(PROPERTY_CLASS_ORDER.length);
  });
});
