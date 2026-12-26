import { describe, expect, it } from 'vitest';
import { parseTrackList, subtitleFormat, trackLabel, trackLabels } from '../../core/tracks';
import type { AudioTrack } from '../../shared/player';

const track = (changes: Partial<AudioTrack> = {}): AudioTrack => ({
  id: 1,
  language: null,
  title: null,
  codec: null,
  ...changes,
});

describe('formato de subtítulos', () => {
  it.each(['subrip', 'ass', 'mov_text', 'webvtt'])('reconoce %s como texto', (codec) => {
    expect(subtitleFormat(codec)).toBe('text');
  });

  it.each(['hdmv_pgs_subtitle', 'dvd_subtitle', 'dvb_subtitle', 'codec_nuevo', '', null])(
    'trata %s como imagen',
    (codec) => {
      expect(subtitleFormat(codec)).toBe('image');
    },
  );
});

describe('lista de pistas de mpv', () => {
  it('RF-06: separa audio y subtítulos y recuerda el audio elegido', () => {
    const list = parseTrackList([
      { id: 1, type: 'video' },
      { id: 1, type: 'audio', lang: 'eng', codec: 'aac' },
      { id: 2, type: 'audio', lang: 'spa', title: 'Doblaje', selected: true },
      { id: 1, type: 'sub', codec: 'subrip' },
      { id: 2, type: 'sub', codec: 'hdmv_pgs_subtitle' },
    ]);

    expect(list.hasVideo).toBe(true);
    expect(list.selectedAudioId).toBe(2);
    expect(list.audio).toEqual([
      { id: 1, language: 'eng', title: null, codec: 'aac' },
      { id: 2, language: 'spa', title: 'Doblaje', codec: null },
    ]);
    expect(list.subtitles.map((s) => s.format)).toEqual(['text', 'image']);
  });

  it('RF-01: la carátula de un audio no cuenta como vídeo', () => {
    const list = parseTrackList([
      { id: 1, type: 'audio' },
      { id: 1, type: 'video', albumart: true },
    ]);
    expect(list.hasVideo).toBe(false);
  });

  it.each([undefined, null, 'texto', 7, {}])('devuelve una lista vacía con %s', (input) => {
    expect(parseTrackList(input)).toEqual({
      audio: [],
      subtitles: [],
      selectedAudioId: null,
      hasVideo: false,
    });
  });

  it('descarta las entradas basura y conserva las válidas', () => {
    const list = parseTrackList([
      null,
      'audio',
      42,
      {},
      { type: 'audio' },
      { id: '3', type: 'audio' },
      { id: 4, type: 'otra' },
      { id: 5, type: 'audio', lang: 3, title: '', codec: {} },
    ]);
    expect(list.audio).toEqual([{ id: 5, language: null, title: null, codec: null }]);
    expect(list.subtitles).toEqual([]);
    expect(list.hasVideo).toBe(false);
  });
});

describe('etiquetas de pista', () => {
  it('RF-06: nombra el idioma en ese mismo idioma', () => {
    expect(trackLabel(track({ language: 'eng' }), 0)).toBe('English');
    expect(trackLabel(track({ language: 'spa' }), 0)).toBe('Español');
  });

  it('RF-06: añade el título si aporta algo', () => {
    expect(trackLabel(track({ language: 'es', title: 'Comentarios' }), 0)).toBe(
      'Español (Comentarios)',
    );
    expect(trackLabel(track({ language: 'es', title: 'Español' }), 0)).toBe('Español');
  });

  it('RF-06: sin idioma usa el título o el número de pista', () => {
    expect(trackLabel(track({ title: 'Director' }), 0)).toBe('Director');
    expect(trackLabel(track(), 2)).toBe('Pista 3');
  });

  it('RF-06: un código de idioma que no es válido se muestra tal cual', () => {
    expect(trackLabel(track({ language: 'no válido' }), 0)).toBe('no válido');
  });

  it('RF-06: «und» (idioma sin determinar) no se muestra como idioma', () => {
    expect(trackLabel(track({ language: 'und' }), 0)).toBe('Pista 1');
    expect(trackLabel(track({ language: 'und', title: 'Director' }), 0)).toBe('Director');
  });

  it('RF-06: numera las etiquetas repetidas y deja las únicas', () => {
    const labels = trackLabels([
      track({ language: 'eng' }),
      track({ language: 'spa' }),
      track({ language: 'eng' }),
    ]);
    expect(labels).toEqual(['English 1', 'Español', 'English 2']);
  });

  it('RF-06: las etiquetas son únicas aunque un título coincida con una numerada', () => {
    const labels = trackLabels([
      track({ language: 'eng' }),
      track({ language: 'eng' }),
      track({ title: 'English 1' }),
    ]);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
