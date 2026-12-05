import { MissionConfig, MissionRecord } from '../types/game';
import { MISSIONS } from './missions';

/** Which illustrated scenery the World Map draws for a Region. */
export type RegionScene = 'coast' | 'archipelago' | 'storm' | 'ends' | 'peak' | 'savanna';

/** Where a Region sits on the World Map (a 1000 × 620 drawing). */
export interface RegionMapData {
  scene: RegionScene;
  /** Where the map zooms to when the Region is focused. */
  center: [number, number];
  zoom: number;
  /** Where the Region's name sits in the overview. */
  label: [number, number];
  /** Where the flight path between Regions touches this Region. */
  anchor: [number, number];
  /** Stage pins in order, first Stage first. Extra Stages are spread along this path. */
  stagePath: [number, number][];
  /** Main colour for this Region's badge and progress bar. */
  accent: string;
}

export interface Region {
  id: number;
  title: string;
  subtitle: string;
  firstStageId: number;
  lastStageId: number;
  /** The Region that must be finished to open this one (null: open from the start). */
  follows: number | null;
  /** Whether the Host of a two-player Room may pick this Region's Stages. */
  twoPlayer: boolean;
  map: RegionMapData;
}

export const REGIONS: Region[] = [
  {
    id: 1,
    title: 'الساحل',
    subtitle: 'المطار الأم على شاطئ هادئ: تعلّم الإقلاع والهبوط والإنزال حتى سطح حاملة الطائرات.',
    firstStageId: 1,
    lastStageId: 6,
    follows: null,
    twoPlayer: true,
    map: {
      scene: 'coast',
      center: [835, 478],
      zoom: 2.5,
      label: [838, 402],
      anchor: [800, 500],
      stagePath: [
        [935, 555],
        [888, 528],
        [842, 556],
        [796, 530],
        [768, 482],
        [800, 440],
      ],
      accent: '#38BDF8',
    },
  },
  {
    id: 2,
    title: 'الأرخبيل',
    subtitle: 'جزر متناثرة ومدارج قصيرة على الرمال: أجلِ الناجين وأسقط قوارب النجاة في البحر المفتوح.',
    firstStageId: 7,
    lastStageId: 12,
    follows: 1,
    twoPlayer: true,
    map: {
      scene: 'archipelago',
      center: [578, 508],
      zoom: 2.5,
      label: [585, 588],
      anchor: [585, 505],
      stagePath: [
        [668, 545],
        [630, 498],
        [588, 540],
        [548, 492],
        [510, 535],
        [496, 478],
      ],
      accent: '#2DD4BF',
    },
  },
  {
    id: 3,
    title: 'وادي العواصف',
    subtitle: 'وادٍ جبلي تحت غيوم لا تهدأ: أمطار تحجب المدرج واضطرابات تهز الجناحين وصواعق توقف المحرك.',
    firstStageId: 13,
    lastStageId: 18,
    follows: 2,
    twoPlayer: true,
    map: {
      scene: 'storm',
      center: [640, 248],
      zoom: 2.5,
      label: [650, 352],
      anchor: [640, 262],
      stagePath: [
        [722, 312],
        [690, 268],
        [648, 300],
        [606, 262],
        [576, 214],
        [622, 186],
      ],
      accent: '#A78BFA',
    },
  },
  {
    id: 4,
    title: 'أطراف العالم',
    subtitle: 'من الجليد القطبي إلى فوهة البركان، ثم أخدود ضيّق ومدينة من ناطحات السحاب.',
    firstStageId: 19,
    lastStageId: 24,
    follows: 3,
    twoPlayer: true,
    map: {
      scene: 'ends',
      center: [372, 165],
      zoom: 2.5,
      label: [380, 262],
      anchor: [380, 170],
      stagePath: [
        [298, 120],
        [340, 96],
        [404, 128],
        [446, 176],
        [402, 214],
        [340, 212],
      ],
      accent: '#F97316',
    },
  },
  {
    id: 5,
    title: 'قمة الصقور',
    subtitle: 'قلعة على أعلى جبل في العالم: مراحل الخبراء تجمع كل التحديات في رحلة واحدة.',
    firstStageId: 25,
    lastStageId: 30,
    follows: 4,
    twoPlayer: true,
    map: {
      scene: 'peak',
      center: [140, 240],
      zoom: 2.5,
      label: [176, 360],
      anchor: [150, 255],
      stagePath: [
        [212, 332],
        [168, 318],
        [118, 330],
        [88, 286],
        [126, 252],
        [150, 206],
      ],
      accent: '#FBBF24',
    },
  },
  {
    id: 6,
    title: 'السافانا',
    subtitle: 'سهول ذهبية ونهر واسع تحرسها الأسود والذئاب والتماسيح: أنقذ الناس قبل أن يصل إليهم المفترس.',
    firstStageId: 31,
    lastStageId: 36,
    follows: 2,
    twoPlayer: false,
    map: {
      scene: 'savanna',
      center: [300, 470],
      zoom: 2.5,
      label: [300, 555],
      anchor: [312, 465],
      stagePath: [
        [398, 482],
        [358, 444],
        [318, 482],
        [276, 506],
        [238, 466],
        [222, 418],
      ],
      accent: '#EAB308',
    },
  },
];

