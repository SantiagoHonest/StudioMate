import es from './locales/es.json';

type Messages = Record<string, Record<string, string>>;
const messages: Messages = es;

/** `t('studio.tempo')`. A missing key shows itself, so it is noticed instead of hidden. */
export function t(key: string): string {
  const [section = '', name = ''] = key.split('.');
  return messages[section]?.[name] ?? key;
}
