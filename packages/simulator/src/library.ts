import type { BrowserCategory, DeviceSummary } from '@studiomate/contracts';

/** A device parameter as the simulator keeps it. */
export interface SimParameter {
  name: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  /** Step names: value is an index into them. */
  items?: string[];
}

export interface SimDevice extends DeviceSummary {
  parameters: SimParameter[];
}

interface LibraryNode {
  name: string;
  /** Present on loadable items: the device it creates. */
  device?: () => SimDevice;
  children?: LibraryNode[];
}

const parameter = (
  name: string,
  value: number,
  min: number,
  max: number,
  unit = '',
): SimParameter => ({ name, value, min, max, unit });

const instrument =
  (name: string, className: string): (() => SimDevice) =>
  () => ({
    index: 0,
    name,
    className,
    type: 'instrument',
    chains: [],
    parameters: [
      parameter('Device On', 1, 0, 1),
      parameter('Filter Freq', 0.7, 0, 1),
      parameter('Attack', 0.01, 0, 1, 's'),
      { ...parameter('Voices', 2, 0, 3), items: ['1', '2', '4', '8'] },
    ],
  });

const effect =
  (name: string, className: string): (() => SimDevice) =>
  () => ({
    index: 0,
    name,
    className,
    type: 'audio_effect',
    chains: [],
    parameters: [parameter('Device On', 1, 0, 1), parameter('Dry/Wet', 0.5, 0, 1, '%')],
  });

const midiEffect =
  (name: string, className: string): (() => SimDevice) =>
  () => ({
    ...effect(name, className)(),
    type: 'midi_effect',
  });

/** A small, fixed library: enough to exercise search and loading, nothing more. */
export const LIBRARY: Partial<Record<BrowserCategory, LibraryNode[]>> = {
  instruments: [
    { name: 'Drift', device: instrument('Drift', 'Drift') },
    { name: 'Simpler', device: instrument('Simpler', 'OriginalSimpler') },
    { name: 'Drum Rack', device: instrument('Drum Rack', 'DrumGroupDevice') },
  ],
  sounds: [
    {
      name: 'Piano & Keys',
      children: [
        { name: 'Grand Piano', device: instrument('Grand Piano', 'InstrumentGroupDevice') },
        { name: 'Electric Keys', device: instrument('Electric Keys', 'InstrumentGroupDevice') },
      ],
    },
    {
      name: 'Pad',
      children: [{ name: 'Warm Pad', device: instrument('Warm Pad', 'InstrumentGroupDevice') }],
    },
    {
      name: 'Bass',
      children: [{ name: 'Sub Bass', device: instrument('Sub Bass', 'InstrumentGroupDevice') }],
    },
  ],
  drums: [{ name: '808 Core Kit', device: instrument('808 Core Kit', 'DrumGroupDevice') }],
  audio_effects: [
    { name: 'Reverb', device: effect('Reverb', 'Reverb') },
    { name: 'Delay', device: effect('Delay', 'Delay') },
    { name: 'EQ Eight', device: effect('EQ Eight', 'Eq8') },
    { name: 'Auto Filter', device: effect('Auto Filter', 'AutoFilter') },
    { name: 'Compressor', device: effect('Compressor', 'Compressor2') },
  ],
  midi_effects: [
    { name: 'Arpeggiator', device: midiEffect('Arpeggiator', 'MidiArpeggiator') },
    { name: 'Chord', device: midiEffect('Chord', 'MidiChord') },
  ],
};

export function libraryChildren(category: BrowserCategory, path: number[]): LibraryNode[] | null {
  let nodes = LIBRARY[category] ?? [];
  for (const index of path) {
    const node = nodes[index];
    if (!node?.children) return null;
    nodes = node.children;
  }
  return nodes;
}

export function libraryItem(category: BrowserCategory, path: number[]): LibraryNode | null {
  const parent = libraryChildren(category, path.slice(0, -1));
  return parent?.[path.at(-1) ?? -1] ?? null;
}

/** Depth-first search by name, as the Remote Script does. */
export function searchLibrary(category: BrowserCategory, query: string, limit: number) {
  const wanted = query.toLowerCase();
  const matches: { path: number[]; node: LibraryNode }[] = [];
  const visit = (nodes: LibraryNode[], path: number[]) => {
    nodes.forEach((node, index) => {
      if (matches.length >= limit) return;
      if (node.name.toLowerCase().includes(wanted)) matches.push({ path: [...path, index], node });
      if (node.children) visit(node.children, [...path, index]);
    });
  };
  visit(LIBRARY[category] ?? [], []);
  return matches;
}

/** Live shows volumes like this; the simulator uses dB directly. */
export const formatDb = (db: number): string => (db <= -70 ? '-inf dB' : `${db.toFixed(1)} dB`);

export const formatPan = (pan: number): string => {
  const amount = Math.round(Math.abs(pan) * 50);
  return amount === 0 ? 'C' : `${amount}${pan < 0 ? 'L' : 'R'}`;
};

export function formatParameter({ value, unit, items }: SimParameter): string {
  if (items) return items[value] ?? String(value);
  if (unit === '%') return `${Math.round(value * 100)} %`;
  return unit ? `${value.toFixed(2)} ${unit}` : value.toFixed(2);
}
