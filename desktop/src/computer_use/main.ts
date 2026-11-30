import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { Upstream } from '../main/protocol';
import { ComputerUseClient, ComputerUseUnavailableError } from './server';

type Guard = <A extends unknown[], R>(
  fn: (e: IpcMainInvokeEvent, ...args: A) => R,
) => (e: IpcMainInvokeEvent, ...args: A) => R;

function failure(error: unknown): {
  success: false;
  error: string;
  unavailable?: true;
} {
  return {
    success: false,
    error: error instanceof Error ? error.message : String(error),
    ...(error instanceof ComputerUseUnavailableError && { unavailable: true }),
  };
}

function clickArgs(args: {
  x?: unknown;
  y?: unknown;
}): Record<string, unknown> {
  if (
    typeof args?.x !== 'number' ||
    !Number.isInteger(args.x) ||
    args.x < 0 ||
    typeof args?.y !== 'number' ||
    !Number.isInteger(args.y) ||
    args.y < 0
  ) {
    throw new Error('click coordinates must be non-negative integers');
  }
  return { action: 'click', x: args.x, y: args.y };
}

function textArgs(args: { text?: unknown }): Record<string, unknown> {
  if (typeof args?.text !== 'string' || !args.text.trim()) {
    throw new Error('text must be a non-empty string');
  }
  return { action: 'type_text', text: args.text };
}

function appArgs(args: { app_name?: unknown }): Record<string, unknown> {
  if (typeof args?.app_name !== 'string' || !args.app_name.trim()) {
    throw new Error('app_name must be a non-empty string');
  }
  return { action: 'open_app', app_name: args.app_name };
}

export function installComputerUse(
  guard: Guard,
  getUpstream: () => Upstream | null,
): void {
  const client = new ComputerUseClient(getUpstream);
  const execute = async (args: Record<string, unknown>) => {
    const output = await client.execute(args);
    if (output.executed === false || output.mock === true) {
      throw new ComputerUseUnavailableError(
        typeof output.note === 'string'
          ? output.note
          : 'computer-use backend did not execute the action',
      );
    }
    return { success: true, ...output };
  };

  ipcMain.handle(
    'computer-use:screenshot',
    guard(async () => {
      try {
        return await execute({ action: 'screenshot' });
      } catch (error) {
        return failure(error);
      }
    }),
  );

  ipcMain.handle(
    'computer-use:click',
    guard(async (_event, args: { x?: unknown; y?: unknown }) => {
      try {
        return await execute(clickArgs(args));
      } catch (error) {
        return failure(error);
      }
    }),
  );

  ipcMain.handle(
    'computer-use:type',
    guard(async (_event, args: { text?: unknown }) => {
      try {
        return await execute(textArgs(args));
      } catch (error) {
        return failure(error);
      }
    }),
  );

  ipcMain.handle(
    'computer-use:open_app',
    guard(async (_event, args: { app_name?: unknown }) => {
      try {
        return await execute(appArgs(args));
      } catch (error) {
        return failure(error);
      }
    }),
  );

  ipcMain.handle(
    'computer-use:health',
    guard(async () => {
      try {
        return await client.health();
      } catch (error) {
        return {
          available: false,
          mode: 'unavailable',
          mock: false,
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}
