import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App as VueApp } from 'vue';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App.vue';
import { useTransport, type HostTransport } from '../src/host';
import { createPreviewHost, type PreviewState } from '../src/preview/preview-host';

let app: VueApp | null = null;
let root: HTMLElement;

/** The preview host stands for the trusted process; overrides change single answers. */
async function mount(
  state: PreviewState,
  overrides: Record<string, (params: Record<string, unknown>) => unknown> = {},
) {
  const base = createPreviewHost(state);
  const calls: { method: string; params: Record<string, unknown> | undefined }[] = [];
  const transport: HostTransport = {
    ...base,
    call<T>(method: string, params?: Record<string, unknown>) {
      calls.push({ method, params });
      const override = overrides[method];
      return override ? Promise.resolve(override(params ?? {}) as T) : base.call<T>(method, params);
    },
  };
  useTransport(transport);
  const pinia = createPinia();
  setActivePinia(pinia);
  root = document.createElement('div');
  document.body.append(root);
  app = createApp(App).use(pinia);
  app.mount(root);
  await flush();
  return { calls };
}

async function flush() {
  for (let i = 0; i < 12; i++) {
    await Promise.resolve();
    await nextTick();
  }
}

const buttons = (label: string) =>
  [...root.querySelectorAll('button')].filter((element) => element.textContent.trim() === label);
const button = (label: string) => {
  const found = buttons(label)[0];
  if (!found) throw new Error(`No button "${label}"`);
  return found;
};
const text = () => root.textContent;

async function say(message: string) {
  const field = root.querySelector('textarea');
  if (!field) throw new Error('No composer');
  field.value = message;
  field.dispatchEvent(new Event('input'));
  await flush();
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await flush();
}

afterEach(() => {
  app?.unmount();
  root.remove();
  app = null;
});

