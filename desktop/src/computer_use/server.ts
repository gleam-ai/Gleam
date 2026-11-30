import { randomUUID } from 'node:crypto';
import { net } from 'electron';
import type { Upstream } from '../main/protocol';

export interface ComputerUseHealth {
  available: boolean;
  mode: string;
  mock: boolean;
  reason?: string;
}

export class ComputerUseUnavailableError extends Error {
  readonly unavailable = true;

  constructor(message: string) {
    super(message);
    this.name = 'ComputerUseUnavailableError';
  }
}

function requireUpstream(getUpstream: () => Upstream | null): Upstream {
  const upstream = getUpstream();
  if (!upstream) {
    throw new ComputerUseUnavailableError(
      'Gleam backend is not running; computer use is unavailable',
    );
  }
  return upstream;
}

async function runtimeJSON(
  upstream: Upstream,
  path: string,
  init?: RequestInit,
): Promise<any> {
  let response: Response;
  try {
    response = await net.fetch(`http://${upstream.addr}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Gleam-Token': upstream.token,
      },
    });
  } catch (error) {
    throw new ComputerUseUnavailableError(
      `Gleam backend is unreachable: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body?.error === 'string' ? body.error : `HTTP ${response.status}`;
    if (/unavailable|不可用|mock 模式|backend/i.test(message)) {
      throw new ComputerUseUnavailableError(message);
    }
    throw new Error(message);
  }
  return body;
}

export class ComputerUseClient {
  constructor(private readonly getUpstream: () => Upstream | null) {}

  async execute(args: Record<string, unknown>): Promise<Record<string, any>> {
    const body = await runtimeJSON(
      requireUpstream(this.getUpstream),
      '/api/tools/call',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'computer_use',
          args,
          request_id: randomUUID(),
        }),
      },
    );
    if (
      body?.name !== 'computer_use' ||
      typeof body.output !== 'object' ||
      body.output === null
    ) {
      throw new Error('Gleam backend returned an invalid computer-use result');
    }
    return body.output;
  }

  async health(): Promise<ComputerUseHealth> {
    const body = await runtimeJSON(
      requireUpstream(this.getUpstream),
      '/api/tools',
    );
    const tools = Array.isArray(body?.tools) ? body.tools : [];
    const tool = tools.find(
      (entry: { name?: string }) => entry.name === 'computer_use',
    );
    if (!tool?.health || typeof tool.health !== 'object') {
      return {
        available: false,
        mode: 'unavailable',
        mock: false,
        reason: 'computer_use is not registered',
      };
    }
    return tool.health;
  }
}
