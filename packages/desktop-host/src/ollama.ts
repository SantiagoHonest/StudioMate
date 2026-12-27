import { StudioMateError } from '@studiomate/contracts';

/** Fixed on purpose: StudioMate only talks to an Ollama on this computer. */
const OLLAMA = 'http://127.0.0.1:11434';
const CHAT_TIMEOUT_MS = 180_000;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_name?: string;
  tool_calls?: { function: { name: string; arguments: Record<string, unknown> } }[];
}

export interface ToolDefinition {
  type: 'function';
  function: { name: string; description: string; parameters: unknown };
}

/** Lists and uses models already installed. It never downloads one. */
export class OllamaClient {
  async models(): Promise<string[]> {
    const body = (await this.request('/api/tags', undefined, 5_000)) as {
      models?: { name: string }[];
    };
    return (body.models ?? []).map((model) => model.name).sort();
  }

  async chat(
    model: string,
    messages: ChatMessage[],
    tools: ToolDefinition[],
  ): Promise<ChatMessage> {
    const body = (await this.request(
      '/api/chat',
      {
        model,
        messages,
        tools,
        stream: false,
        think: false,
        options: { num_ctx: 8192, temperature: 0 },
      },
      CHAT_TIMEOUT_MS,
    )) as { message?: ChatMessage };
    if (!body.message) throw new StudioMateError('INTERNAL', 'Ollama returned no message');
    return body.message;
  }

  private async request(path: string, payload: unknown, timeoutMs: number): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`${OLLAMA}${path}`, {
        method: payload === undefined ? 'GET' : 'POST',
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new StudioMateError('DISCONNECTED', 'Ollama is not running on this computer');
    }
    if (!response.ok) {
      throw new StudioMateError('UNSUPPORTED', `Ollama answered ${response.status}`);
    }
    return response.json();
  }
}
