import * as p from '@clack/prompts';
import { ipc } from '../ipc-client.ts';

export async function configGetCommand(key: string): Promise<void> {
  try {
    const value = await ipc<string>('GET', `/config/${key}`);
    console.log(`${key} = ${value}`);
  } catch (err) {
    p.log.error(`${err}`);
  }
}

export async function configSetCommand(key: string, value: string): Promise<void> {
  try {
    await ipc('POST', `/config/${key}`, { value });
    p.log.success(`Set ${key} = ${value}`);
    p.log.warn('Restart the daemon for changes to take effect.');
  } catch (err) {
    p.log.error(`${err}`);
  }
}

export async function configListCommand(): Promise<void> {
  try {
    const all = await ipc<Record<string, string>>('GET', '/config');
    const keys = Object.keys(all);
    for (const key of keys) {
      console.log(`${key.padEnd(24)} = ${all[key]}`);
    }
  } catch (err) {
    p.log.error(`${err}`);
  }
}
