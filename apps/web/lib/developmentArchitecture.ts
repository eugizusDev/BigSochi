// Parameters of the schematic 3D site model for each development. The massing
// takes its building and storey counts from developmentFacts.ts; typology,
// palette, pools and planting are illustrative and never published as facts.

import { DEVELOPMENT_FACTS } from './developmentFacts';
import levelsJson from './developmentModelLevels.generated.json';

export type ArchitecturalTypology =
  | 'monolith_towers'
  | 'stylobate_cascades'
  | 'bionic_waves'
  | 'neoclassic_palace'
  | 'alpine_chalet'
  | 'coastal_pavilions'
  | 'club_atrium'
  | 'club_boutique'
  | 'british_townhouses'
  | 'resort_highrise'
  | 'm_shaped_deluxe';

export type LandscapeSetting = 'coastal' | 'foothill' | 'mountain' | 'urban_park' | 'river';

export type ArchitecturalPalette = {
  readonly wall: string;
  readonly accent: string;
  readonly roof: string;
  readonly glass: string;
  readonly trim: string;
  readonly ground: string;
};

export type SiteLandscape = {
  readonly setting: LandscapeSetting;
  readonly hasPool: boolean;
  readonly poolCount?: number;
  readonly hasStylobate?: boolean;
  readonly hasBeach?: boolean;
  readonly hasPromenade?: boolean;
  readonly hasParking?: boolean;
  readonly treesDensity: 'low' | 'medium' | 'high';
  readonly chaletsCount?: number;
};

export type TourViewpoint = {
  readonly id: 'masterplan' | 'facade' | 'courtyard' | 'panorama';
  readonly label: string;
  readonly caption: string;
  // Spherical camera target & position relative to scene center (meters).
  readonly azimuthDeg: number;
  readonly elevationDeg: number;
  readonly distanceScale: number;
  readonly targetYFactor: number;
};

type ModelSpec = {
  readonly typology: ArchitecturalTypology;
  // Illustrative massing, used only where the facts have no confirmed figure.
  readonly modelBuildings?: number;
  readonly modelFloors?: number;
  readonly palette: ArchitecturalPalette;
  readonly landscape: SiteLandscape;
};

export type DevelopmentArchitecture = {
  readonly slug: string;
  readonly typology: ArchitecturalTypology;
  readonly buildingsCount: number;
  readonly floorsMin: number;
  readonly floorsMax: number;
  readonly palette: ArchitecturalPalette;
  readonly landscape: SiteLandscape;
  readonly level: ModelLevel;
  readonly tourStops: readonly TourViewpoint[];
};

/** How far the model is backed by evidence; every model carries one. */
export type ModelLevel = 'documented' | 'siteplan' | 'schematic';

export const MODEL_LEVEL: Readonly<Record<ModelLevel, { readonly label: string; readonly note: string }>> = {
  documented: {
    label: '3D-модель по документам',
    note: 'Контуры и расстановка корпусов взяты с чертежа проекта или из OpenStreetMap, этажность из проектных документов, рельеф реальный. Рисунок окон и балконов, оттенки фасадов, высота этажа и деревья приблизительные.',
  },
  siteplan: {
    label: '3D-модель по карте',
    note: 'Контуры корпусов взяты из OpenStreetMap или с изображений застройщика, рельеф реальный. Проектными документами модель полностью не подтверждена. Фасады, высота этажа и деревья приблизительные.',
  },
  schematic: {
    label: 'Условная 3D-модель',
    note: 'Модель условная: она показывает масштаб застройки. Форма и расположение корпусов, фасады, цвета, бассейны и озеленение не повторяют проект застройщика.',
  },
};

const LEVELS = levelsJson as Readonly<Record<string, ModelLevel>>;

export function modelLevelFor(slug: string): ModelLevel {
  return Object.hasOwn(LEVELS, slug) ? LEVELS[slug]! : 'schematic';
}

type StopText = Pick<TourViewpoint, 'label' | 'caption'>;
type StopId = TourViewpoint['id'];

const SCHEMATIC_TEXT: Readonly<Record<StopId, StopText>> = {
  masterplan: { label: 'Общий вид', caption: 'Условная расстановка корпусов на участке.' },
  facade: { label: 'Высота', caption: 'Масштаб корпусов по этажности. Фасады условные.' },
  courtyard: { label: 'Двор', caption: 'Условный двор: благоустройство показано для примера.' },
  panorama: { label: 'Сверху', caption: 'Вид сверху. Двигайте время, чтобы увидеть, как меняются тени.' },
};

