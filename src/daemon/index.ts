import { join } from 'path';
import { mkdirSync, existsSync } from 'fs';
import { homedir } from 'os';
import { initDb, getConfigDir } from '../db/index.ts';
import { loadIdentity } from '../crypto/identity.ts';
import { ConfigRepository } from '../db/repositories/ConfigRepository.ts';
import { NodeRepository } from '../db/repositories/NodeRepository.ts';
import { ShareRepository } from '../db/repositories/ShareRepository.ts';
import { SpaceRepository } from '../db/repositories/SpaceRepository.ts';
import { PeerManager } from '../peer/PeerManager.ts';
import { SyncEngine } from '../sync/SyncEngine.ts';
import { PeerServer } from './peer-server.ts';
import { PeerClient } from './peer-client.ts';
import { IpcServer } from './ipc-server.ts';
import { UiServer } from './ui-server.ts';
import { Discovery } from './discovery.ts';
import { Watcher } from './watcher.ts';
import { RelayClient } from './relay-client.ts';
import { log } from './logger.ts';

async function main() {
  const configDir = getConfigDir();
  const syncsDir = process.env['SYNCMESH_SYNCS_DIR'] ?? join(homedir(), 'syncs');
  const syncsExtDir = join(syncsDir, 'ext');

  // ─── DB ────────────────────────────────────────────────────────────────────
  const db = initDb(configDir);

  // ─── Config ────────────────────────────────────────────────────────────────
  const configRepo = new ConfigRepository(db);
  const logLevel = await configRepo.get('logLevel');
  log.setLevel(logLevel as 'error' | 'warn' | 'info' | 'debug');

  const peerPort = await configRepo.getNumber('peerPort');
  const ipcPort = await configRepo.getNumber('ipcPort');
  const uiPort = await configRepo.getNumber('uiPort');
  const pingInterval = await configRepo.getNumber('pingInterval');
  const reconnectBase = await configRepo.getNumber('reconnectBase');
  const discoveryInterval = await configRepo.getNumber('discoveryInterval');
  const watchDebounce = await configRepo.getNumber('watchDebounce');
  const watchMode = await configRepo.getBool('watchMode');

  // ─── Identity ──────────────────────────────────────────────────────────────
  const identityPath = join(configDir, 'identity.key');
  const identity = loadIdentity(identityPath);
  log.info(`Daemon: starting as "${identity.nodeName}" (${identity.nodeId})`);

  // ─── Repositories ──────────────────────────────────────────────────────────
  const nodeRepo = new NodeRepository(db);
  const shareRepo = new ShareRepository(db);
  const spaceRepo = new SpaceRepository(db);

  // ─── Peer Manager ──────────────────────────────────────────────────────────
  const peerManager = new PeerManager();
  peerManager.configure(identity, pingInterval, reconnectBase);

  // ─── Sync Engine ───────────────────────────────────────────────────────────
  const syncEngine = new SyncEngine(db, peerManager);
  syncEngine.configure(identity.nodeId, syncsDir);

  const shares = await shareRepo.findAll();
  const spaces = await spaceRepo.findAll();
  syncEngine.setShares(shares);
  syncEngine.setSpaces(spaces);

  // ─── Peer Client ───────────────────────────────────────────────────────────
  const peerClient = new PeerClient(identity, peerManager, syncEngine);

  // ─── Peer Server ───────────────────────────────────────────────────────────
  const peerServer = new PeerServer(identity, peerManager, nodeRepo, syncEngine, peerPort);
  peerServer.start();

  // ─── IPC Server ────────────────────────────────────────────────────────────
  const ipcServer = new IpcServer(db, identity, peerManager, syncEngine, ipcPort);
  ipcServer.start();

  // ─── UI Server ─────────────────────────────────────────────────────────────
  const uiServer = new UiServer(uiPort);
  uiServer.start();

  // ─── Discovery ─────────────────────────────────────────────────────────────
  const discovery = new Discovery(
    identity,
    peerPort,
    nodeRepo,
    peerClient,
    discoveryInterval,
  );
  discovery.start();

  // ─── Relay Client ──────────────────────────────────────────────────────────
  const relayClient = new RelayClient(identity, nodeRepo, configRepo, peerClient, peerPort);
  ipcServer.setRelayClient(relayClient);
  await relayClient.start();

  // ─── Watcher ───────────────────────────────────────────────────────────────
  const watcher = new Watcher(syncEngine, watchDebounce, syncsExtDir);
  watcher.setShares(shares);
  watcher.setSpaces(spaces);

  if (watchMode && process.env['SYNCMESH_NO_WATCH'] !== '1') {
    watcher.start();
  } else {
    log.info('Watcher: disabled');
  }

  peerManager.startPingLoop();

  // Forward sync events to IPC push
  syncEngine.on('file-received', (data: { resourceId: string; relativePath: string; fromNodeId: string; bytes: number }) => {
    ipcServer.push({
      type: 'ACTIVITY',
      message: `Received ${data.relativePath} from ${data.fromNodeId}`,
      ts: Date.now(),
      kind: 'sync',
    });
  });

  syncEngine.on('sync-complete', (data: { resourceId: string; fromNodeId: string }) => {
    ipcServer.push({ type: 'SYNC_COMPLETE', resourceId: data.resourceId, nodeId: data.fromNodeId });
  });

  // Forward node-discovered events to IPC push
  discovery.setOnNodeDiscovered((nodeId, name, ip) => {
    ipcServer.push({ type: 'NODE_DISCOVERED', nodeId, name, ip });
  });

  // Forward trust-request events: when an unknown/untrusted peer authenticates
  peerManager.on('authenticated', async (nodeId: string, publicKey: string) => {
    const node = await nodeRepo.findById(nodeId);
    if (node && !node.trusted) {
      ipcServer.push({ type: 'TRUST_REQUEST', nodeId, name: node.name, publicKey, relayUrl: null });
    }
  });

  log.info(`Daemon: ready — web UI at http://127.0.0.1:${uiPort}`);

  // ─── Graceful Shutdown ─────────────────────────────────────────────────────
  const shutdown = () => {
    log.info('Daemon: shutting down...');
    watcher.stop();
    peerManager.stopPingLoop();
    peerManager.disconnectAll();
    discovery.stop();
    relayClient.stop();
    ipcServer.stop();
    uiServer.stop();
    peerServer.stop();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch(err => {
  process.stderr.write(`Daemon fatal error: ${err}\n`);
  process.exit(1);
});
