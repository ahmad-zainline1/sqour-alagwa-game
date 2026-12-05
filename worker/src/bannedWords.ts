/*
 * A small list of words a Pilot Name may not contain. Matched against the name's key
 * (see pilotNames.ts: lowercased, Arabic letter variants folded, spaces removed), so
 * spacing tricks don't get round it. Admins can rename or hide anything that slips through.
 * Keep entries in the same folded form: lowercase Latin, Arabic with ا/ه/ي folded.
 * Avoid very short Arabic roots: they hide inside ordinary names (e.g. زبيدة, مكسيم).
 */
export const BANNED_WORDS: readonly string[] = [
  // English
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'nigger', 'nigga',
  'fag', 'rape', 'porn', 'sex', 'nazi', 'hitler', 'kill',
  // Impersonation of the team
  'admin', 'moderator', 'sqouralagwa', 'سقور',
  'مشرف', 'اداره', 'فريقاللعبه',
  // Arabic (folded)
  'كلب', 'حمار', 'خنزير', 'شرموط', 'عاهره', 'قحبه', 'زاني', 'منيوك', 'متناك',
  'طيز', 'لوطي', 'خول', 'عرص', 'وسخ', 'حقير',
];
