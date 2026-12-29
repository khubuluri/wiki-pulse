import { LanguageCode } from '../models/language';
import { withoutPronunciations } from './pronunciations';

const clean = (text: string, language: LanguageCode = 'en') =>
  withoutPronunciations(text, language);

describe('withoutPronunciations', () => {
  it('takes out the sounds and keeps the names beside them', () => {
    expect(clean('Orsha (Russian: Орша, IPA: [ˈorʂə]; Polish: Orsza) is a city.')).toBe(
      'Orsha (Russian: Орша; Polish: Orsza) is a city.',
    );
    expect(clean('Blois (French: Château de Blois, pronounced [ʃɑto d(ə) blwa]) is')).toBe(
      'Blois (French: Château de Blois) is',
    );
    expect(clean('Куба (исп. Cuba [ˈkuβa]) — государство', 'ru')).toBe(
      'Куба (исп. Cuba) — государство',
    );
  });

  it('takes out the whole bracket if nothing else was in it', () => {
    expect(clean('Durham (IPA: /ˈdʌrəm/) è una città.', 'it')).toBe('Durham è una città.');
    expect(clean('Denver (prononcé en anglais américain /ˈdɛn.vəɹ/) est', 'fr')).toBe('Denver est');
    expect(clean('Ely (pronounced "Eely") is a city.')).toBe('Ely is a city.');
    expect(clean('Witkowo [vitˈkɔvɔ] is a village.')).toBe('Witkowo is a village.');
  });

  it('takes out names that are spelled out', () => {
    expect(clean('Durham ( DURR-əm, locally ) is')).toBe('Durham is');
    expect(clean('Monte Carlo ( MON-tee KAR-loh; French: Monte-Carlo) is')).toBe(
      'Monte Carlo (French: Monte-Carlo) is',
    );
    expect(clean('Lascaux (US also lah-SKOH, "Lascaux Cave") is')).toBe(
      'Lascaux ("Lascaux Cave") is',
    );
    // A normal word in German.
    const german = 'Ein Film (US-amerikanisch) von 1950.';
    expect(clean(german, 'de')).toBe(german);
  });

  it('takes out what is left when Wikipedia removed the sounds itself', () => {
    expect(clean('Nueva York (en inglés: ), a menudo', 'es')).toBe('Nueva York, a menudo');
    expect(clean('Kremnica (; German: Kremnitz) is')).toBe('Kremnica (German: Kremnitz) is');
    expect(clean('Киев (укр. Київ, МФА: ) — столица', 'ru')).toBe('Киев (укр. Київ) — столица');
    expect(clean('Парагвай (исп. Paraguay МФА: , гуар. Paraguái)', 'ru')).toBe(
      'Парагвай (исп. Paraguay, гуар. Paraguái)',
    );
    expect(clean('Caliente , formerly Culverwell')).toBe('Caliente, formerly Culverwell');
  });

  it('knows the brackets and commas of Chinese and Japanese', () => {
    expect(clean('波波湖（西班牙語：Lago Poopó，西班牙語發音：[ˈlaɣo po.oˈpo]）是', 'zh')).toBe(
      '波波湖（西班牙語：Lago Poopó）是',
    );
    expect(clean('塚西（、）は駅。', 'ja')).toBe('塚西は駅。');
  });

  it('works with brackets inside of brackets, and with sounds in plain letters', () => {
    expect(clean('Štiavnica (Hungarian: Selmecbánya (Selmec), pronounced [ˈʃɛl]) is')).toBe(
      'Štiavnica (Hungarian: Selmecbánya (Selmec)) is',
    );
    expect(clean('Йемен (араб. اَلْيَمَن [al.ja.man]; официально)', 'ru')).toBe(
      'Йемен (араб. اَلْيَمَن; официально)',
    );
  });

  it('never takes out half of an inner bracket', () => {
    expect(clean('Ely (Hungarian: Eli (old, pronounced so); German: Elling) is')).toBe(
      'Ely (German: Elling) is',
    );
  });

  it('keeps words apart when the sounds stood between them', () => {
    expect(clean('Kiev (/kjɛf/ en français, ou /kjɛv/Киев en russe) est', 'fr')).toBe(
      'Kiev (ou Киев en russe) est',
    );
  });

  it('leaves everything else alone', () => {
    const texts = [
      'Tbilisi is the capital (since 1918).',
      'A town (Nevada/USA) of 1,234 people (2020; estimate, rounded).',
      "Gutach (lit. 'Gutach in the Breisgau'; Low Alemannic: Guetich) is a comune (municipality).",
    ];
    for (const text of texts) expect(clean(text)).toBe(text);
  });
});
