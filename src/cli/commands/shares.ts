import * as p from '@clack/prompts';
import { ipc } from '../ipc-client.ts';
import type { ShareInfo } from '../../shared/types.ts';

export async function sharesCommand(): Promise<void> {
  try {
    const shares = await ipc<ShareInfo[]>('GET', '/shares');
    if (shares.length === 0) {
      p.log.info('No active shares.');
      return;
    }
    console.log(`\n${'NAME'.padEnd(20)} ${'TYPE'.padEnd(8)} ${'TARGETS'.padEnd(10)} PATH`);
    console.log('─'.repeat(80));
    for (const s of shares) {
      const targets = s.targets.map(t => t.nodeId.slice(0, 8)).join(', ') || 'none';
      console.log(`${s.name.padEnd(20)} ${s.type.padEnd(8)} ${targets.padEnd(10)} ${s.localPath}`);
    }
    console.log('');
  } catch (err) {
    p.log.error(`${err}`);
  }
}

export async function shareCommand(
  localPath: string,
  name?: string,
  target?: string,
): Promise<void> {
  try {
    const result = await ipc<{ id: string; name: string }>('POST', '/share', {
      localPath,
      name,
      targets: target ? [target] : undefined,
    });
    p.log.success(`Share created: ${result.name} (${result.id.slice(0, 8)})`);
  } catch (err) {
    p.log.error(`${err}`);
  }
}

export async function unshareCommand(nameOrId: string): Promise<void> {
  try {
    const shares = await ipc<ShareInfo[]>('GET', '/shares');
    const share = shares.find(s => s.id === nameOrId || s.name === nameOrId);
    if (!share) {
      p.log.error(`Share not found: ${nameOrId}`);
      return;
    }
    await ipc('POST', '/unshare', { shareId: share.id });
    p.log.success(`Removed share: ${share.name}`);
  } catch (err) {
    p.log.error(`${err}`);
  }
}
