import { createSocket } from 'dgram';
import type { NodeIdentity } from '../shared/types.ts';
import type { NodeRepository } from '../db/repositories/NodeRepository.ts';
import type { PeerClient } from './peer-client.ts';
import { log } from './logger.ts';

const SYNCMESH_ANNOUNCE = 'SYNCMESH_ANNOUNCE';
const TIMESTAMP_WINDOW_MS = 30_000;

interface AnnouncePacket {
  type: 'SYNCMESH_ANNOUNCE';
  nodeId: string;
  name: string;
  ownerKeyHash: string;
  publicKey: string;
  port: number;
  ts: number;
}

export class Discovery {
  private socket = createSocket('udp4');
  private broadcastTimer: ReturnType<typeof setInterval> | null = null;
  private port: number;
  private discoveryInterval: number;
  private onNodeDiscovered?: (nodeId: string, name: string, ip: string) => void;

  constructor(
    private identity: NodeIdentity,
    private peerPort: number,
    private nodeRepo: NodeRepository,
    private peerClient: PeerClient,
    private discoveryIntervalMs: number = 15_000,
    discoveryPort: number = 7699,
  ) {
    this.port = discoveryPort;
    this.discoveryInterval = discoveryIntervalMs;
  }

  setOnNodeDiscovered(fn: (nodeId: string, name: string, ip: string) => void): void {
    this.onNodeDiscovered = fn;
  }

  start(): void {
    this.socket.bind(this.port, () => {
      this.socket.setBroadcast(true);
      log.info(`Discovery: listening on UDP port ${this.port}`);
    });

    this.socket.on('message', (msg, rinfo) => {
      void this.handlePacket(msg.toString(), rinfo.address);
    });

    this.socket.on('error', (err) => {
      log.error(`Discovery: UDP error: ${err}`);
    });

    // Announce immediately, then on interval
    this.announce();
    this.broadcastTimer = setInterval(() => this.announce(), this.discoveryInterval);
  }

  private announce(): void {
    const packet: AnnouncePacket = {
      type: SYNCMESH_ANNOUNCE,
      nodeId: this.identity.nodeId,
      name: this.identity.nodeName,
      ownerKeyHash: this.identity.ownerKeyHash,
      publicKey: this.identity.publicKey,
      port: this.peerPort,
      ts: Date.now(),
    };
    const data = Buffer.from(JSON.stringify(packet));
    this.socket.send(data, 0, data.length, this.port, '255.255.255.255', (err) => {
      if (err) log.warn(`Discovery: broadcast error: ${err}`);
    });
  }

  private async handlePacket(raw: string, fromIp: string): Promise<void> {
    let packet: AnnouncePacket;
    try {
      packet = JSON.parse(raw) as AnnouncePacket;
    } catch {
      return;
    }

    if (packet.type !== SYNCMESH_ANNOUNCE) return;
    if (packet.nodeId === this.identity.nodeId) return; // ignore self

    const age = Math.abs(Date.now() - packet.ts);
    if (age > TIMESTAMP_WINDOW_MS) {
      log.debug(`Discovery: ignored stale packet from ${packet.nodeId}`);
      return;
    }

    const isOwner = packet.ownerKeyHash === this.identity.ownerKeyHash;
    log.info(`Discovery: found ${packet.name} (${packet.nodeId}) via LAN — ${isOwner ? 'OWNER' : 'unknown'}`);

    const node = await this.nodeRepo.upsert({
      id: packet.nodeId,
      name: packet.name,
      ownerKeyHash: packet.ownerKeyHash,
      publicKey: packet.publicKey,
      lastIp: fromIp,
      port: packet.port,
      lastSeen: Date.now(),
      trusted: isOwner ? true : undefined,
    });

    this.onNodeDiscovered?.(packet.nodeId, packet.name, fromIp);

    if (isOwner) {
      void this.peerClient.connect(node);
    }
  }

  stop(): void {
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    this.socket.close();
    log.info('Discovery: stopped');
  }
}
