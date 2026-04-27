import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import type { DB } from '../index.ts';
import { collabSpaces, spaceMembers, syncState } from '../schema.ts';
import type { SpaceInfo, SpaceMember, SyncStateInfo, Permission } from '../../shared/types.ts';

export class SpaceRepository {
  constructor(private db: DB) {}

  async findAll(): Promise<SpaceInfo[]> {
    const spaceRows = await this.db.select().from(collabSpaces);
    const result: SpaceInfo[] = [];
    for (const space of spaceRows) {
      const members = await this.db
        .select()
        .from(spaceMembers)
        .where(eq(spaceMembers.spaceId, space.id));
      const states = await this.db
        .select()
        .from(syncState)
        .where(eq(syncState.resourceId, space.id));
      result.push({
        ...space,
        members: members as SpaceMember[],
        syncStates: states as SyncStateInfo[],
      });
    }
    return result;
  }

  async findById(id: string): Promise<SpaceInfo | null> {
    const rows = await this.db
      .select()
      .from(collabSpaces)
      .where(eq(collabSpaces.id, id))
      .limit(1);
    if (!rows[0]) return null;
    const members = await this.db
      .select()
      .from(spaceMembers)
      .where(eq(spaceMembers.spaceId, id));
    const states = await this.db
      .select()
      .from(syncState)
      .where(eq(syncState.resourceId, id));
    return {
      ...rows[0],
      members: members as SpaceMember[],
      syncStates: states as SyncStateInfo[],
    };
  }

  async findByName(name: string): Promise<SpaceInfo | null> {
    const rows = await this.db
      .select()
      .from(collabSpaces)
      .where(eq(collabSpaces.name, name))
      .limit(1);
    if (!rows[0]) return null;
    return this.findById(rows[0].id);
  }

  async create(data: {
    name: string;
    localPath: string;
    createdBy: string;
  }): Promise<SpaceInfo> {
    const id = randomUUID();
    await this.db.insert(collabSpaces).values({
      id,
      name: data.name,
      localPath: data.localPath,
      createdAt: Date.now(),
      createdBy: data.createdBy,
    });
    // Creator is always admin
    await this.addMember(id, data.createdBy, 'admin');
    return (await this.findById(id))!;
  }

  async addMember(
    spaceId: string,
    nodeId: string,
    permission: Permission,
  ): Promise<SpaceMember> {
    const id = randomUUID();
    const now = Date.now();
    await this.db.insert(spaceMembers).values({
      id,
      spaceId,
      nodeId,
      permission,
      invitedAt: now,
      joinedAt: permission === 'admin' ? now : null,
    });
    return { id, spaceId, nodeId, permission, invitedAt: now, joinedAt: null };
  }

  async updateMemberPermission(
    spaceId: string,
    nodeId: string,
    permission: Permission,
  ): Promise<void> {
    await this.db
      .update(spaceMembers)
      .set({ permission })
      .where(eq(spaceMembers.spaceId, spaceId));
  }

  async removeMember(spaceId: string, nodeId: string): Promise<void> {
    await this.db
      .delete(spaceMembers)
      .where(eq(spaceMembers.spaceId, spaceId));
  }

  async markJoined(spaceId: string, nodeId: string): Promise<void> {
    await this.db
      .update(spaceMembers)
      .set({ joinedAt: Date.now() })
      .where(eq(spaceMembers.spaceId, spaceId));
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(collabSpaces).where(eq(collabSpaces.id, id));
  }
}
