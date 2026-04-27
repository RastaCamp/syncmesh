import * as p from '@clack/prompts';
import { ipc } from '../ipc-client.ts';
import type { NodeInfo } from '../../shared/types.ts';

export async function nodesCommand(filter?: string): Promise<void> {
  const path = filter ? `/nodes?filter=${filter}` : '/nodes';
  try {
    const nodes = await ipc<NodeInfo[]>('GET', path);
    if (nodes.length === 0) {
      p.log.info('No nodes found.');
      return;
    }
    console.log(
      `\n${'NAME'.padEnd(20)} ${'TRUST'.padEnd(10)} ${'IP'.padEnd(18)} ${'LAST SEEN'.padEnd(22)} ID`,
    );
    console.log('─'.repeat(90));
    for (const n of nodes) {
      const lastSeen = n.lastSeen ? new Date(n.lastSeen).toLocaleString() : 'never';
      const trust = n.ownerKeyHash === '' ? 'owner' : n.trusted ? 'trusted' : 'unknown';
      console.log(
        `${n.name.padEnd(20)} ${trust.padEnd(10)} ${(n.lastIp ?? '—').padEnd(18)} ${lastSeen.padEnd(22)} ${n.id}`,
      );
    }
    console.log('');
  } catch (err) {
    p.log.error(`${err}`);
  }
}

export async function trustCommand(nameOrId: string): Promise<void> {
  try {
    const nodes = await ipc<NodeInfo[]>('GET', '/nodes');
    const node = nodes.find(n => n.id === nameOrId || n.name === nameOrId);
    if (!node) {
      p.log.error(`Node not found: ${nameOrId}`);
      return;
    }
    await ipc('POST', '/trust', { nodeId: node.id });
    p.log.success(`Trusted: ${node.name}`);
  } catch (err) {
    p.log.error(`${err}`);
  }
}

export async function forgetCommand(nameOrId: string): Promise<void> {
  try {
    const nodes = await ipc<NodeInfo[]>('GET', '/nodes');
    const node = nodes.find(n => n.id === nameOrId || n.name === nameOrId);
    if (!node) {
      p.log.error(`Node not found: ${nameOrId}`);
      return;
    }
    const confirm = await p.confirm({ message: `Forget ${node.name}? This cannot be undone.` });
    if (!confirm) { p.cancel('Cancelled.'); return; }
    await ipc('POST', '/forget', { nodeId: node.id });
    p.log.success(`Removed: ${node.name}`);
  } catch (err) {
    p.log.error(`${err}`);
  }
}
