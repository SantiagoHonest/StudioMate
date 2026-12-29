import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { dirname } from 'node:path';
import { desktopSocketPath } from '@studiomate/ableton';
import {
  LINK_MAX_LINE_BYTES,
  linkRequestSchema,
  StudioMateError,
  type LinkRequest,
  type LinkResponse,
} from '@studiomate/contracts';
import type { Plan } from '@studiomate/core';
import type { StudioSession } from './session.js';

/** Open connections at once; each MCP process keeps at most 2, so several clients fit. */
const MAX_CLIENTS = 8;
const BUSY_MESSAGE = 'StudioMate Desktop is answering other requests: try again in a moment';

/**
 * Lets external clients (the MCP server that Claude Code, Codex or others start) send requests
 * to the running app. A Unix socket readable only by this user; no port. What arrives is
 * treated as external: it never runs automatically on real Live and the person sees where
 * it came from. The client name is what the client says, shown as such, never trusted.
 */
export class ExternalServer {
  private server: Server | null = null;
  private clients = 0;

  constructor(private readonly session: StudioSession) {}

  /** Resolves once listening; the folder is private to this user and the socket too. */
  start(): Promise<void> {
    const path = desktopSocketPath(this.session.directory);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    chmodSync(dirname(path), 0o700);
    rmSync(path, { force: true }); // a stale socket from a previous run
    const server = createServer((socket) => {
      this.accept(socket);
    });
    this.server = server;
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ path }, () => {
        chmodSync(path, 0o600);
        resolve();
      });
    });
  }

  stop(): void {
    this.server?.close();
    this.server = null;
    rmSync(desktopSocketPath(this.session.directory), { force: true });
  }

  private accept(socket: Socket): void {
    // Over the limit the request is answered BUSY instead of dropped, so the client can tell
    // "too many at once" from "the app is closed".
    const busy = this.clients >= MAX_CLIENTS;
    this.clients++;
    socket.on('close', () => this.clients--);
    socket.on('error', () => socket.destroy());
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (buffer.length > LINK_MAX_LINE_BYTES) {
        socket.destroy();
        return;
      }
      let index: number;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        void (busy ? Promise.resolve(busyAnswer(line)) : this.answer(line)).then((response) => {
          if (response && !socket.destroyed) socket.write(`${JSON.stringify(response)}\n`);
        });
      }
    });
  }

  private async answer(line: string): Promise<LinkResponse | null> {
    let request: LinkRequest;
    try {
      request = linkRequestSchema.parse(JSON.parse(line));
    } catch {
      return null;
    }
    try {
      return { id: request.id, ok: true, result: await this.run(request) };
    } catch (error) {
      const known = error instanceof StudioMateError;
      return {
        id: request.id,
        ok: false,
        error: {
          code: known ? error.code : 'INTERNAL',
          message: known ? error.message : 'Unexpected error',
        },
      };
    }
  }

  private async run(request: LinkRequest): Promise<unknown> {
    const client = request.client.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40) || 'MCP';
    this.session.noteExternalClient(client, request.kind);
    switch (request.kind) {
      case 'operation':
        return this.session.execute(request.operation, request.args, 'external', client);
      case 'plan': {
        const plan = await this.session.proposePlan(
          request.goal,
          request.steps,
          'external',
          client,
        );
        return planAnswer(plan);
      }
      case 'workflow': {
        const outcome = await this.session.proposeWorkflow(
          request.workflow,
          request.args,
          'external',
          client,
        );
        if (outcome.kind === 'read') return { ok: true, data: outcome.result };
        return { ...planAnswer(outcome.plan), facts: outcome.facts };
      }
      case 'status':
        return this.session.requestStatus(request.requestId);
    }
  }
}

/** What an external client learns about a proposed plan: never how to approve it. */
function planAnswer(plan: Plan) {
  return {
    planId: plan.id,
    status: 'waiting for the person to review and approve it in StudioMate Desktop',
    ready: plan.ready,
    // Only the code: StudioMate Desktop shows the person what to do.
    blocker: plan.blocker?.code ?? null,
    steps: plan.steps.map(({ id, operation, issues }) => ({ id, operation, issues })),
  };
}

function busyAnswer(line: string): LinkResponse | null {
  const parsed = linkRequestSchema.safeParse(safeJson(line));
  if (!parsed.success) return null;
  return { id: parsed.data.id, ok: false, error: { code: 'BUSY', message: BUSY_MESSAGE } };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
