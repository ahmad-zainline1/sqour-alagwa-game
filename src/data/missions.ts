import { MissionConfig, TerrainPoint } from '../types/game';

export const DIFFICULTY_LABELS: Record<MissionConfig['difficulty'], string> = {
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'صعب',
};

export const MISSIONS: MissionConfig[] = [
  {
    id: 1,
    title: 'رحلة التدريب الساحلية',
    subtitle: 'إقلاع وهبوط على الساحل الهادئ',
    briefing:
      'أقلع من مدرج الميناء الغربي، اعبر حلقات الملاحة الجوية الثلاث، ثم أنزل العجلات وخفّض سرعتك للهبوط بسلام في المطار الشرقي.',
    difficulty: 'easy',
    maxAttempts: 5,
    worldWidth: 5600,
    ceiling: 1150,
    windBaseX: -4,
    nightMode: false,
    maxSafeLandingSpeed: 215,
    fuelDrainRate: 0.42,
    hasDropAction: false,
    departureRunway: {
      xStart: 120,
      xEnd: 880,
      y: 80,
      name: 'مدرج الميناء الغربي',
    },
    landingRunway: {
      xStart: 4550,
      xEnd: 5400,
      y: 80,
      name: 'المطار الساحلي الشرقي',
    },
    terrainPoints: [
      { x: 0, y: 80 },
      { x: 950, y: 80 },
      { x: 1400, y: 140 },
      { x: 1950, y: 210 },
      { x: 2550, y: 120 },
      { x: 3150, y: 240 },
      { x: 3750, y: 155 },
      { x: 4300, y: 80 },
      { x: 5600, y: 80 },
    ],
    objectives: [
      { id: 'm1-r1', type: 'ring', x: 1650, y: 360, radius: 75, label: 'بوابة الساحل 1' },
      { id: 'm1-r2', type: 'ring', x: 2800, y: 470, radius: 75, label: 'بوابة التلال 2' },
      { id: 'm1-r3', type: 'ring', x: 3850, y: 350, radius: 75, label: 'بوابة الاقتراب 3' },
    ],
    windZones: [],
    sky: {
      top: '#0C356A',
      mid: '#2E77B5',
      horizon: '#F4C983',
      sunColor: '#FFE8A3',
      sunXRatio: 0.78,
      sunYRatio: 0.24,
      mountainFar: '#264E77',
      mountainNear: '#1E3F5E',
      terrainTop: '#4A8B4F',
      terrainFill: '#244A34',
      cloudColor: 'rgba(255, 250, 240, 0.75)',
    },
  },
  {
    id: 2,
    title: 'توصيل الإمدادات الطبية',
    subtitle: 'إنزال جوي للقرى الجبلية',
    briefing:
      'حلّق فوق نقاط الإنزال الثلاث المضيئة واضغط زر الإنزال الجوي لإسقاط صناديق الإمدادات، ثم توجه للهبوط الآمن في مدرج الوادي.',
    difficulty: 'easy',
    maxAttempts: 4,
    worldWidth: 6400,
    ceiling: 1200,
    windBaseX: -8,
    nightMode: false,
    maxSafeLandingSpeed: 210,
    fuelDrainRate: 0.48,
    hasDropAction: true,
    departureRunway: {
      xStart: 120,
      xEnd: 850,
      y: 90,
      name: 'قاعدة الإمداد الرئيسية',
    },
    landingRunway: {
      xStart: 5400,
      xEnd: 6220,
      y: 110,
      name: 'مدرج الوادي الأخضر',
    },
    terrainPoints: [
      { x: 0, y: 90 },
      { x: 920, y: 90 },
      { x: 1380, y: 175 },
      { x: 1850, y: 130 },
      { x: 2350, y: 130 },
      { x: 2900, y: 265 },
      { x: 3400, y: 160 },
      { x: 3900, y: 160 },
      { x: 4400, y: 245 },
      { x: 4850, y: 140 },
      { x: 5250, y: 110 },
      { x: 6400, y: 110 },
    ],
    objectives: [
      { id: 'm2-d1', type: 'drop', x: 2100, y: 130, radius: 110, label: 'القرية الغربية' },
      { id: 'm2-d2', type: 'drop', x: 3650, y: 160, radius: 110, label: 'المركز الصحي الأوسط' },
      { id: 'm2-d3', type: 'drop', x: 4720, y: 165, radius: 110, label: 'نقطة الوادي الشرقية' },
    ],
    windZones: [
      { id: 'm2-w1', x: 2700, y: 310, width: 420, height: 220, forceX: -12, forceY: 16, kind: 'gust' },
    ],
    sky: {
      top: '#154266',
      mid: '#4D8EAB',
      horizon: '#F6D7A7',
      sunColor: '#FFF0C2',
      sunXRatio: 0.65,
      sunYRatio: 0.22,
      mountainFar: '#375A6E',
      mountainNear: '#294854',
      terrainTop: '#6B994E',
      terrainFill: '#335130',
      cloudColor: 'rgba(255, 252, 245, 0.7)',
    },
  },
  {
    id: 3,
    title: 'إطفاء حرائق الغابة الجبلية',
    subtitle: 'طلعات إطفاء منخفضة بين القمم',
    briefing:
      'اقترب من بؤر الحريق الأربع على ارتفاع منخفض ومتزن وأطلق خزانات المياه لإخمادها بالكامل، ثم اهبط في مدرج المرتفعات.',
    difficulty: 'medium',
    maxAttempts: 4,
    worldWidth: 7200,
    ceiling: 1280,
    windBaseX: -14,
    nightMode: false,
    maxSafeLandingSpeed: 200,
    fuelDrainRate: 0.54,
    hasDropAction: true,
    departureRunway: {
      xStart: 120,
      xEnd: 820,
      y: 100,
      name: 'مهبط فرق الإطفاء',
    },
    landingRunway: {
      xStart: 6220,
      xEnd: 6980,
      y: 190,
      name: 'مدرج المرتفعات الشمالي',
    },
    terrainPoints: [
      { x: 0, y: 100 },
      { x: 890, y: 100 },
      { x: 1450, y: 210 },
      { x: 1950, y: 170 },
      { x: 2450, y: 340 },
      { x: 3000, y: 200 },
      { x: 3550, y: 390 },
      { x: 4150, y: 230 },
      { x: 4700, y: 350 },
      { x: 5250, y: 220 },
      { x: 5950, y: 190 },
      { x: 7200, y: 190 },
    ],
    objectives: [
      { id: 'm3-f1', type: 'fire', x: 1850, y: 178, radius: 115, label: 'حريق الوادي 1' },
      { id: 'm3-f2', type: 'fire', x: 3000, y: 200, radius: 115, label: 'حريق الصنوبر 2' },
      { id: 'm3-f3', type: 'fire', x: 4150, y: 230, radius: 115, label: 'حريق السفح 3' },
      { id: 'm3-f4', type: 'fire', x: 5250, y: 220, radius: 115, label: 'حريق التل 4' },
    ],
    windZones: [
      { id: 'm3-w1', x: 2200, y: 340, width: 450, height: 260, forceX: -18, forceY: 24, kind: 'gust' },
      { id: 'm3-w2', x: 4450, y: 360, width: 480, height: 260, forceX: -20, forceY: -18, kind: 'storm' },
    ],
    sky: {
      top: '#24314A',
      mid: '#6A5B6B',
      horizon: '#E69A62',
      sunColor: '#FFD199',
      sunXRatio: 0.28,
      sunYRatio: 0.3,
      mountainFar: '#463C4A',
      mountainNear: '#312E3B',
      terrainTop: '#4A6B3F',
      terrainFill: '#243524',
      cloudColor: 'rgba(235, 210, 190, 0.55)',
    },
  },
  {
    id: 4,
    title: 'دورية العاصفة الرملية',
    subtitle: 'ملاحة دقيقة وسط التيارات الهوائية',
    briefing:
      'اجمع إشارات المنارات الجوية الخمس المنتشرة على ارتفاعات متباينة وتجنب الاضطرابات الهوائية القوية قبل الهبوط في القاعدة الصحراوية.',
    difficulty: 'medium',
    maxAttempts: 3,
    worldWidth: 7800,
    ceiling: 1320,
    windBaseX: -20,
    nightMode: false,
    maxSafeLandingSpeed: 198,
    fuelDrainRate: 0.56,
    hasDropAction: false,
    departureRunway: {
      xStart: 120,
      xEnd: 820,
      y: 95,
      name: 'مطار الواحة الغربية',
    },
    landingRunway: {
      xStart: 6820,
      xEnd: 7580,
      y: 120,
      name: 'القاعدة الصحراوية الشرقية',
    },
    terrainPoints: [
      { x: 0, y: 95 },
      { x: 900, y: 95 },
      { x: 1550, y: 290 },
      { x: 2200, y: 150 },
      { x: 2900, y: 380 },
      { x: 3600, y: 180 },
      { x: 4300, y: 420 },
      { x: 5000, y: 210 },
      { x: 5750, y: 330 },
      { x: 6450, y: 120 },
      { x: 7800, y: 120 },
    ],
    objectives: [
      { id: 'm4-b1', type: 'beacon', x: 1600, y: 500, radius: 68, label: 'منارة الكثبان 1' },
      { id: 'm4-b2', type: 'beacon', x: 2550, y: 330, radius: 68, label: 'منارة الوادي 2' },
      { id: 'm4-b3', type: 'beacon', x: 3750, y: 610, radius: 68, label: 'منارة القمة 3' },
      { id: 'm4-b4', type: 'beacon', x: 4950, y: 390, radius: 68, label: 'منارة العاصفة 4' },
      { id: 'm4-b5', type: 'beacon', x: 6000, y: 520, radius: 68, label: 'منارة القاعدة 5' },
    ],
    windZones: [
      { id: 'm4-w1', x: 2050, y: 260, width: 520, height: 290, forceX: -26, forceY: -22, kind: 'storm' },
      { id: 'm4-w2', x: 3950, y: 440, width: 540, height: 310, forceX: -28, forceY: 26, kind: 'storm' },
      { id: 'm4-w3', x: 5400, y: 340, width: 460, height: 240, forceX: -22, forceY: -16, kind: 'gust' },
    ],
    sky: {
      top: '#3B2328',
      mid: '#9C4D35',
      horizon: '#F2B263',
      sunColor: '#FFE099',
      sunXRatio: 0.82,
      sunYRatio: 0.34,
      mountainFar: '#7C4332',
      mountainNear: '#5C3024',
      terrainTop: '#C98A4B',
      terrainFill: '#784826',
      cloudColor: 'rgba(248, 200, 150, 0.45)',
    },
  },
  {
    id: 5,
    title: 'الإنزال الجبلي الليلي',
    subtitle: 'طيران ليلي بين قمم جليدية شاهقة',
    briefing:
      'نفّذ مهمة طيران ليلي دقيق لإيصال إشارات الإنقاذ الأربع بين القمم الوعرة، ثم اهبط على المدرج الجبلي القصير والمضاء بالكشافات.',
    difficulty: 'hard',
    maxAttempts: 3,
    worldWidth: 8200,
    ceiling: 1420,
    windBaseX: -24,
    nightMode: true,
    maxSafeLandingSpeed: 188,
    fuelDrainRate: 0.6,
    hasDropAction: true,
    departureRunway: {
      xStart: 120,
      xEnd: 790,
      y: 120,
      name: 'القاعدة الجبلية الليلية',
    },
    landingRunway: {
      xStart: 7300,
      xEnd: 7980,
      y: 260,
      name: 'مهبط القمة القصير',
    },
    terrainPoints: [
      { x: 0, y: 120 },
      { x: 860, y: 120 },
      { x: 1500, y: 390 },
      { x: 2150, y: 210 },
      { x: 2800, y: 520 },
      { x: 3500, y: 240 },
      { x: 4250, y: 560 },
      { x: 4950, y: 270 },
      { x: 5700, y: 490 },
      { x: 6450, y: 280 },
      { x: 7050, y: 260 },
      { x: 8200, y: 260 },
    ],
    objectives: [
      { id: 'm5-r1', type: 'ring', x: 1750, y: 580, radius: 64, label: 'ممر الثلج 1' },
      { id: 'm5-d1', type: 'drop', x: 3500, y: 240, radius: 105, label: 'مخيم الإنقاذ 2' },
      { id: 'm5-r2', type: 'ring', x: 4600, y: 690, radius: 64, label: 'ممر القمة 3' },
      { id: 'm5-d2', type: 'drop', x: 6450, y: 280, radius: 105, label: 'محطة الرادار 4' },
    ],
    windZones: [
      { id: 'm5-w1', x: 2550, y: 530, width: 520, height: 320, forceX: -30, forceY: -26, kind: 'storm' },
      { id: 'm5-w2', x: 5350, y: 490, width: 520, height: 300, forceX: -32, forceY: 28, kind: 'storm' },
    ],
    sky: {
      top: '#040914',
      mid: '#0D1E36',
      horizon: '#1E3A5F',
      sunColor: '#E2E8F0',
      sunXRatio: 0.72,
      sunYRatio: 0.18,
      mountainFar: '#142640',
      mountainNear: '#0D1A2E',
      terrainTop: '#94A3B8',
      terrainFill: '#1E293B',
      cloudColor: 'rgba(148, 163, 184, 0.22)',
    },
  },
  {
    id: 6,
    title: 'الهبوط على حاملة الطائرات',
    subtitle: 'أصعب تحدٍ بحري فوق المحيط العاصف',
    briefing:
      'أقلع من الجزيرة الحربية، اعبر المسار التكتيكي الكامل فوق العاصفة البحرية وأسقط حزمة الطوارئ، ثم نفّذ هبوطاً دقيقاً ومتحكماً على سطح حاملة الطائرات القصير.',
    difficulty: 'hard',
    maxAttempts: 3,
    worldWidth: 8600,
    ceiling: 1380,
    windBaseX: -28,
    nightMode: false,
    isOcean: true,
    maxSafeLandingSpeed: 185,
    fuelDrainRate: 0.62,
    hasDropAction: true,
    departureRunway: {
      xStart: 100,
      xEnd: 780,
      y: 85,
      name: 'مدرج الجزيرة البحرية',
    },
    landingRunway: {
      xStart: 7650,
      xEnd: 8260,
      y: 78,
      name: 'حاملة الطائرات «النسر»',
      isCarrier: true,
    },
    terrainPoints: [
      { x: 0, y: 85 },
      { x: 840, y: 85 },
      { x: 1020, y: 28 },
      { x: 3500, y: 28 },
      { x: 3780, y: 120 },
      { x: 4220, y: 120 },
      { x: 4520, y: 28 },
      { x: 8600, y: 28 },
    ],
    objectives: [
      { id: 'm6-r1', type: 'ring', x: 1800, y: 420, radius: 62, label: 'نقطة العبور 1' },
      { id: 'm6-b1', type: 'beacon', x: 2850, y: 640, radius: 62, label: 'منارة الأسطول 2' },
      { id: 'm6-d1', type: 'drop', x: 4000, y: 120, radius: 105, label: 'جزيرة الإمداد 3' },
      { id: 'm6-r2', type: 'ring', x: 5400, y: 520, radius: 62, label: 'ممر العاصفة 4' },
      { id: 'm6-r3', type: 'ring', x: 6600, y: 310, radius: 62, label: 'بوابة الحاملة 5' },
    ],
    windZones: [
      { id: 'm6-w1', x: 2100, y: 300, width: 580, height: 340, forceX: -32, forceY: 26, kind: 'storm' },
      { id: 'm6-w2', x: 4800, y: 360, width: 640, height: 380, forceX: -35, forceY: -28, kind: 'storm' },
      { id: 'm6-w3', x: 6050, y: 220, width: 460, height: 260, forceX: -24, forceY: -14, kind: 'gust' },
    ],
    sky: {
      top: '#0D1B2A',
      mid: '#233D58',
      horizon: '#68839E',
      sunColor: '#CBD5E1',
      sunXRatio: 0.85,
      sunYRatio: 0.25,
      mountainFar: '#1B3147',
      mountainNear: '#15273A',
      terrainTop: '#566A5A',
      terrainFill: '#2E3A33',
      waterColor: '#0E3A5D',
      cloudColor: 'rgba(180, 198, 214, 0.4)',
    },
  },
];

export function getMissionById(id: number): MissionConfig {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

export function getTerrainHeight(mission: MissionConfig, x: number): number {
  const { departureRunway, landingRunway, terrainPoints } = mission;

  // Flat exact surface on runways (including aircraft carrier deck)
  if (x >= departureRunway.xStart - 25 && x <= departureRunway.xEnd + 25) {
    return departureRunway.y;
  }
  if (x >= landingRunway.xStart && x <= landingRunway.xEnd) {
    return landingRunway.y;
  }

  if (x <= terrainPoints[0].x) return terrainPoints[0].y;
  const last = terrainPoints[terrainPoints.length - 1];
  if (x >= last.x) return last.y;

  for (let i = 0; i < terrainPoints.length - 1; i++) {
    const p1: TerrainPoint = terrainPoints[i];
    const p2: TerrainPoint = terrainPoints[i + 1];
    if (x >= p1.x && x <= p2.x) {
      const t = (x - p1.x) / (p2.x - p1.x);
      // Smooth cosine interpolation for rolling hills
      const smoothT = (1 - Math.cos(t * Math.PI)) * 0.5;
      return p1.y + (p2.y - p1.y) * smoothT;
    }
  }
  return 60;
}