const PLAN_TEXT: Readonly<Record<StopId, StopText>> = {
  masterplan: { label: 'Общий вид', caption: 'Корпуса на своих местах и на реальном рельефе. Вид с юга.' },
  facade: { label: 'Высота', caption: 'Высота корпусов по числу этажей. Рисунок фасада приблизительный.' },
  courtyard: { label: 'С севера', caption: 'Та же застройка с северной стороны.' },
  panorama: { label: 'Сверху', caption: 'Север вверху. Солнце и тени рассчитаны на 21 июня для этого места.' },
};

type StopView = Omit<TourViewpoint, 'label' | 'caption'>;

const SCHEMATIC_VIEWS: readonly StopView[] = [
  { id: 'masterplan', azimuthDeg: 38, elevationDeg: 34, distanceScale: 1.38, targetYFactor: 0.25 },
  { id: 'facade', azimuthDeg: -22, elevationDeg: 13, distanceScale: 0.78, targetYFactor: 0.35 },
  { id: 'courtyard', azimuthDeg: 142, elevationDeg: 18, distanceScale: 0.85, targetYFactor: 0.16 },
  { id: 'panorama', azimuthDeg: -125, elevationDeg: 44, distanceScale: 1.15, targetYFactor: 0.45 },
];

const PLAN_VIEWS: readonly StopView[] = [
  { id: 'masterplan', azimuthDeg: 24, elevationDeg: 33, distanceScale: 1.9, targetYFactor: 0.2 },
  { id: 'facade', azimuthDeg: -32, elevationDeg: 13, distanceScale: 1.35, targetYFactor: 0.4 },
  { id: 'courtyard', azimuthDeg: 162, elevationDeg: 26, distanceScale: 1.6, targetYFactor: 0.2 },
  { id: 'panorama', azimuthDeg: 0, elevationDeg: 74, distanceScale: 2.6, targetYFactor: 0.1 },
];

const MAP_TEXT: Readonly<Record<StopId, StopText>> = {
  ...PLAN_TEXT,
  masterplan: {
    label: 'Общий вид',
    caption: 'Расстановка корпусов по карте или изображению застройщика, рельеф реальный. Вид с юга.',
  },
};

const LEVEL_TEXT = { documented: PLAN_TEXT, siteplan: MAP_TEXT, schematic: SCHEMATIC_TEXT } as const;

function tourStops(level: ModelLevel): readonly TourViewpoint[] {
  const views = level === 'schematic' ? SCHEMATIC_VIEWS : PLAN_VIEWS;
  const text = LEVEL_TEXT[level];
  return views.map((view) => ({ ...view, ...text[view.id] }));
}

