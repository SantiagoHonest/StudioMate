import { StudioMateError } from '@studiomate/contracts';
import { ENDPOINTS, events, lines, parse, send } from './provider-http.js';

/** One chat format for every provider; each one translates it to its own API. */
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools: ToolSpec[];
  signal: AbortSignal;
  /** Text as it streams; tool calls arrive whole at the end. */
  onDelta?: (text: string) => void;
  /** Local models only: CPU threads and how long to stay loaded (0 = unload after). */
  local?: { threads: number | null; keepAlive: number | null } | undefined;
}

export interface ChatProvider {
  readonly id: ProviderId;
  models(signal: AbortSignal): Promise<string[]>;
  chat(request: ChatRequest): Promise<{ content: string; toolCalls: ToolCall[] }>;
  /** Local models only: frees the model's memory now. */
  unload?(model: string, signal: AbortSignal): Promise<void>;
}

export const PROVIDER_IDS = ['ollama', 'openai', 'anthropic', 'compatible'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

const MAX_TOKENS = 2_048;
let callCounter = 0;
const callId = () => `call-${++callCounter}`;

function argumentsOf(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') return value.trim() ? parse(value) : {};
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

// --- Ollama (local) ---

export class OllamaProvider implements ChatProvider {
  readonly id = 'ollama' as const;

  async models(signal: AbortSignal): Promise<string[]> {
    const response = await send({ base: ENDPOINTS.ollama, path: '/api/tags', signal });
    const body = (await response.json()) as { models?: { name: string }[] };
    return (body.models ?? []).map((model) => model.name).sort();
  }

  /** Ollama unloads a model when asked to keep it alive for 0 seconds. */
  async unload(model: string, signal: AbortSignal): Promise<void> {
    const response = await send({
      base: ENDPOINTS.ollama,
      path: '/api/generate',
      signal,
      body: { model, keep_alive: 0 },
    });
    await response.body?.cancel();
  }

  async chat({ model, messages, tools, signal, onDelta, local }: ChatRequest) {
    const response = await send({
      base: ENDPOINTS.ollama,
      path: '/api/chat',
      signal,
      body: {
        model,
        stream: true,
        think: false,
        ...(local?.keepAlive === null || local?.keepAlive === undefined
          ? {}
          : { keep_alive: local.keepAlive }),
        options: {
          num_ctx: 8192,
          temperature: 0,
          ...(local?.threads ? { num_thread: local.threads } : {}),
        },
        messages: messages.map((message) => {
          if (message.role === 'tool') {
            return { role: 'tool', tool_name: message.name, content: message.content };
          }
          if (message.role === 'assistant' && message.toolCalls?.length) {
            return {
              role: 'assistant',
              content: message.content,
              tool_calls: message.toolCalls.map((call) => ({
                function: { name: call.name, arguments: call.arguments },
              })),
            };
          }
          return message;
        }),
        tools: tools.map((tool) => ({ type: 'function', function: tool })),
      },
    });
    let content = '';
    const toolCalls: ToolCall[] = [];
    for await (const line of lines(response)) {
      const chunk = parse(line) as {
        message?: {
          content?: string;
          tool_calls?: { function: { name: string; arguments: unknown } }[];
        };
      };
      const text = chunk.message?.content ?? '';
      if (text) {
        content += text;
        onDelta?.(text);
      }
      for (const call of chunk.message?.tool_calls ?? []) {
        toolCalls.push({
          id: callId(),
          name: call.function.name,
          arguments: argumentsOf(call.function.arguments),
        });
      }
    }
    return { content, toolCalls };
  }
}

// --- OpenAI and OpenAI-compatible endpoints (Chat Completions) ---

export class OpenAiProvider implements ChatProvider {
  constructor(
    readonly id: 'openai' | 'compatible',
    private readonly base: string,
    private readonly key: string | null,
  ) {}

  private get headers(): Record<string, string> {
    return this.key ? { authorization: `Bearer ${this.key}` } : {};
  }

  async models(signal: AbortSignal): Promise<string[]> {
    const response = await send({
      base: this.base,
      path: '/models',
      headers: this.headers,
      signal,
    });
    const body = (await response.json()) as { data?: { id: string }[] };
    return (body.data ?? []).map((model) => model.id).sort();
  }

  async chat({ model, messages, tools, signal, onDelta }: ChatRequest) {
    const response = await send({
      base: this.base,
      path: '/chat/completions',
      headers: this.headers,
      signal,
      body: {
        model,
        stream: true,
        max_completion_tokens: MAX_TOKENS,
        messages: messages.map((message) => {
          if (message.role === 'tool') {
            return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
          }
          if (message.role === 'assistant' && message.toolCalls?.length) {
            return {
              role: 'assistant',
              content: message.content || null,
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: JSON.stringify(call.arguments) },
              })),
            };
          }
          return { role: message.role, content: message.content };
        }),
        ...(tools.length
          ? { tools: tools.map((tool) => ({ type: 'function', function: tool })) }
          : {}),
      },
    });
    let content = '';
    const partial = new Map<number, { id: string; name: string; args: string }>();
    for await (const event of events(response)) {
      const delta = (event.choices as { delta?: OpenAiDelta }[] | undefined)?.[0]?.delta;
      if (delta?.content) {
        content += delta.content;
        onDelta?.(delta.content);
      }
      for (const call of delta?.tool_calls ?? []) {
        const entry = partial.get(call.index) ?? { id: call.id ?? callId(), name: '', args: '' };
        entry.name += call.function?.name ?? '';
        entry.args += call.function?.arguments ?? '';
        partial.set(call.index, entry);
      }
    }
    const toolCalls = [...partial.values()].map((call) => ({
      id: call.id,
      name: call.name,
      arguments: argumentsOf(call.args),
    }));
    return { content, toolCalls };
  }
}

