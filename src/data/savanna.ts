import { finalizeMissionTerrain } from '../game/terrain';
import { PREDATOR_SPEED } from '../game/predators';
import { MissionConfig, PredatorConfig, PredatorKind, SkyPalette } from '../types/game';

/* Stages 31–36: Region السافانا. Predator rescues, single-player only. */

const SKY = {
  savanna: {
    top: '#2B5C8A', mid: '#E2A452', horizon: '#FCE3A6', sunColor: '#FFF1C1',
    sunXRatio: 0.7, sunYRatio: 0.26, mountainFar: '#A77A48', mountainNear: '#86603A',
    terrainTop: '#D6AE52', terrainFill: '#8A6A2F', cloudColor: 'rgba(255, 244, 220, 0.6)',
  },
  savannaNoon: {
    top: '#1F6FA8', mid: '#7FB8D6', horizon: '#F6E2A8', sunColor: '#FFFBEA',
    sunXRatio: 0.5, sunYRatio: 0.16, mountainFar: '#B58B55', mountainNear: '#977142',
    terrainTop: '#CFA548', terrainFill: '#7E6029', cloudColor: 'rgba(255, 255, 250, 0.75)',
  },
  savannaSunset: {
    top: '#2A1B3D', mid: '#C2512F', horizon: '#F9B54C', sunColor: '#FFD27A',
    sunXRatio: 0.25, sunYRatio: 0.4, mountainFar: '#5B2E2A', mountainNear: '#3F201C',
    terrainTop: '#C08A3E', terrainFill: '#6E4A22', cloudColor: 'rgba(255, 200, 150, 0.5)',
  },
  savannaStorm: {
    top: '#1C2333', mid: '#5A4E46', horizon: '#C9A46A', sunColor: '#F1E4C3',
    sunXRatio: 0.82, sunYRatio: 0.22, mountainFar: '#5C4A36', mountainNear: '#47392A',
    terrainTop: '#B8913F', terrainFill: '#6A5024', cloudColor: 'rgba(120, 110, 100, 0.55)',
  },
} satisfies Record<string, SkyPalette>;

type StageInput = Omit<MissionConfig, 'nightMode' | 'windZones' | 'hasDropAction'> &
  Partial<Pick<MissionConfig, 'nightMode' | 'windZones' | 'hasDropAction'>>;

function stage(input: StageInput): MissionConfig {
  return finalizeMissionTerrain({
    nightMode: false,
    windZones: [],
    hasDropAction: false,
    ...input,
  });
}

/** A Predator with its kind's default speed. */
function predator(id: string, siteId: string, kind: PredatorKind, startX: number): PredatorConfig {
  return { id, siteId, kind, startX, speed: PREDATOR_SPEED[kind] };
}

