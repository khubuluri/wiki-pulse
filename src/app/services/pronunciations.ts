import { LanguageCode } from '../models/language';

/** Stands where a pronunciation was, until its label is gone too. */
const GONE = '\u0000';
/** With the space before it, unless a word follows directly. */
const GONE_WITH_SPACE = new RegExp(`\\s?${GONE}(?!\\p{L})|${GONE}`, 'gu');
/** Signs that are used to write down sounds, and hardly ever in names. */
const SOUND = 'ˈˌːˑəɛɔɪʊʃʒŋɲɾɡʁθðχɣʔɨɯɕʑɒæʌɐɑœøʏʎɰɥβɸʂʐɭɳɽʈɖɟɫɹʋɘɵɜɤʙʀʲʰˠ';
/** Such as [ˈbɛʁliːn] or /ˈdɛnvər/. Nevada/USA has no such signs. */
const SOUNDS = new RegExp(
  `\\[[^\\[\\]]*[${SOUND}][^\\[\\]]*\\]|/[^/()（）;,]*[${SOUND}][^/()（）;,]*/`,
  'gu',
);
/** Within round brackets, square ones hold sounds even without such signs. */
const SQUARE_BRACKETS = /\[[^[\]]*\]/g;
const INNER_BRACKETS = /[(（][^()（）]*[)）]/g;
const BRACKETS = /(\s?)([(（])((?:[^()（）]|[(（][^()（）]*[)）])*)([)）])/g;
/** Between the parts of a bracket, but not inside a bracket within it. */
const SEPARATOR = /([;,；，、])(?![^(（]*[)）])/;
/** At the end of a part, after a name: "Paraguay IPA:". */
const LABEL = /\s*(?<!\p{L})(IPA|AFI|API|MFA|МФА)\s*[:：]?\s*$/u;
const SAYS_HOW =
  /pronounced|pronunciation|pronunc|prononc|pronúnc|aussprache|ausgesprochen|произн|発音|發音|发音|(?<!\p{L})(pron|wym)\./iu;
/** Only in English: DEN-vər, US also lah-SKOH, or MON-tee KAR-loh. */
const SPELLED_OUT =
  /^(\p{L}+:?\s){0,2}((?=\S*\p{Lu}{2})(\p{Lu}+|\p{Ll}+)?(-\u2060?(\p{Lu}+|\p{Ll}+)?)+\s?)+$/u;

/** Takes out how a name is pronounced, which few people can read, and keeps the rest of the bracket. */
export function withoutPronunciations(text: string, language: LanguageCode): string {
  return text
    .replace(SOUNDS, GONE)
    .replace(
      BRACKETS,
      (all: string, space: string, open: string, content: string, close: string) => {
        const cleaned = cleanContent(content, language);
        if (cleaned === content) return all;
        return cleaned ? space + open + cleaned + close : '';
      },
    )
    .replace(GONE_WITH_SPACE, '')
    .replace(/\s+,/g, ',');
}

/** What is left inside of a bracket. It stays as it was if there was nothing to take out. */
function cleanContent(content: string, language: LanguageCode): string {
  const parts = content
    .replace(SQUARE_BRACKETS, GONE)
    .replace(INNER_BRACKETS, (inner) => (inner.includes(GONE) ? '' : inner))
    .split(SEPARATOR);
  let cleaned = '';
  let isChanged = false;
  // Every second one is a separator.
  for (let i = 0; i < parts.length; i += 2) {
    const words = cleanPart(parts[i], language);
    isChanged ||= !words || words !== parts[i];
    if (words) cleaned += (cleaned && parts[i - 1]) + words;
  }
  return isChanged ? cleaned.trim() : content;
}

/** What is left of one part, or nothing if it was only about the pronunciation. */
function cleanPart(part: string, language: LanguageCode): string {
  if (part.trim() && !part.includes(GONE) && !isAboutSound(part.trim(), language)) {
    return part.replace(LABEL, '');
  }
  const words = part.replace(GONE_WITH_SPACE, '').replace(LABEL, '').trimEnd();
  // Words without a name only said whose pronunciation it was: "in French".
  const isOnlyLabel = /^[\p{Ll}\s.:]*$/u.test(words);
  return isOnlyLabel || isAboutSound(words.trim(), language) ? '' : words;
}

function isAboutSound(words: string, language: LanguageCode): boolean {
  // Wikipedia has often taken out the sounds itself, but not what stood before them.
  if (/[:：]$/.test(words.replace(LABEL, '')) || words === 'locally') return true;
  return SAYS_HOW.test(words) || (language === 'en' && SPELLED_OUT.test(words));
}
