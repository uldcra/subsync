import type { AudioTrack, SubtitleTrack } from '../shared/player';

// Solo estos códecs contienen texto. Lo desconocido se trata como imagen para no prometer edición.
const TEXT_CODECS = new Set([
  'subrip',
  'srt',
  'ass',
  'ssa',
  'mov_text',
  'webvtt',
  'text',
  'microdvd',
  'subviewer',
  'subviewer1',
  'sami',
  'realtext',
  'stl',
  'jacosub',
  'mpl2',
  'pjs',
  'vplayer',
]);

export const subtitleFormat = (codec: string | null): SubtitleTrack['format'] =>
  codec !== null && TEXT_CODECS.has(codec) ? 'text' : 'image';

export interface TrackList {
  readonly audio: AudioTrack[];
  readonly subtitles: SubtitleTrack[];
  readonly selectedAudioId: number | null;
  readonly hasVideo: boolean;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

/** Interpreta la propiedad `track-list` de mpv. */
export function parseTrackList(input: unknown): TrackList {
  const audio: AudioTrack[] = [];
  const subtitles: SubtitleTrack[] = [];
  let selectedAudioId: number | null = null;
  let hasVideo = false;

  for (const item of Array.isArray(input) ? input : []) {
    if (typeof item !== 'object' || item === null) continue;
    const entry = item as Record<string, unknown>;
    const id = entry['id'];
    if (typeof id !== 'number') continue;
    const track: AudioTrack = {
      id,
      language: text(entry['lang']),
      title: text(entry['title']),
      codec: text(entry['codec']),
    };
    if (entry['type'] === 'audio') {
      audio.push(track);
      if (entry['selected'] === true) selectedAudioId = id;
    } else if (entry['type'] === 'sub') {
      subtitles.push({ ...track, format: subtitleFormat(track.codec) });
    } else if (entry['type'] === 'video' && entry['albumart'] !== true) {
      // La carátula de un archivo de audio no cuenta como vídeo.
      hasVideo = true;
    }
  }

  return { audio, subtitles, selectedAudioId, hasVideo };
}

/** Nombre del idioma escrito en ese mismo idioma: «English», «Español». */
function languageName(code: string): string | null {
  try {
    const [canonical] = Intl.getCanonicalLocales(code);
    if (!canonical || canonical === 'und') return null;
    const name = new Intl.DisplayNames([canonical], { type: 'language', fallback: 'none' }).of(
      canonical,
    );
    return name ? name.charAt(0).toLocaleUpperCase(canonical) + name.slice(1) : null;
  } catch {
    return null;
  }
}

export function trackLabel(track: AudioTrack, index: number): string {
  // «und» significa idioma sin determinar: no aporta nada a quien lo lee.
  const code = track.language === 'und' ? null : track.language;
  const language = code ? (languageName(code) ?? code) : null;
  if (language && track.title && track.title !== language) return `${language} (${track.title})`;
  return language ?? track.title ?? `Pista ${index + 1}`;
}

/** Etiquetas únicas: si dos pistas se llaman igual, se numeran. */
export function trackLabels(tracks: readonly AudioTrack[]): string[] {
  const labels = tracks.map(trackLabel);
  const used = new Set(labels);
  return labels.map((label) => {
    if (labels.indexOf(label) === labels.lastIndexOf(label)) return label;
    let number = 1;
    // Otra pista puede llamarse ya «English 1».
    while (used.has(`${label} ${number}`)) number++;
    used.add(`${label} ${number}`);
    return `${label} ${number}`;
  });
}
