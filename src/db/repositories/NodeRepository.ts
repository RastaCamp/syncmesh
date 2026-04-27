import { eq, and, desc } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import type { DB } from '../index.ts';
import { nodes } from '../schema.ts';
import type { NodeInfo, TrustLevel } from '../../shared/types.ts';

export class NodeRepository {
  constructor(private db: DB) {}

  private toNodeInfo(row: typeof nodes.$inferSelect): NodeInfo {
    let trustLevel: TrustLevel = 'unknown';
    if (row.trusted) trustLevel = 'trusted';
    return { ...row, trustLevel, online: false, isOwner: false };
  }

  async findAll(): Promise<NodeInfo[]> {
    const rows = await this.db.select().from(nodes).orderBy(desc(nodes.lastSeen));
    return rows.map(r => this.toNodeInfo(r));
  }

  async findById(id: string): Promise<NodeInfo | null> {
    const rows = await this.db.select().from(nodes).where(eq(nodes.id, id)).limit(1);
    return rows[0] ? this.toNodeInfo(rows[0]) : null;
  }

  async findByOwnerHash(ownerKeyHash: string, excludeId?: string): Promise<NodeInfo[]> {
    const rows = await this.db.select().from(nodes).where(eq(nodes.ownerKeyHash, ownerKeyHash));
    return rows
      .filter(r => r.id !== excludeId)
      .map(r => this.toNodeInfo(r));
  }

  async upsert(data: {
    id: string;
    name: string;
    ownerKeyHash: string;
    publicKey: string;
    lastSeen?: number;
    lastIp?: string;
    port?: number;
    trusted?: boolean;
    relayKnown?: boolean;
    relayUrl?: string;
  }): Promise<NodeInfo> {
    const existing = await this.findById(data.id);
    if (existing) {
      await this.db
        .update(nodes)
        .set({
          name: data.name,
          ownerKeyHash: data.ownerKeyHash,
          publicKey: data.publicKey,
          lastSeen: data.lastSeen ?? Date.now(),
          lastIp: data.lastIp ?? existing.lastIp,
          port: data.port ?? existing.port,
          trusted: data.trusted ?? existing.trusted,
          relayKnown: data.relayKnown ?? existing.relayKnown,
          relayUrl: data.relayUrl ?? existing.relayUrl,
        })
        .where(eq(nodes.id, data.id));
    } else {
      await this.db.insert(nodes).values({
        id: data.id,
        name: data.name,
        ownerKeyHash: data.ownerKeyHash,
        publicKey: data.publicKey,
        lastSeen: data.lastSeen ?? Date.now(),
        lastIp: data.lastIp ?? null,
        port: data.port ?? 7702,
        trusted: data.trusted ?? false,
        relayKnown: data.relayKnown ?? false,
        relayUrl: data.relayUrl ?? null,
      });
    }
    return (await this.findById(data.id))!;
  }

  async setTrusted(id: string, trusted: boolean): Promise<void> {
    await this.db.update(nodes).set({ trusted }).where(eq(nodes.id, id));
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(nodes).where(eq(nodes.id, id));
  }
}