export const SAVANNA_MISSIONS: MissionConfig[] = [
  stage({
    id: 31,
    title: 'نهر التماسيح',
    subtitle: 'أول إنقاذ في السافانا',
    briefing:
      'صيادون عالقون على ضفة النهر، وتمساح يتربص في الماء خلفهم. حين تقترب سيبدأ التمساح بالزحف نحوهم ببطء. اهبط على المهبط الترابي وتوقف حتى يصعد الناجون قبل أن يصل إليهم، ثم أوصلهم إلى مخيم الحراس.',
    difficulty: 'easy',
    maxAttempts: 5,
    worldWidth: 6000,
    ceiling: 1100,
    windBaseX: -4,
    maxSafeLandingSpeed: 215,
    fuelDrainRate: 0.42,
    capacity: 6,
    departureRunway: { xStart: 120, xEnd: 840, y: 80, name: 'مهبط المحمية' },
    landingRunway: { xStart: 5000, xEnd: 5800, y: 90, name: 'مخيم الحراس' },
    terrainPoints: [
      { x: 0, y: 80 }, { x: 900, y: 80 }, { x: 1500, y: 160 }, { x: 2100, y: 200 },
      { x: 2550, y: 130 }, { x: 3450, y: 60 }, { x: 3650, y: 48 }, { x: 3850, y: 70 },
      { x: 4300, y: 150 }, { x: 4700, y: 95 }, { x: 6000, y: 90 },
    ],
    objectives: [
      { id: 'm31-s1', type: 'rescue', x: 3000, y: 110, radius: 250, survivors: 3, label: 'معسكر الصيادين' },
    ],
    predators: [predator('m31-p1', 'm31-s1', 'crocodile', 3560)],
    sky: SKY.savanna,
  }),
  stage({
    id: 32,
    title: 'سهول الأسود',
    subtitle: 'أسد جائع يقترب من القرية',
    briefing:
      'قطيع من الرعاة ينتظر على أطراف السهل، وأسد يتربص بين الأعشاب. الأسد سريع! اهبط مبكراً على مهبط القرية. وإن اقترب منهم فحلّق منخفضاً فوقه لتخيفه وتكسب وقتاً.',
    difficulty: 'medium',
    maxAttempts: 4,
    worldWidth: 6600,
    ceiling: 1200,
    windBaseX: -10,
    maxSafeLandingSpeed: 205,
    fuelDrainRate: 0.48,
    capacity: 6,
    departureRunway: { xStart: 120, xEnd: 840, y: 90, name: 'قاعدة السهول' },
    landingRunway: { xStart: 5600, xEnd: 6400, y: 100, name: 'محطة السفاري' },
    terrainPoints: [
      { x: 0, y: 90 }, { x: 900, y: 90 }, { x: 1500, y: 220 }, { x: 2100, y: 260 },
      { x: 2700, y: 200 }, { x: 3150, y: 150 }, { x: 4300, y: 240 }, { x: 4900, y: 180 },
      { x: 5400, y: 110 }, { x: 6600, y: 100 },
    ],
    objectives: [
      { id: 'm32-s1', type: 'rescue', x: 3600, y: 140, radius: 230, survivors: 4, label: 'قرية الرعاة' },
    ],
    predators: [predator('m32-p1', 'm32-s1', 'lion', 2190)],
    sky: SKY.savannaNoon,
  }),
  stage({
    id: 33,
    title: 'وادي الضباع',
    subtitle: 'موقعان وخطران',
    briefing:
      'قافلة سياحية تعطلت في موقعين بالوادي. الضباع تقترب من قرية الأكاسيا، وتمساح البحيرة يراقب الضفة. أجلِ المجموعتين بالترتيب ثم اهبط في مطار السافانا.',
    difficulty: 'medium',
    maxAttempts: 4,
    worldWidth: 8000,
    ceiling: 1250,
    windBaseX: -12,
    maxSafeLandingSpeed: 205,
    fuelDrainRate: 0.5,
    capacity: 8,
    departureRunway: { xStart: 120, xEnd: 840, y: 100, name: 'قاعدة الوادي' },
    landingRunway: { xStart: 7100, xEnd: 7900, y: 110, name: 'مطار السافانا' },
    terrainPoints: [
      { x: 0, y: 100 }, { x: 900, y: 100 }, { x: 1500, y: 230 }, { x: 2200, y: 260 },
      { x: 3500, y: 230 }, { x: 4000, y: 300 }, { x: 4600, y: 200 }, { x: 5750, y: 60 },
      { x: 6000, y: 55 }, { x: 6300, y: 80 }, { x: 6800, y: 150 }, { x: 7000, y: 110 },
      { x: 8000, y: 110 },
    ],
    objectives: [
      { id: 'm33-s1', type: 'rescue', x: 2900, y: 160, radius: 220, survivors: 3, label: 'قرية الأكاسيا' },
      { id: 'm33-s2', type: 'rescue', x: 5300, y: 120, radius: 220, survivors: 3, label: 'ضفة البحيرة' },
    ],
    predators: [
      predator('m33-p1', 'm33-s1', 'hyena', 3670),
      predator('m33-p2', 'm33-s2', 'crocodile', 5700),
    ],
    sky: SKY.savanna,
  }),
  stage({
    id: 34,
    title: 'مطاردة الذئاب',
    subtitle: 'ذئاب وأسد ومهلة محدودة',
    briefing:
      'مصورو الحياة البرية حاصرتهم الذئاب عند المخيم، وأسد يقترب من قرية الوادي. الرياح قوية فوق التلال والمهلة محدودة. أجلِ الجميع قبل أن تصل إليهم الحيوانات المفترسة.',
    difficulty: 'hard',
    maxAttempts: 3,
    worldWidth: 8600,
    ceiling: 1300,
    windBaseX: -18,
    maxSafeLandingSpeed: 198,
    fuelDrainRate: 0.55,
    capacity: 8,
    rescueDeadline: 180,
    departureRunway: { xStart: 120, xEnd: 840, y: 110, name: 'قاعدة الحراس الغربية' },
    landingRunway: { xStart: 7700, xEnd: 8400, y: 140, name: 'معسكر الحراس الشرقي' },
    terrainPoints: [
      { x: 0, y: 110 }, { x: 900, y: 110 }, { x: 1500, y: 260 }, { x: 2300, y: 300 },
      { x: 3700, y: 330 }, { x: 4300, y: 420 }, { x: 4900, y: 280 }, { x: 6300, y: 260 },
      { x: 7000, y: 220 }, { x: 7500, y: 140 }, { x: 8600, y: 140 },
    ],
    objectives: [
      { id: 'm34-s1', type: 'rescue', x: 3000, y: 200, radius: 210, survivors: 4, label: 'مخيم المصورين' },
      { id: 'm34-s2', type: 'rescue', x: 5600, y: 170, radius: 210, survivors: 4, label: 'قرية الوادي' },
    ],
    predators: [
      predator('m34-p1', 'm34-s1', 'wolves', 1870),
      predator('m34-p2', 'm34-s2', 'lion', 6640),
    ],
    windZones: [
      { id: 'm34-w1', x: 4200, y: 420, width: 520, height: 320, forceX: -24, forceY: -14, kind: 'strong' },
    ],
    sky: SKY.savannaNoon,
  }),
  stage({
    id: 35,
    title: 'غروب السافانا',
    subtitle: 'سباق مع الشمس والمفترسين',
    briefing:
      'الشمس تغرب والحيوانات المفترسة تخرج للصيد. أسد يقترب من تلة الزرافات، والضباع تحاصر بئر الواحة. الرياح تهب مع الغروب، فاهبط بدقة وأجلِ الناجين قبل انتهاء المهلة.',
    difficulty: 'hard',
    maxAttempts: 3,
    worldWidth: 9000,
    ceiling: 1300,
    windBaseX: -20,
    maxSafeLandingSpeed: 195,
    fuelDrainRate: 0.56,
    capacity: 8,
    rescueDeadline: 175,
    departureRunway: { xStart: 120, xEnd: 860, y: 100, name: 'مهبط الغروب' },
    landingRunway: { xStart: 8100, xEnd: 8800, y: 120, name: 'مهبط النجدة' },
    terrainPoints: [
      { x: 0, y: 100 }, { x: 920, y: 100 }, { x: 1600, y: 280 }, { x: 2300, y: 320 },
      { x: 3800, y: 300 }, { x: 4400, y: 380 }, { x: 5000, y: 260 }, { x: 5500, y: 200 },
      { x: 6700, y: 250 }, { x: 7400, y: 200 }, { x: 7900, y: 120 }, { x: 9000, y: 120 },
    ],
    objectives: [
      { id: 'm35-s1', type: 'rescue', x: 3100, y: 180, radius: 205, survivors: 4, label: 'تلة الزرافات' },
      { id: 'm35-s2', type: 'rescue', x: 6000, y: 150, radius: 205, survivors: 4, label: 'بئر الواحة' },
    ],
    predators: [
      predator('m35-p1', 'm35-s1', 'lion', 4160),
      predator('m35-p2', 'm35-s2', 'hyena', 4900),
    ],
    windZones: [
      { id: 'm35-w1', x: 4400, y: 380, width: 500, height: 300, forceX: -20, forceY: -10, kind: 'gust' },
    ],
    sky: SKY.savannaSunset,
  }),
  stage({
    id: 36,
    title: 'ملك السافانا',
    subtitle: 'ثلاثة مواقع وعاصفة',
    briefing:
      'عاصفة تقترب من المحمية الكبرى، والحيوانات المفترسة تحاصر ثلاث مجموعات: تمساح عند النهر، وذئاب على الهضبة، وأسد قرب قرية السهل. أجلِ الجميع بالترتيب، وتجاوز العاصفة، وأخِف المفترسين بالطيران المنخفض إن اقتربوا.',
    difficulty: 'expert',
    maxAttempts: 3,
    worldWidth: 10400,
    ceiling: 1400,
    windBaseX: -22,
    maxSafeLandingSpeed: 188,
    fuelDrainRate: 0.6,
    capacity: 10,
    rescueDeadline: 240,
    departureRunway: { xStart: 120, xEnd: 860, y: 100, name: 'بوابة المحمية' },
    landingRunway: { xStart: 9500, xEnd: 10200, y: 120, name: 'مطار المحمية الكبرى' },
    terrainPoints: [
      { x: 0, y: 100 }, { x: 920, y: 100 }, { x: 1500, y: 240 }, { x: 2100, y: 200 },
      { x: 3050, y: 50 }, { x: 3250, y: 45 }, { x: 3500, y: 120 }, { x: 4100, y: 300 },
      { x: 4700, y: 330 }, { x: 6000, y: 360 }, { x: 6600, y: 300 }, { x: 7200, y: 220 },
      { x: 8600, y: 250 }, { x: 9100, y: 180 }, { x: 9400, y: 120 }, { x: 10400, y: 120 },
    ],
    objectives: [
      { id: 'm36-s1', type: 'rescue', x: 2700, y: 120, radius: 200, survivors: 3, label: 'ضفة النهر' },
      { id: 'm36-s2', type: 'rescue', x: 5300, y: 220, radius: 200, survivors: 4, label: 'هضبة الذئاب' },
      { id: 'm36-s3', type: 'rescue', x: 7900, y: 160, radius: 200, survivors: 3, label: 'قرية السهل' },
    ],
    predators: [
      predator('m36-p1', 'm36-s1', 'crocodile', 3150),
      predator('m36-p2', 'm36-s2', 'wolves', 4190),
      predator('m36-p3', 'm36-s3', 'lion', 8940),
    ],
    windZones: [
      { id: 'm36-w1', x: 6400, y: 380, width: 480, height: 320, forceX: -26, forceY: -12, kind: 'strong' },
    ],
    stormCells: [
      { id: 'm36-c1', x: 3600, y: 300, width: 800, height: 700, kind: 'storm', intensity: 0.6, turbulence: 0.45, lightning: false },
    ],
    sky: SKY.savannaStorm,
  }),
];
