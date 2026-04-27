import * as p from '@clack/prompts';
import { ipc } from '../ipc-client.ts';
import type { DaemonStatus } from '../../shared/types.ts';

export async function stopCommand(): Promise<void> {
  try {
    await ipc('POST', '/shutdown', {});
    p.log.success('Daemon stopped.');
  } catch {
    p.log.error('Daemon is not running or not reachable.');
  }
}

export async function statusCommand(): Promise<void> {
  try {
    const status = await ipc<DaemonStatus>('GET', '/status');
    const uptime = formatUptime(status.uptime);
    p.log.info(
      `Status:  running\n` +
      `Node:    ${status.nodeName} (${status.nodeId.slice(0, 8)}...)\n` +
      `Version: ${status.version}\n` +
      `Peers:   ${status.peersOnline}\n` +
      `Shares:  ${status.activeShares}\n` +
      `Relay:   ${status.relayConnected ? status.relayUrl : 'not connected'}\n` +
      `Uptime:  ${uptime}`,
    );
  } catch {
    p.log.error('Daemon is not running. Use: syncmesh start');
  }
}

function formatUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}