const MODEL_SPECS: Readonly<Record<string, ModelSpec>> = {
  'zhk-kislorod': {
    typology: 'monolith_towers',
    palette: {
      wall: '#ece8df',
      accent: '#235e86',
      roof: '#49565e',
      glass: '#5c8ea8',
      trim: '#c9c4b8',
      ground: '#6a825d',
    },
    landscape: {
      setting: 'foothill',
      hasPool: false,
      hasParking: true,
      treesDensity: 'high',
    },
  },
  'zhk-letniy': {
    typology: 'monolith_towers',
    palette: {
      wall: '#efe8d8',
      accent: '#c8924d',
      roof: '#596166',
      glass: '#628fa5',
      trim: '#d6ccb8',
      ground: '#718960',
    },
    landscape: {
      setting: 'river',
      hasPool: false,
      hasStylobate: true,
      hasPromenade: true,
      hasParking: true,
      treesDensity: 'medium',
    },
  },
  'zhk-gornyy-kvartal': {
    typology: 'stylobate_cascades',
    palette: {
      wall: '#e6e8ea',
      accent: '#596670',
      roof: '#3f4a52',
      glass: '#537b92',
      trim: '#b8bfc4',
      ground: '#647d5a',
    },
    landscape: {
      setting: 'mountain',
      hasPool: false,
      hasStylobate: true,
      hasParking: true,
      treesDensity: 'high',
    },
  },
  'gk-neskuchnyy-sad': {
    typology: 'club_boutique',
    palette: {
      wall: '#d8c5a8',
      accent: '#9b5c42',
      roof: '#4e4641',
      glass: '#4b7387',
      trim: '#b99d7c',
      ground: '#617c56',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 2,
      treesDensity: 'high',
    },
  },
  'zhk-lestoriya': {
    typology: 'stylobate_cascades',
    palette: {
      wall: '#f0ece4',
      accent: '#875f40',
      roof: '#4b5052',
      glass: '#598299',
      trim: '#b59170',
      ground: '#5d7c52',
    },
    landscape: {
      setting: 'foothill',
      hasPool: false,
      hasStylobate: true,
      hasParking: true,
      treesDensity: 'high',
    },
  },
  'zhk-flora': {
    typology: 'monolith_towers',
    palette: {
      wall: '#f1ede3',
      accent: '#568055',
      roof: '#525d58',
      glass: '#608ca0',
      trim: '#c8b279',
      ground: '#678459',
    },
    landscape: {
      setting: 'river',
      hasPool: false,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'zhk-svetskiy-les': {
    typology: 'monolith_towers',
    palette: {
      wall: '#dfd9ce',
      accent: '#6c5a49',
      roof: '#3a4246',
      glass: '#4c758a',
      trim: '#9e9282',
      ground: '#55724b',
    },
    landscape: {
      setting: 'river',
      hasPool: true,
      poolCount: 1,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'amaya-residence': {
    typology: 'club_boutique',
    palette: {
      wall: '#ece7de',
      accent: '#2c353c',
      roof: '#39434a',
      glass: '#426d84',
      trim: '#c9b38c',
      ground: '#5d7a53',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 1,
      treesDensity: 'high',
    },
  },
  'zhk-olivia': {
    typology: 'coastal_pavilions',
    palette: {
      wall: '#f2ece0',
      accent: '#7d8a5c',
      roof: '#645c52',
      glass: '#5b8aa0',
      trim: '#d4c3a3',
      ground: '#6e8759',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 2,
      treesDensity: 'high',
    },
  },
  'marine-garden-sochi': {
    typology: 'coastal_pavilions',
    palette: {
      wall: '#f5f0e6',
      accent: '#cbb589',
      roof: '#495a66',
      glass: '#537f96',
      trim: '#e4d8c1',
      ground: '#5d7c52',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 7,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'zhk-sochi-park': {
    typology: 'monolith_towers',
    palette: {
      wall: '#e8eaed',
      accent: '#2c4c6b',
      roof: '#3b444d',
      glass: '#4b7b99',
      trim: '#c48d4e',
      ground: '#658059',
    },
    landscape: {
      setting: 'foothill',
      hasPool: false,
      hasParking: true,
      treesDensity: 'medium',
    },
  },
  'grand-cascade': {
    typology: 'neoclassic_palace',
    modelBuildings: 6,
    palette: {
      wall: '#eadcc6',
      accent: '#b7976b',
      roof: '#5f6f58',
      glass: '#4b7588',
      trim: '#d9c4a3',
      ground: '#5d7c51',
    },
    landscape: {
      setting: 'urban_park',
      hasPool: true,
      poolCount: 2,
      treesDensity: 'high',
    },
  },
  'polyana-pik': {
    typology: 'alpine_chalet',
    palette: {
      wall: '#6e7378',
      accent: '#9f6c47',
      roof: '#343a40',
      glass: '#537c94',
      trim: '#b68a5e',
      ground: '#516c49',
    },
    landscape: {
      setting: 'mountain',
      hasPool: true,
      poolCount: 1,
      chaletsCount: 7,
      treesDensity: 'high',
    },
  },
  'ak-moraviya': {
    typology: 'club_boutique',
    palette: {
      wall: '#ece5d8',
      accent: '#8a6d56',
      roof: '#5a6659',
      glass: '#558096',
      trim: '#d2c2ab',
      ground: '#5c7a50',
    },
    landscape: {
      setting: 'urban_park',
      hasPool: false,
      treesDensity: 'high',
    },
  },
  'grand-royal-residences': {
    typology: 'neoclassic_palace',
    modelFloors: 5,
    palette: {
      wall: '#f4eee1',
      accent: '#c5b084',
      roof: '#5b6862',
      glass: '#4b7388',
      trim: '#e1d5bc',
      ground: '#527248',
    },
    landscape: {
      setting: 'urban_park',
      hasPool: true,
      poolCount: 2,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'ak-luchezarnyy': {
    typology: 'coastal_pavilions',
    palette: {
      wall: '#f3f1ea',
      accent: '#3e7b91',
      roof: '#58666e',
      glass: '#4c829d',
      trim: '#d6cfc0',
      ground: '#6a845b',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 1,
      hasBeach: true,
      hasPromenade: true,
      treesDensity: 'medium',
    },
  },
  'volna-residences': {
    typology: 'bionic_waves',
    palette: {
      wall: '#f4f0e7',
      accent: '#2c8aa0',
      roof: '#647d5a',
      glass: '#48819c',
      trim: '#d8ceb9',
      ground: '#5d7c52',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 4,
      hasBeach: true,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'atrium-avenue': {
    typology: 'club_atrium',
    palette: {
      wall: '#e6e2da',
      accent: '#3b4b59',
      roof: '#496a7e',
      glass: '#5386a1',
      trim: '#b8a282',
      ground: '#6a7c62',
    },
    landscape: {
      setting: 'urban_park',
      hasPool: true,
      poolCount: 1,
      treesDensity: 'medium',
    },
  },
  'mantera-residence': {
    typology: 'm_shaped_deluxe',
    palette: {
      wall: '#f3ede1',
      accent: '#c7a461',
      roof: '#5d6c5d',
      glass: '#467a93',
      trim: '#d9c59d',
      ground: '#597b4f',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 11,
      hasBeach: true,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'zk-lesochi': {
    typology: 'british_townhouses',
    palette: {
      wall: '#9f634c',
      accent: '#e8dfd1',
      roof: '#3d4146',
      glass: '#537b90',
      trim: '#d0c4b2',
      ground: '#547348',
    },
    landscape: {
      setting: 'foothill',
      hasPool: true,
      poolCount: 1,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'gk-livingston': {
    typology: 'coastal_pavilions',
    palette: {
      wall: '#f6f5f1',
      accent: '#d2c8b6',
      roof: '#4e5b63',
      glass: '#477e9a',
      trim: '#e4dfd4',
      ground: '#5d7c54',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 2,
      hasBeach: true,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'benefit-sea-breeze': {
    typology: 'bionic_waves',
    palette: {
      wall: '#f2f1ed',
      accent: '#2f6582',
      roof: '#415059',
      glass: '#4b82a0',
      trim: '#cfd5d9',
      ground: '#667f5c',
    },
    landscape: {
      setting: 'coastal',
      hasPool: false,
      hasPromenade: true,
      treesDensity: 'medium',
    },
  },
  'benefit-sky-breeze': {
    typology: 'alpine_chalet',
    modelFloors: 4,
    palette: {
      wall: '#8c694b',
      accent: '#595f64',
      roof: '#30363c',
      glass: '#537e96',
      trim: '#c9a67c',
      ground: '#526b4a',
    },
    landscape: {
      setting: 'mountain',
      hasPool: true,
      poolCount: 1,
      chaletsCount: 3,
      treesDensity: 'high',
    },
  },
  'alean-resort-montvert': {
    typology: 'coastal_pavilions',
    modelBuildings: 5,
    palette: {
      wall: '#f5f4ef',
      accent: '#3f7887',
      roof: '#525f66',
      glass: '#50849e',
      trim: '#dad4c8',
      ground: '#5b7a50',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 3,
      hasBeach: true,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'ak-fregat-south-rise': {
    typology: 'resort_highrise',
    palette: {
      wall: '#edf0f2',
      accent: '#286485',
      roof: '#3f4d57',
      glass: '#477e9c',
      trim: '#c9d2d8',
      ground: '#5b7a52',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 2,
      hasBeach: true,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
  'ak-matisse': {
    typology: 'neoclassic_palace',
    palette: {
      wall: '#f3eadb',
      accent: '#a9895d',
      roof: '#49565e',
      glass: '#4c7185',
      trim: '#dfcfb5',
      ground: '#607a56',
    },
    landscape: {
      setting: 'urban_park',
      hasPool: false,
      treesDensity: 'medium',
    },
  },
  'le-rond-sochi': {
    typology: 'resort_highrise',
    palette: {
      wall: '#eeebe4',
      accent: '#3b6d7c',
      roof: '#4b575f',
      glass: '#4e8099',
      trim: '#cfc9bc',
      ground: '#5b7b51',
    },
    landscape: {
      setting: 'coastal',
      hasPool: true,
      poolCount: 2,
      hasPromenade: true,
      treesDensity: 'high',
    },
  },
};

export function architectureFor(slug: string): DevelopmentArchitecture | undefined {
  const spec = MODEL_SPECS[slug];
  const facts = DEVELOPMENT_FACTS[slug];
  if (!spec || !facts) return undefined;
  const level = modelLevelFor(slug);
  const [floorsMin, floorsMax] = facts.floors ?? [spec.modelFloors ?? 1, spec.modelFloors ?? 1];
  return {
    slug,
    typology: spec.typology,
    buildingsCount: facts.buildings?.[1] ?? spec.modelBuildings ?? 1,
    floorsMin,
    floorsMax,
    palette: spec.palette,
    landscape: spec.landscape,
    level,
    tourStops: tourStops(level),
  };
}
