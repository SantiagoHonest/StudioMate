import { has, t } from './i18n';
import type { ChangePreview } from './types';

/** Plain names for operations; the technical name is only a fallback. */
export const operationLabel = (operation: string): string =>
  has(`operations.${operation}`) ? t(`operations.${operation}`) : operation;

export const fieldLabel = (field: string): string =>
  has(`fields.${field}`) ? t(`fields.${field}`) : field;

/** Values as a musician reads them: "Escena 2", "4 compases", "vacía". */
export function valueLabel(field: string, value: ChangePreview['before']): string {
  if (value === null || value === '') return '—';
  if (value === 'empty') return t('fields.emptyValue');
  if (typeof value === 'boolean') return value ? t('fields.on') : t('fields.off');
  if (field === 'scene' && typeof value === 'number') return t('fields.sceneN', { n: value });
  if (field === 'lengthBars') return t('fields.bars', { n: value });
  if (field === 'tempo') return t('fields.bpm', { n: value });
  return String(value);
}

export interface ChangeRow {
  field: string;
  label: string;
  /** Shown struck through when the value really changes; null otherwise. */
  before: string | null;
  after: string;
}

/**
 * One preview row as a musician reads it. An "empty" before is a free place, not a value
 * being replaced: "Escena 2 · hueco libre" instead of "vacía → Escena 2".
 */
export function changeRow(row: ChangePreview): ChangeRow {
  const after = valueLabel(row.field, row.after);
  if (row.before === 'empty') {
    return {
      field: row.field,
      label: fieldLabel(row.field),
      before: null,
      after: t('fields.freeSlot', { value: after }),
    };
  }
  const changes = row.before !== null && row.before !== row.after;
  return {
    field: row.field,
    label: fieldLabel(row.field),
    before: changes ? valueLabel(row.field, row.before) : null,
    after,
  };
}

/** Fields that are internal detail, shown only in "Ver detalles". */
const SECONDARY = new Set(['lengthBeats', 'trackCount', 'sceneCount', 'requestId']);
export const isPrimaryField = (field: string): boolean => !SECONDARY.has(field);

/** What a tool call did, in words. */
export const activityLabel = (name: string): string =>
  has(`activity.${name}`) ? t(`activity.${name}`) : operationLabel(name);

export interface Guidance {
  text: string;
  actions: { label: string; action: string }[];
}

/** Turns an error into its cause and how to continue: by its code, never by guessing. */
export function guidanceFor(code: string, message: string): Guidance {
  const lower = message.toLowerCase();
  if (code === 'NO_HOST') return { text: t('errors.noHost'), actions: [] };
  if (lower.includes('protected')) {
    return {
      text: t('errors.protected'),
      actions: [{ label: t('errors.seeProtection'), action: 'inspector' }],
    };
  }
  if (code === 'LIMIT_EXCEEDED' || lower.includes('allows 8 tracks')) {
    return {
      text: t('errors.trackLimit'),
      actions: [{ label: t('errors.seeTracks'), action: 'inspector' }],
    };
  }
  if (lower.includes('ollama')) {
    return {
      text: t('errors.ollama'),
      actions: [
        { label: t('errors.checkConnection'), action: 'checkProvider' },
        { label: t('errors.otherProvider'), action: 'settings:ai' },
      ],
    };
  }
  if (code === 'WRITES_LOCKED' || lower.includes('writing is locked')) {
    return { text: t('errors.locked'), actions: [{ label: t('header.unlock'), action: 'unlock' }] };
  }
  if (code === 'NOT_PAIRED') {
    return { text: t('errors.pairing'), actions: [{ label: t('link.pairNow'), action: 'pair' }] };
  }
  if (code === 'SESSION_CHANGED') return { text: t('errors.sessionChanged'), actions: [] };
  if (code === 'PERMISSION_DENIED') {
    return {
      text: t('errors.blocked'),
      actions: [{ label: t('errors.seePermissions'), action: 'settings:permissions' }],
    };
  }
  if (code === 'LIVE_BUSY') {
    return { text: t('errors.liveBusy'), actions: [{ label: t('errors.retry'), action: 'retry' }] };
  }
  if (code === 'TIMEOUT') {
    return { text: t('errors.timeout'), actions: [{ label: t('errors.retry'), action: 'retry' }] };
  }
  if (code === 'DISCONNECTED') {
    return {
      text: t('errors.disconnected'),
      actions: [{ label: t('errors.retry'), action: 'retry' }],
    };
  }
  if (code === 'CONFLICT' && (lower.includes('stop the transport') || lower.includes('stopped'))) {
    return { text: t('errors.stopFirst'), actions: [] };
  }
  if (code === 'CONFLICT') return { text: t('errors.conflict'), actions: [] };
  if (code === 'BUSY') return { text: t('errors.busy'), actions: [] };
  if (code === 'RATE_LIMITED') return { text: t('errors.rateLimited'), actions: [] };
  return { text: t('errors.generic'), actions: [] };
}

export const minutesLabel = (minutes: number | null | undefined): string =>
  minutes === null ? t('autonomy.thisSession') : t('autonomy.minutesLeft', { n: minutes ?? 0 });

/** Known reasons from the core, in the person's language; anything else stays as written. */
const ISSUES: [RegExp, string][] = [
  [/allows (\d+)/i, 'issues.trackLimit'],
  [/not empty|already used by this plan/i, 'issues.slotUsed'],
  [/out of range|The set has \d+ scenes/i, 'issues.noScene'],
  [/needs a MIDI track|need a MIDI track|go on MIDI tracks/i, 'issues.needsMidi'],
  [/Blocked by your permissions|protected/i, 'issues.blocked'],
  [/is playing|stop the transport/i, 'issues.stopFirst'],
  [/is recording/i, 'issues.recording'],
  [/already has an instrument|gets an instrument earlier/i, 'issues.hasInstrument'],
  [/Depends on|not something an earlier step/i, 'issues.order'],
  [/library item|cannot be loaded/i, 'issues.library'],
];

export function issueLabel(text: string): string {
  for (const [pattern, key] of ISSUES) {
    const match = pattern.exec(text);
    if (match) return t(key, { n: match[1] ?? '' });
  }
  return text;
}

export interface LinkNotice {
  text: string;
  action: { label: string; action: string } | null;
}

/**
 * The words and the one action for something that stops writing, from the structured state
 * the trusted process reports (a plan's blocker or the connection). Never from free text.
 */
export function blockerNotice(code: string, reason: string | null): LinkNotice {
  switch (code) {
    case 'NOT_PAIRED': {
      const key = reason && has(`link.${reason}`) ? `link.${reason}` : 'link.never';
      return { text: t(key), action: { label: t('link.pairNow'), action: 'pair' } };
    }
    case 'WRITES_LOCKED':
      return {
        text: t('link.writesLocked'),
        action: { label: t('link.unlock'), action: 'unlock' },
      };
    case 'READ_ONLY':
      return {
        text: t(reason === 'script-outdated' ? 'link.scriptOutdated' : 'link.scriptReadOnly'),
        action: { label: t('link.openAbleton'), action: 'settings:ableton' },
      };
    default:
      return {
        text: t('link.disconnected'),
        action: { label: t('link.checkAgain'), action: 'retry' },
      };
  }
}
