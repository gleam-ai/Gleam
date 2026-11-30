import channels from './ipc-channels.json';

export interface IpcChannelContract {
  channel: string;
  direction: 'invoke' | 'event';
  owner: string;
  executor: 'shell' | 'runtime';
  senderPolicy: string;
  permission: string;
  audit: boolean;
}

export const IPC_CONTRACT = channels as IpcChannelContract[];
export const IPC_CHANNELS = IPC_CONTRACT.filter(
  (entry) => entry.direction === 'invoke',
).map((entry) => entry.channel);
export const IPC_EVENTS = IPC_CONTRACT.filter(
  (entry) => entry.direction === 'event',
).map((entry) => entry.channel);
