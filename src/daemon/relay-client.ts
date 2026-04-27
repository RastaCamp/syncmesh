import type { NodeIdentity, RelayNodeEntry } from '../shared/types.ts';
import type { NodeRepository } from '../db/repositories/NodeRepository.ts';
import type { ConfigRepository } from '../db/repositories/ConfigRepository.ts';
import type { PeerClient } from './peer-client.ts';
import { log } from './logger.ts';

export class RelayClient {
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private relayUrl: string = '';
  private heartbeatIntervalMs: number = 120_000;

  constructor(
    private identity: NodeIdentity,
    private nodeRepo: NodeRepository,
    private configRepo: ConfigRepository,
    private peerClient: PeerClient,
    private peerPort: number = 7702,
  ) {}

  async start(): Promise<void> {
    this.relayUrl = await this.configRepo.get('relay');
    this.heartbeatIntervalMs = await this.configRepo.getNumber('heartbeatInterval');

    if (process.env['SYNCMESH_NO_RELAY'] === '1') {
      log.info('RelayClient: disabled (SYNCMESH_NO_RELAY=1)');
      return;
    }

    await this.register();
    await this.discoverSiblings();

    this.heartbeatTimer = setInterval(async () => {
      await this.register();
      await this.discoverSiblings();
    }, this.heartbeatIntervalMs);
  }

  async register(): Promise<string | null> {
    try {
      const res = await fetch(`${this.relayUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodeId: this.identity.nodeId,
          name: this.identity.nodeName,
          ownerKeyHash: this.identity.ownerKeyHash,
          publicKey: this.identity.publicKey,
          port: this.peerPort,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        log.warn(`RelayClient: register failed (${res.status})`);
        return null;
      }
      const body = await res.json() as { ok: boolean; ip: string };
      log.info(`RelayClient: registered on ${this.relayUrl} — public IP: ${body.ip}`);
      return body.ip;
    } catch (err) {
      log.warn(`RelayClient: register error: ${err}`);
      return null;
    }
  }

  async discoverSiblings(): Promise<void> {
    try {
      const url = `${this.relayUrl}/nodes?owner=${this.identity.ownerKeyHash}&exclude=${this.identity.nodeId}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return;
      const body = await res.json() as { ok: boolean; nodes: RelayNodeEntry[] };
      const siblings = body.nodes ?? [];
      for (const sibling of siblings) {
        const node = await this.nodeRepo.upsert({
          id: sibling.nodeId,
          name: sibling.name,
          ownerKeyHash: this.identity.ownerKeyHash,
          publicKey: sibling.publicKey,
          lastIp: sibling.ip,
          port: sibling.port,
          trusted: true,
          relayKnown: true,
          relayUrl: this.relayUrl,
        });
        void this.peerClient.connect(node);
      }
      if (siblings.length > 0) {
        log.info(`RelayClient: found ${siblings.length} sibling(s) via relay`);
      }
    } catch (err) {
      log.warn(`RelayClient: discover error: ${err}`);
    }
  }

  async lookupNode(nodeId: string): Promise<RelayNodeEntry | null> {
    try {
      const res = await fetch(`${this.relayUrl}/node/${nodeId}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const body = await res.json() as { ok: boolean } & RelayNodeEntry;
      return body.ok ? body : null;
    } catch {
      return null;
    }
  }

  stop(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    log.info('RelayClient: stopped');
  }
}
