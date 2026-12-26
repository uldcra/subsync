// Banco de pruebas del motor. Se abre con `npm run motor`.
const bridge = window.subsync;
const byId = (id) => document.getElementById(id);
const info = byId('info');
let state;
let clicks = 0;

for (const speed of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) {
  byId('speed').add(new Option(`${speed}×`, String(speed), speed === 1, speed === 1));
}

byId('overlay-button').addEventListener('click', (event) => {
  event.target.textContent = `Botón sobre el vídeo: ${++clicks}`;
});
byId('open').addEventListener('click', () => bridge.openVideoDialog());
byId('toggle').addEventListener('click', () =>
  bridge.send({ type: state.paused ? 'play' : 'pause' }),
);
byId('seek').addEventListener('click', () => bridge.send({ type: 'seek', positionMs: 30000 }));
byId('speed').addEventListener('change', (event) =>
  bridge.send({ type: 'setSpeed', speed: Number(event.target.value) }),
);

function render(next) {
  const audiosChanged =
    JSON.stringify(state?.audioTracks) !== JSON.stringify(next.audioTracks);
  state = next;
  if (audiosChanged) {
    byId('audios').replaceChildren(
      ...next.audioTracks.map((track) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `Audio ${track.id} (${track.language ?? '?'})`;
        button.addEventListener('click', () =>
          bridge.send({ type: 'selectAudio', trackId: track.id }),
        );
        return button;
      }),
    );
  }
}

bridge.onPlayerState(render);
bridge.getPlayerState().then(render);
new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  bridge.setVideoSize(width * devicePixelRatio, height * devicePixelRatio);
}).observe(byId('video-surface'));

setInterval(async () => {
  const stats = await bridge.getVideoStats();
  info.textContent = [
    `Motor: ${stats.backend}`,
    `Fotogramas pintados: ${stats.presented}; descartados: ${stats.dropped}`,
    `Posición: ${(state.positionMs / 1000).toFixed(1)} s de ${(state.durationMs / 1000).toFixed(1)} s`,
    `Audio elegido: ${state.audioTrackId ?? '-'}; velocidad: ${state.speed}×; pausa: ${state.paused}`,
    ...state.subtitleTracks.map(
      (t) => `Subtítulo ${t.id}: ${t.language ?? '?'} ${t.codec} (${t.format === 'text' ? 'texto' : 'imagen'})`,
    ),
    state.error ? `Error: ${state.error.code}` : '',
  ].join('\n');
}, 500);
