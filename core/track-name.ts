// Idioma y nombre visible de un archivo de subtítulos, deducidos de su nombre.

export interface TrackName {
  readonly language: string | null;
  readonly label: string;
}

// Lista cerrada: casi cualquier trigrama es un idioma según ISO 639-3 («the», «and»…).
const LANGUAGES: readonly { code: string; label: string; codes: string; names: string }[] = [
  { code: 'en', label: 'English', codes: 'en eng', names: 'english inglés ingles' },
  {
    code: 'es',
    label: 'Español',
    codes: 'es spa esp',
    names: 'spanish español espanol castellano',
  },
  { code: 'fr', label: 'Français', codes: 'fr fre fra', names: 'french français francés frances' },
  { code: 'de', label: 'Deutsch', codes: 'de ger deu', names: 'german deutsch alemán aleman' },
  { code: 'it', label: 'Italiano', codes: 'it ita', names: 'italian italiano' },
  { code: 'pt', label: 'Português', codes: 'pt por pob', names: 'portuguese português portugués' },
  { code: 'ca', label: 'Català', codes: 'ca cat', names: 'catalan català catalán' },
  { code: 'gl', label: 'Galego', codes: 'gl glg', names: 'galician galego gallego' },
  { code: 'eu', label: 'Euskara', codes: 'eu eus baq', names: 'basque euskara euskera' },
  { code: 'nl', label: 'Nederlands', codes: 'nl nld dut', names: 'dutch nederlands' },
  { code: 'sv', label: 'Svenska', codes: 'sv swe', names: 'swedish svenska' },
  { code: 'no', label: 'Norsk', codes: 'no nor', names: 'norwegian norsk' },
  { code: 'da', label: 'Dansk', codes: 'da dan', names: 'danish dansk' },
  { code: 'fi', label: 'Suomi', codes: 'fi fin', names: 'finnish suomi' },
  { code: 'pl', label: 'Polski', codes: 'pl pol', names: 'polish polski' },
  { code: 'ru', label: 'Русский', codes: 'ru rus', names: 'russian' },
  { code: 'uk', label: 'Українська', codes: 'uk ukr', names: 'ukrainian' },
  { code: 'cs', label: 'Čeština', codes: 'cs cze ces', names: 'czech' },
  { code: 'hu', label: 'Magyar', codes: 'hu hun', names: 'hungarian magyar' },
  { code: 'ro', label: 'Română', codes: 'ro ron rum', names: 'romanian' },
  { code: 'el', label: 'Ελληνικά', codes: 'el ell gre', names: 'greek' },
  { code: 'tr', label: 'Türkçe', codes: 'tr tur', names: 'turkish' },
  { code: 'ar', label: 'العربية', codes: 'ar ara', names: 'arabic' },
  { code: 'he', label: 'עברית', codes: 'he heb', names: 'hebrew' },
  { code: 'hi', label: 'हिन्दी', codes: 'hi hin', names: 'hindi' },
  { code: 'ja', label: '日本語', codes: 'ja jpn', names: 'japanese japonés japones' },
  { code: 'ko', label: '한국어', codes: 'ko kor', names: 'korean' },
  { code: 'zh', label: '中文', codes: 'zh chi zho', names: 'chinese chino' },
];

const byCode = new Map(LANGUAGES.flatMap((l) => l.codes.split(' ').map((c) => [c, l] as const)));
const byName = new Map(LANGUAGES.flatMap((l) => l.names.split(' ').map((n) => [n, l] as const)));

/** Marcas que pueden seguir al idioma: `peli.en.forced.srt`. */
const QUALIFIERS = /(?:[._ -](?:forced|sdh|cc)|(?<=[._][a-z]{2,3})[._]hi)$/i;

export function describeSubtitleFile(fileName: string): TrackName {
  const base = fileName.replace(/\.(?:srt|vtt|sub|ass|ssa|txt)$/i, '');
  const stem = base.replace(QUALIFIERS, '').replace(/[\])]$/, '');

  // Un código corto solo cuenta tras `.`, `_` o paréntesis: en «Ven a mí.srt» no hay idioma.
  const code = /(?:^|[._[(])([a-z]{2,3})(?:-[a-z]{2})?$/i.exec(stem)?.[1];
  const name = /(?:^|[._ \-[(])(\p{L}+)$/u.exec(stem)?.[1];
  const found =
    (code ? byCode.get(code.toLowerCase()) : undefined) ??
    (name ? byName.get(name.toLowerCase()) : undefined);

  return found ? { language: found.code, label: found.label } : { language: null, label: base };
}
