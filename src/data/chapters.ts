export interface Chapter {
  id: number;
  title: string;
  subtitle: string;
  firstStageId: number;
  lastStageId: number;
}

export const CHAPTERS: Chapter[] = [
  {
    id: 1,
    title: 'البدايات',
    subtitle: 'تعلّم الإقلاع والهبوط والإنزال الجوي من الساحل حتى حاملة الطائرات.',
    firstStageId: 1,
    lastStageId: 6,
  },
  {
    id: 2,
    title: 'الإنقاذ',
    subtitle: 'اهبط في مواقع الإنقاذ، أجلِ الناجين، وأسقط قوارب النجاة في البحر.',
    firstStageId: 7,
    lastStageId: 12,
  },
  {
    id: 3,
    title: 'العواصف',
    subtitle: 'أمطار تحجب الرؤية، اضطرابات تهز الطائرة، وصواعق توقف المحرك.',
    firstStageId: 13,
    lastStageId: 18,
  },
  {
    id: 4,
    title: 'جولة حول العالم',
    subtitle: 'من الجليد القطبي إلى البراكين والأخاديد وناطحات السحاب.',
    firstStageId: 19,
    lastStageId: 24,
  },
  {
    id: 5,
    title: 'النخبة',
    subtitle: 'مراحل الخبراء التي تجمع كل التحديات في رحلة واحدة.',
    firstStageId: 25,
    lastStageId: 30,
  },
];

export function getChapterForStage(id: number): Chapter {
  return (
    CHAPTERS.find((c) => id >= c.firstStageId && id <= c.lastStageId) ??
    CHAPTERS[CHAPTERS.length - 1]
  );
}
