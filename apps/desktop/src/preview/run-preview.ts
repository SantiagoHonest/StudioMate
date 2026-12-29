import { useActivityStore } from '../stores/activity';
import { useChatStore } from '../stores/chat';
import { useSynthmateStore } from '../stores/synthmate';
import { useUiStore } from '../stores/ui';
import { PREVIEW_SCRIPTS, type PreviewState } from './preview-host';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Drives the interface to a state through the same actions a person would take. */
export async function runPreview(state: PreviewState): Promise<void> {
  const chat = useChatStore();
  // Wait until the interface has loaded the model and the set, as a person would.
  for (let tries = 0; tries < 40 && !chat.model; tries++) await pause(100);
  const activity = useActivityStore();
  const ui = useUiStore();
  for (const text of PREVIEW_SCRIPTS[state] ?? []) await chat.send(text, null);
  if (state === 'approved' || state === 'conflict') {
    const card = activity.proposals[0];
    if (card) await activity.approve(card.requestId);
  }
  if (state === 'settings') ui.openSettings('ableton');
  if (state === 'permissions') ui.openSettings('permissions');
  if (state === 'integrations') ui.openSettings('integrations');
  if (state === 'import') {
    const importer = useSynthmateStore();
    await importer.openDialog();
    await importer.choose('/preview/Downloads/ejemplo.smx');
  }
}