interface OpenAiDelta {
  content?: string | null;
  tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
}

// --- Anthropic (Messages API) ---

export class AnthropicProvider implements ChatProvider {
  readonly id = 'anthropic' as const;

  constructor(private readonly key: string) {}

  private get headers(): Record<string, string> {
    return { 'x-api-key': this.key, 'anthropic-version': '2023-06-01' };
  }

  async models(signal: AbortSignal): Promise<string[]> {
    const response = await send({
      base: ENDPOINTS.anthropic,
      path: '/models',
      headers: this.headers,
      signal,
    });
    const body = (await response.json()) as { data?: { id: string }[] };
    return (body.data ?? []).map((model) => model.id);
  }

  async chat({ model, messages, tools, signal, onDelta }: ChatRequest) {
    const system = messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const response = await send({
      base: ENDPOINTS.anthropic,
      path: '/messages',
      headers: this.headers,
      signal,
      body: {
        model,
        max_tokens: MAX_TOKENS,
        stream: true,
        system,
        messages: anthropicMessages(messages),
        ...(tools.length
          ? {
              tools: tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                input_schema: tool.parameters,
              })),
            }
          : {}),
      },
    });
    let content = '';
    const blocks = new Map<number, { id: string; name: string; json: string }>();
    for await (const event of events(response)) {
      const index = Number(event.index);
      if (event.type === 'content_block_start') {
        const block = event.content_block as { type: string; id?: string; name?: string };
        if (block.type === 'tool_use') {
          blocks.set(index, { id: block.id ?? callId(), name: block.name ?? '', json: '' });
        }
      } else if (event.type === 'content_block_delta') {
        const delta = event.delta as { type: string; text?: string; partial_json?: string };
        if (delta.type === 'text_delta' && delta.text) {
          content += delta.text;
          onDelta?.(delta.text);
        }
        const block = blocks.get(index);
        if (delta.type === 'input_json_delta' && block) block.json += delta.partial_json ?? '';
      } else if (event.type === 'error') {
        throw new StudioMateError('UNSUPPORTED', 'The provider stopped the answer');
      }
    }
    const toolCalls = [...blocks.values()].map((block) => ({
      id: block.id,
      name: block.name,
      arguments: argumentsOf(block.json),
    }));
    return { content, toolCalls };
  }
}

/** Tool results go back as user turns; consecutive ones are merged, as the API requires. */
function anthropicMessages(messages: ChatMessage[]) {
  const result: { role: 'user' | 'assistant'; content: unknown[] }[] = [];
  const push = (role: 'user' | 'assistant', block: unknown) => {
    const last = result.at(-1);
    if (last?.role === role) last.content.push(block);
    else result.push({ role, content: [block] });
  };
  for (const message of messages) {
    if (message.role === 'system') continue;
    if (message.role === 'tool') {
      push('user', {
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: message.content,
      });
    } else if (message.role === 'assistant') {
      if (message.content) push('assistant', { type: 'text', text: message.content });
      for (const call of message.toolCalls ?? []) {
        push('assistant', {
          type: 'tool_use',
          id: call.id,
          name: call.name,
          input: call.arguments,
        });
      }
    } else {
      push('user', { type: 'text', text: message.content });
    }
  }
  return result;
}

/** Builds the provider the person chose. Keys come from the macOS keychain, per request. */
export function createProvider(
  id: ProviderId,
  options: { key?: string | null; baseUrl?: string | null } = {},
): ChatProvider {
  switch (id) {
    case 'ollama':
      return new OllamaProvider();
    case 'openai':
      if (!options.key) throw new StudioMateError('PERMISSION_DENIED', 'Add an OpenAI key first');
      return new OpenAiProvider('openai', ENDPOINTS.openai, options.key);
    case 'anthropic':
      if (!options.key)
        throw new StudioMateError('PERMISSION_DENIED', 'Add an Anthropic key first');
      return new AnthropicProvider(options.key);
    case 'compatible':
      if (!options.baseUrl)
        throw new StudioMateError('INVALID_ARGUMENTS', 'Set the endpoint first');
      return new OpenAiProvider('compatible', options.baseUrl, options.key ?? null);
  }
}