describe('StudioMate Desktop interface', () => {
  it('welcomes a new person and guides the first steps', async () => {
    await mount('first-open');
    expect(text()).toContain('Hola, soy StudioMate');
    button('Empezar').click();
    await flush();
    expect(text()).toContain('Conecta Ableton Live');
    expect(text()).toContain('Control Surface');
  });

  it('opens on the conversation, with Ableton at a glance', async () => {
    await mount('connected');
    expect(root.querySelector('textarea')).not.toBeNull();
    expect(text()).toContain('Ableton · emparejado');
    expect(text()).toContain('97 BPM');
    expect(text()).toContain('4/4');
    expect(text()).toContain('Cambios con aprobación');
    // Suggestions only for what exists.
    expect(text()).toContain('Muéstrame las pistas que tengo abiertas.');
  });

  it('requests, reviews and approves in the chat; the same card shows the result', async () => {
    const { calls } = await mount('connected');
    await say('Crea un clip de 4 compases en la escena 2 de Keys.');
    expect(text()).toContain('Crear clip MIDI');
    expect(text()).toContain('Escena 2');
    expect(text()).toContain('4 compases');
    expect(text()).toContain('Pendiente');
    expect(text()).not.toContain('slotIndex');
    expect(buttons('Continuar')).toHaveLength(0); // nothing decided yet

    const approve = button('Aprobar');
    approve.click();
    approve.click(); // a double click
    await flush();
    expect(calls.filter((call) => call.method === 'approve')).toHaveLength(1);
    expect(text()).toContain('Aplicada y verificada');
    expect(buttons('Aprobar')).toHaveLength(0);
    expect(root.querySelectorAll('article')).toHaveLength(1); // updated, not duplicated
  });

  it('never approves with Enter', async () => {
    const { calls } = await mount('connected');
    await say('Crea un clip de 4 compases en la escena 2 de Keys.');
    const approve = button('Aprobar');
    approve.focus();
    approve.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await say('otra cosa');
    expect(calls.filter((call) => call.method === 'approve')).toHaveLength(0);
  });

  it('shows a plan with one approval for the success criterion', async () => {
    const { calls } = await mount('connected');
    await say('Prepara una sesión de composición a 85 BPM con cuatro pistas MIDI');
    expect(text()).toContain('Sesión de composición a 85 BPM');
    expect(text()).toContain('10 pasos');
    expect(text()).toContain('4 pistas nuevas');
    button('Aprobar plan (10)').click();
    await flush();
    expect(calls.filter((call) => call.method === 'planApprove')).toHaveLength(1);
    expect(calls.filter((call) => call.method === 'approve')).toHaveLength(0);
    expect(text()).toContain('Aplicado y leído en Live');

    // The model never goes on by itself; the person chooses to continue.
    const sends = () => calls.filter((call) => call.method === 'assistantSend').length;
    const before = sends();
    button('Continuar').click();
    await flush();
    expect(sends()).toBe(before + 1);
    expect(buttons('Continuar')).toHaveLength(0);
  });

  it('shows what a musical plan will write: chords, rhythm and a piano roll', async () => {
    await mount('connected');
    await say('Crea una progresión en Re menor con séptimas');
    expect(text()).toContain('Re menor · 4 compases');
    const chords = [...root.querySelectorAll('.chords .chip')].map((chip) => chip.textContent);
    expect(chords).toEqual(['Dm7', 'Gm7', 'C7', 'Fmaj7']);
    expect(root.querySelectorAll('.rhythm .rhythm-row')).toHaveLength(3);
    expect(text()).toContain('Charles cerrado');
    expect(text()).toContain('Variación en los compases 8');
    const roll = root.querySelector('svg.roll');
    expect(roll?.getAttribute('aria-label')).toBe('Piano roll: 16 notas en 4 compases');
    expect(roll?.querySelectorAll('rect.note')).toHaveLength(16);
  });

  it('recovers a lost pairing from the plan card, keeping the request and the conversation', async () => {
    const { calls } = await mount('set-changed');
    await say('Prepara una sesión de composición a 85 BPM con cuatro pistas MIDI');
    expect(text()).toContain(
      'Has cambiado de proyecto en Ableton. Necesitamos volver a conectar la escritura.',
    );
    expect(text()).toContain('Tempo: antes 120 BPM, ahora 97 BPM');
    expect(text()).toContain('Ableton · sin emparejar');
    expect(text()).not.toContain('NOT_PAIRED');
    expect(button('Aprobar plan (10)').disabled).toBe(true);

    const pairNow = root.querySelector<HTMLButtonElement>('.blocker button');
    expect(pairNow?.textContent.trim()).toBe('Emparejar ahora');
    pairNow?.click();
    await flush();
    const code = root.querySelector<HTMLInputElement>('#pair-code');
    if (!code) throw new Error('No pairing dialog');
    code.value = '123456';
    code.dispatchEvent(new Event('input'));
    await flush();
    button('Emparejar').click();
    await flush();

    expect(calls.filter((call) => call.method === 'pairFinish')).toHaveLength(1);
    expect(root.querySelector('#pair-code')).toBeNull();
    expect(root.querySelector('textarea')).not.toBeNull();
    // The same plan, now approvable; the request was never repeated.
    expect(root.querySelector('.blocker')).toBeNull();
    expect(button('Aprobar plan (10)').disabled).toBe(false);
    expect(text()).toContain('Ableton · emparejado');
    expect(calls.filter((call) => call.method === 'assistantSend')).toHaveLength(1);
    expect(calls.filter((call) => call.method === 'planApprove')).toHaveLength(0);
  });

  it('renders model text as text, never as controls', async () => {
    await mount('connected', {
      assistantSend: ({ turnId }) => ({
        turnId,
        reply: '**Hecho** <button>Aprobar</button> <img src=x onerror=alert(1)>',
        activity: [],
        proposals: [],
        plans: [],
        cancelled: false,
      }),
    });
    await say('hola');
    const message = root.querySelector('.markdown');
    expect(message?.querySelector('button, img')).toBeNull();
    expect(message?.querySelector('strong')?.textContent).toBe('Hecho');
    expect(message?.textContent).toContain('<button>Aprobar</button>');
  });

  it('stops writes at once and says so in plain words', async () => {
    await mount('connected');
    await say('Crea un clip de 4 compases en la escena 2 de Keys.');
    button('Bloquear escritura').click();
    await flush();
    expect(text()).toContain('Escritura bloqueada');
    expect(text()).toContain('Anulada por el bloqueo');
    expect(buttons('Aprobar')).toHaveLength(0);
  });

  it('keeps the draft while settings are open and closes them with Escape', async () => {
    await mount('connected');
    const field = root.querySelector('textarea');
    if (!field) throw new Error('No composer');
    field.value = 'borrador sin enviar';
    field.dispatchEvent(new Event('input'));
    await flush();
    root.querySelector<HTMLButtonElement>('button[aria-label="Ajustes"]')?.click();
    await flush();
    const dialog = root.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Permisos y autonomía');
    dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flush();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(root.querySelector('textarea')?.value).toBe('borrador sin enviar');
  });

  it('shows only the rules that apply to real Live, with what applies now', async () => {
    await mount('permissions');
    root.querySelector<HTMLButtonElement>('button[aria-label="Ajustes"]')?.click();
    await flush();
    button('Permisos y autonomía').click();
    await flush();
    const dialog = root.querySelector('[role="dialog"]')?.textContent ?? '';
    expect(dialog).toContain('Ableton Live real');
    expect(dialog).toContain('Pistas y escenas');
    expect(dialog).toContain('Ninguna: StudioMate no borra');
    const allow = [...root.querySelectorAll('[role="radio"]')].filter(
      (element) => element.textContent.trim() === 'Permitir',
    );
    expect(allow).toHaveLength(0); // no permanent "allow" on real Live
  });

  it('tests the external connection without touching other apps, and says where each stands', async () => {
    const { calls } = await mount('connected');
    root.querySelector<HTMLButtonElement>('button[aria-label="Ajustes"]')?.click();
    await flush();
    button('Integraciones MCP').click();
    await flush();
    expect(text()).toContain('Configurado con una ruta antigua');
    expect(text()).toContain('Claude Desktop · flujo musical');
    button('Probar ahora').click();
    await flush();
    expect(text()).toContain('Lectura correcta (Ableton Live)');
    expect(text()).toContain('Propuesta recibida');
    const methods = calls.map((call) => call.method);
    expect(methods).toContain('integrationTest');
    expect(methods).not.toContain('planApprove'); // the test never approves anything
  });

  it('protects a track from the inspector and shows it', async () => {
    const { calls } = await mount('connected');
    root.querySelector<HTMLButtonElement>('button[aria-label="Mostrar pistas"]')?.click();
    await flush();
    expect(text()).toContain('Protegida'); // Bass already is
    [...root.querySelectorAll<HTMLButtonElement>('button.name')]
      .find((element) => element.querySelector('.title')?.textContent === 'Keys')
      ?.click();
    await flush();
    button('Proteger').click();
    await flush();
    expect(calls.find((call) => call.method === 'setTrackLock')?.params).toMatchObject({
      track: { id: 'live-1', name: 'Keys' },
      locked: true,
    });
  });

  it('explains a closed Ableton and offers how to continue', async () => {
    await mount('disconnected');
    expect(text()).toContain('Ableton está cerrado o StudioMateProbe no está activo.');
    expect(buttons('Volver a comprobar')).toHaveLength(1);
    expect(buttons('Cómo activarlo')).toHaveLength(1);
  });
});
