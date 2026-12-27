import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App as VueApp } from 'vue';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App.vue';
import type { HostTransport } from '../src/host';
import { useStudioStore, useTransport } from '../src/stores/studio';

type Responses = Record<string, unknown>;

/** Stands for the trusted process; records what the interface asked for. */
function fakeHost(responses: Responses) {
  const calls: { method: string; params: Record<string, unknown> | undefined }[] = [];
  const transport: HostTransport = {
    call<T>(method: string, params?: Record<string, unknown>) {
      calls.push({ method, params });
      // Like the real process, locking changes what the policy reads afterwards.
      if (method === 'lockWrites') responses.getPolicy = responses.lockWrites;
      return Promise.resolve((responses[method] ?? null) as T);
    },
  };
  return { transport, calls };
}

const policy = {
  policy: {
    profile: 'assisted',
    rules: { set_tempo: 'ask', create_midi_track: 'ask', create_empty_midi_clip: 'ask' },
    lockedTracks: [],
    writesLocked: false,
  },
  operations: [
    { operation: 'set_tempo', rule: 'ask', effective: { simulator: 'ask', live: 'ask' } },
  ],
  future: ['delete_track'],
};

let app: VueApp | null = null;
let root: HTMLElement;

async function mount(responses: Responses) {
  const host = fakeHost(responses);
  useTransport(host.transport);
  const pinia = createPinia();
  setActivePinia(pinia);
  root = document.createElement('div');
  document.body.append(root);
  app = createApp(App).use(pinia);
  app.mount(root);
  await flush();
  return host;
}

async function flush() {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await nextTick();
  }
}

const button = (label: string) =>
  [...root.querySelectorAll('button')].find((element) => element.textContent.includes(label));

beforeEach(() => {
  document.body.innerHTML = '';
});
afterEach(() => {
  app?.unmount();
  app = null;
});

describe('StudioMate Desktop interface', () => {
  it('asks what to work with, and says when data is simulated', async () => {
    await mount({ status: { target: null, connected: false, simulated: false, error: null } });
    expect(root.textContent).toContain('¿Con qué quieres trabajar?');
    expect(root.textContent).toContain('Sin conectar');

    await mount({
      status: { target: 'simulator', connected: true, simulated: true, error: null },
      getPolicy: policy,
    });
    expect(root.textContent).toContain('Simulador (datos inventados)');
    expect(root.textContent).toContain('nada de esto ocurre en Ableton');
  });

  it('shows real Live as disconnected instead of switching to the simulator', async () => {
    await mount({
      status: { target: 'ableton', connected: false, simulated: false, error: 'Cannot reach' },
      getPolicy: policy,
    });
    expect(root.textContent).toContain('Ableton Live real');
    expect(root.textContent).toContain('Sin conexión');
    expect(root.textContent).not.toContain('Simulador (datos inventados)');
  });

  it('locks writing from the header at any time', async () => {
    const host = await mount({
      status: { target: 'ableton', connected: true, simulated: false, error: null },
      getPolicy: policy,
      lockWrites: { ...policy, policy: { ...policy.policy, writesLocked: true } },
    });
    button('Bloquear escritura')?.click();
    await flush();
    expect(host.calls.map((call) => call.method)).toContain('lockWrites');
    expect(useStudioStore().writesLocked).toBe(true);
    expect(root.textContent).toContain('Escritura bloqueada');
  });

  it('shows a proposal before and after, and accepts it once by id', async () => {
    const host = await mount({
      status: { target: 'simulator', connected: true, simulated: true, error: null },
      getPolicy: policy,
      proposals: [
        {
          requestId: 'proposal-1',
          operation: 'set_tempo',
          input: { tempo: 100 },
          preview: [{ field: 'tempo', before: 97, after: 100 }],
          expiresAt: Date.now() + 60_000,
        },
      ],
      approve: { ok: true, verified: true },
    });
    root.querySelector<HTMLButtonElement>('#tab-permissions')?.click();
    await flush();
    expect(root.textContent).toContain('Cambiar tempo');
    expect(root.textContent).toContain('97');
    expect(root.textContent).toContain('100');
    expect(root.textContent).toContain('Borrar pistas'); // future operation, shown disabled

    button('Aceptar una vez')?.click();
    await flush();
    expect(host.calls.find((call) => call.method === 'approve')?.params).toEqual({
      requestId: 'proposal-1',
    });
  });
});
