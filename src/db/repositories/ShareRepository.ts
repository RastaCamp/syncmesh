import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import type { DB } from '../index.ts';
import { shares, shareTargets, syncState } from '../schema.ts';
import type { ShareInfo, ShareTarget, SyncStateInfo, ShareType } from '../../shared/types.ts';

export class ShareRepository {
  constructor(private db: DB) {}

  async findAll(): Promise<ShareInfo[]> {
    const shareRows = await this.db.select().from(shares);
    const result: ShareInfo[] = [];
    for (const share of shareRows) {
      const targets = await this.db
        .select()
        .from(shareTargets)
        .where(eq(shareTargets.shareId, share.id));
      const states = await this.db
        .select()
        .from(syncState)
        .where(eq(syncState.resourceId, share.id));
      result.push({
        ...share,
        targets: targets as ShareTarget[],
        syncStates: states as SyncStateInfo[],
      });
    }
    return result;
  }

  async findById(id: string): Promise<ShareInfo | null> {
    const rows = await this.db.select().from(shares).where(eq(shares.id, id)).limit(1);
    if (!rows[0]) return null;
    const targets = await this.db
      .select()
      .from(shareTargets)
      .where(eq(shareTargets.shareId, id));
    const states = await this.db
      .select()
      .from(syncState)
      .where(eq(syncState.resourceId, id));
    return {
      ...rows[0],
      targets: targets as ShareTarget[],
      syncStates: states as SyncStateInfo[],
    };
  }

  async create(data: {
    localPath: string;
    name: string;
    type: ShareType;
    isPublic?: boolean;
  }): Promise<ShareInfo> {
    const id = randomUUID();
    await this.db.insert(shares).values({
      id,
      localPath: data.localPath,
      name: data.name,
      type: data.type,
      isPublic: data.isPublic ?? false,
      createdAt: Date.now(),
    });
    return (await this.findById(id))!;
  }

  async addTarget(shareId: string, nodeId: string): Promise<ShareTarget> {
    const id = randomUUID();
    await this.db.insert(shareTargets).values({ id, shareId, nodeId });
    return { id, shareId, nodeId };
  }

  async removeTarget(shareId: string, nodeId: string): Promise<void> {
    await this.db
      .delete(shareTargets)
      .where(eq(shareTargets.shareId, shareId));
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(shares).where(eq(shares.id, id));
  }
}
