import type { Subprocess } from 'bun';
import * as p from '@clack/prompts';
import { join } from 'path';

export async function startCommand(detached = false): Promise<void> {
  const daemonPath = join(import.meta.dir, '../../daemon/index.ts');

  if (detached) {
    const proc = Bun.spawn(['bun', 'run', daemonPath], {
      detached: true,
      stdout: 'ignore',
      stderr: 'ignore',
      stdin: 'ignore',
    });
    proc.unref();
    p.log.success(`Daemon started in background (PID: ${proc.pid})`);
  } else {
    p.log.info('Starting daemon (foreground mode — Ctrl+C to stop)...');
    const { $ } = await import('bun');
    await $`bun run ${daemonPath}`.nothrow();
  }
}
