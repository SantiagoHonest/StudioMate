import es from './locales/es.json';

type Messages = Record<string, Record<string, string>>;
const messages: Messages = es;

/**
 * `t('studio.tempo')` or `t('plan.steps', { count: 3 })`. A missing key shows itself, so it
 * is noticed instead of hidden.
 */
export function t(key: string, values: Record<string, string | number> = {}): string {
  const [section = '', name = ''] = key.split('.');
  const text = messages[section]?.[name] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, field: string) =>
    field in values ? String(values[field]) : match,
  );
}

/** Whether a key exists, for optional labels (operation names, preview fields). */
export function has(key: string): boolean {
  const [section = '', name = ''] = key.split('.');
  return messages[section]?.[name] !== undefined;
}