type Records = Record<number, MissionRecord | undefined>;

export function getRegionById(id: number): Region | undefined {
  return REGIONS.find((r) => r.id === id);
}

export function getRegionForStage(stageId: number): Region | undefined {
  return REGIONS.find((r) => stageId >= r.firstStageId && stageId <= r.lastStageId);
}

/** The Region's Stages that exist in the game, in order. */
export function getRegionStages(region: Region): MissionConfig[] {
  return MISSIONS.filter((m) => m.id >= region.firstStageId && m.id <= region.lastStageId).sort(
    (a, b) => a.id - b.id
  );
}

/** False while a Region is on the map but none of its Stages are in the game yet ("coming soon"). */
export function isRegionAvailable(region: Region): boolean {
  return getRegionStages(region).length > 0;
}

/** Every Stage of the Region exists and is completed. */
export function isRegionFinished(records: Records, regionId: number): boolean {
  const region = getRegionById(regionId);
  if (!region) return false;
  const stages = getRegionStages(region);
  return stages.length > 0 && stages.every((m) => records[m.id]?.completed);
}

/** The Region has Stages and the Region it follows (if any) is finished. */
export function isRegionOpen(records: Records, region: Region): boolean {
  if (!isRegionAvailable(region)) return false;
  return region.follows === null || isRegionFinished(records, region.follows);
}

/**
 * ADR 0002: a Region's first Stage is open when the Region it follows is finished
 * (or it follows none); any other Stage is open when the Stage before it in its Region is completed.
 */
export function isStageUnlocked(records: Records, stageId: number): boolean {
  const region = getRegionForStage(stageId);
  if (!region || !isRegionOpen(records, region)) return false;
  const stages = getRegionStages(region);
  const index = stages.findIndex((m) => m.id === stageId);
  if (index < 0) return false;
  if (index === 0) return true;
  return Boolean(records[stages[index - 1].id]?.completed);
}

/** The Stage after this one in the same Region, or null at the end of the Region. */
export function getNextStageInRegion(stageId: number): number | null {
  const region = getRegionForStage(stageId);
  if (!region) return null;
  const stages = getRegionStages(region);
  const index = stages.findIndex((m) => m.id === stageId);
  return index >= 0 && index + 1 < stages.length ? stages[index + 1].id : null;
}

/** The first open, not-yet-completed Stage in Region order; falls back to the first Stage. */
export function getSuggestedStageId(
  records: Records,
  filter: (region: Region) => boolean = () => true
): number {
  for (const region of REGIONS) {
    if (!filter(region) || !isRegionOpen(records, region)) continue;
    const next = getRegionStages(region).find(
      (m) => !records[m.id]?.completed && isStageUnlocked(records, m.id)
    );
    if (next) return next.id;
  }
  const first = REGIONS.find((r) => filter(r) && isRegionAvailable(r));
  return first ? getRegionStages(first)[0].id : MISSIONS[0].id;
}

/** Regions that are open with `after` but were not with `before`: used for "new Region opened". */
export function getNewlyOpenedRegions(before: Records, after: Records): Region[] {
  return REGIONS.filter((r) => !isRegionOpen(before, r) && isRegionOpen(after, r));
}
