import { join } from 'path';
import { homedir } from 'os';
import { mkdirSync, existsSync } from 'fs';
import * as p from '@clack/prompts';
import { initDb, getConfigDir } from '../../db/index.ts';
import { generateIdentity, saveIdentity, loadIdentity } from '../../crypto/identity.ts';
import { ConfigRepository } from '../../db/repositories/ConfigRepository.ts';

export async function initCommand(force = false): Promise<void> {
  const configDir = getConfigDir();
  const identityPath = join(configDir, 'identity.key');
  const syncsDir = process.env['SYNCMESH_SYNCS_DIR'] ?? join(homedir(), 'syncs');
  const syncsExtDir = join(syncsDir, 'ext');

  p.intro('SyncMesh — First-run setup');

  // Guard: already initialized
  if (existsSync(identityPath) && !force) {
    p.log.warn(`Already initialized at ${configDir}`);
    p.log.info('Use --force to re-initialize (this creates a NEW identity)');
    p.outro('Done.');
    return;
  }

  const nodeName = await p.text({
    message: 'Node name (this machine\'s display name):',
    placeholder: process.env['HOSTNAME'] ?? 'my-node',
    validate: v => (v.length < 1 ? 'Required' : undefined),
  });
  if (p.isCancel(nodeName)) { p.cancel('Cancelled.'); process.exit(0); }

  const passphrase = await p.password({
    message: 'Owner passphrase (shared by all YOUR machines):',
    validate: v => (v.length < 4 ? 'Must be at least 4 characters' : undefined),
  });
  if (p.isCancel(passphrase)) { p.cancel('Cancelled.'); process.exit(0); }

  const confirm = await p.password({
    message: 'Confirm passphrase:',
    validate: v => (v !== passphrase ? 'Passphrases do not match' : undefined),
  });
  if (p.isCancel(confirm)) { p.cancel('Cancelled.'); process.exit(0); }

  const s = p.spinner();
  s.start('Setting up...');

  // Create directories
  mkdirSync(configDir, { recursive: true });
  mkdirSync(syncsDir, { recursive: true });
  mkdirSync(syncsExtDir, { recursive: true });

  // Generate identity
  const identity = generateIdentity(nodeName as string, passphrase as string);
  saveIdentity(identity, identityPath);

  // Bootstrap DB
  const db = initDb(configDir);
  const configRepo = new ConfigRepository(db);
  await configRepo.set('name', nodeName as string);

  // Seed public relay
  await configRepo.addRelay({
    url: 'https://syncmesh.rastacamp.com',
    label: 'Public Relay',
    isPrimary: true,
  });

  // Write identity row to DB
  const { schema } = await import('../../db/index.ts');
  await db.insert(schema.identity).values({
    id: 'local',
    nodeId: identity.nodeId,
    nodeName: identity.nodeName,
    ownerKeyHash: identity.ownerKeyHash,
    publicKey: identity.publicKey,
    createdAt: identity.createdAt,
  }).onConflictDoNothing();

  s.stop('Done!');

  p.note(
    `Node ID:    ${identity.nodeId}\n` +
    `Node Name:  ${identity.nodeName}\n` +
    `Config dir: ${configDir}\n` +
    `Syncs dir:  ${syncsDir}`,
    'Identity created',
  );

  p.outro('Run `syncmesh start` to launch the daemon.');
}
