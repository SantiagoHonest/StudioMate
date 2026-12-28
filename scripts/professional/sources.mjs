// Sources cited by the professional capability matrix (research date: 2026-12-28).
// kind: official | unofficial | experimental | repo

export const RESEARCH_DATE = '2026-12-28';

export const SOURCES = {
  'lom-track': {
    kind: 'official',
    title: 'Live Object Model: Track (Cycling ’74)',
    url: 'https://docs.cycling74.com/apiref/lom/track/',
  },
  'lom-song': {
    kind: 'official',
    title: 'Live Object Model: Song y Song.View (Cycling ’74)',
    url: 'https://docs.cycling74.com/apiref/lom/song/',
  },
  'lom-clip': {
    kind: 'official',
    title: 'Live Object Model: Clip (Cycling ’74)',
    url: 'https://docs.cycling74.com/apiref/lom/clip/',
  },
  'lom-index': {
    kind: 'official',
    title: 'Live Object Model: índice (Cycling ’74)',
    url: 'https://docs.cycling74.com/apiref/lom/',
  },
  'rn-live12': {
    kind: 'official',
    title: 'Live 12 Release Notes (12.0–12.4.17)',
    url: 'https://www.ableton.com/en/release-notes/live-12/',
  },
  editions: {
    kind: 'official',
    title: 'Ableton: comparar ediciones (tabla de Live 13)',
    url: 'https://www.ableton.com/en/live/compare-editions/',
  },
  lite: {
    kind: 'official',
    title: 'Ableton Live Lite: características',
    url: 'https://www.ableton.com/en/products/live-lite/features/',
  },
  'ext-sdk': {
    kind: 'official',
    title: 'Ableton Extensions SDK (Live 12 Suite, beta 12.4.5)',
    url: 'https://www.ableton.com/en/live/extensions',
  },
  live13: {
    kind: 'unofficial',
    title: 'Synthtopia: Ableton anuncia Live 13 (2026-11-11)',
    url: 'https://www.synthtopia.com/content/2026/11/11/ableton-announces-live-13-adding-step-sequencing-ara-2-support-new-sound-design-tools/',
  },
  'live13-fader': {
    kind: 'unofficial',
    title: 'The Fader: Live 13 con ARA 2 y Step Sequencer (2026-11-10)',
    url: 'https://www.thefader.com/2026/11/10/ableton-announces-live-13-with-ara-2-support-and-a-new-step-sequencer',
  },
  'apple-tap': {
    kind: 'official',
    title: 'Apple Core Audio: AudioHardwareTap (macOS 14.2+)',
    url: 'https://developer.apple.com/documentation/coreaudio/audiohardwaretap',
  },
  audiocap: {
    kind: 'unofficial',
    title: 'AudioCap: ejemplo abierto de process taps',
    url: 'https://github.com/insidegui/AudioCap',
  },
  'vst3-mit': {
    kind: 'official',
    title: 'Steinberg: licencia MIT del VST 3 SDK (3.8, 2025)',
    url: 'https://steinbergmedia.github.io/vst3_dev_portal/pages/VST+3+Licensing/VST3+License',
  },
  libebur128: {
    kind: 'unofficial',
    title: 'libebur128 (MIT): EBU R128 y true peak',
    url: 'https://github.com/jiixyj/libebur128',
  },
  blackhole: {
    kind: 'unofficial',
    title: 'BlackHole: driver de loopback (GPL-3.0)',
    url: 'https://github.com/ExistentialAudio/BlackHole',
  },
  'surge-changelog': {
    kind: 'official',
    title: 'Surge XT: changelog (OSC desde 1.3)',
    url: 'https://surge-synthesizer.github.io/changelog',
  },
  link: {
    kind: 'official',
    title: 'Ableton Link (repositorio oficial)',
    url: 'https://github.com/Ableton/link',
  },
  'ableton-mcp': {
    kind: 'unofficial',
    title: 'ahujasid/ableton-mcp',
    url: 'https://github.com/ahujasid/ableton-mcp',
  },
  'ableton-mcp-extended': {
    kind: 'unofficial',
    title: 'uisato/ableton-mcp-extended',
    url: 'https://github.com/uisato/ableton-mcp-extended',
  },
  gopher: {
    kind: 'official',
    title: 'Image-Line: Gopher control (manual de FL Studio)',
    url: 'https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/gopher/gopher_control.htm',
  },
  logic13: {
    kind: 'official',
    title: 'Apple: notas de versión de Logic Pro para Mac',
    url: 'https://support.apple.com/en-gb/109503',
  },
  'splice-create': {
    kind: 'unofficial',
    title: 'MusicTech: Splice Create (2026-11)',
    url: 'https://musictech.com/news/music/splice-create-daw-announced/',
  },
  ozone12: {
    kind: 'unofficial',
    title: 'MusicRadar: iZotope Ozone 12',
    url: 'https://www.musicradar.com/music-tech/unlocking-the-impossible-without-compromising-on-creative-control-izotope-ozone-12-adds-new-machine-learning-modules-and-a-more-musician-friendly-ai-assistant',
  },
  'exp-live': {
    kind: 'experimental',
    title:
      'Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados',
    url: null,
  },
  'exp-fake': {
    kind: 'experimental',
    title: 'Script real contra Live falso (tests/live-bridge)',
    url: null,
  },
  'exp-sim': {
    kind: 'experimental',
    title: 'Simulador y tests unitarios (tests/unit)',
    url: null,
  },
  'exp-local': {
    kind: 'experimental',
    title: 'Inspección local de solo lectura (2026-12-28): macOS 27.2, M5, 16 GB, Surge XT',
    url: null,
  },
  'repo-ops': {
    kind: 'repo',
    title: 'packages/contracts/src/operations.ts',
    url: null,
  },
  'repo-script': {
    kind: 'repo',
    title: 'packages/ableton/remote-script/StudioMateProbe/changes.py',
    url: null,
  },
  'repo-session': {
    kind: 'repo',
    title: 'packages/desktop-host/src/session.ts',
    url: null,
  },
  'repo-workflows': {
    kind: 'repo',
    title: 'packages/core/src/workflows.ts y music.ts',
    url: null,
  },
};
