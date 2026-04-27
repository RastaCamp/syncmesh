import { eq } from 'drizzle-orm';
import type { DB } from '../index.ts';
import { config, relayConfig } from '../schema.ts';
import type { RelayConfig } from '../../shared/types.ts';
import { randomUUID } from 'crypto';

// Default config values per spec §18
const DEFAULTS: Record<string, string> = {
  relay: 'https://syncmesh.rastacamp.com',
  name: process.env['HOSTNAME'] ?? 'syncmesh-node',
  peerPort: '7702',
  ipcPort: '7700',
  uiPort: '7701',
  chunkSize: '65536',
  watchDebounce: '2000',
  heartbeatInterval: '120000',
  discoveryInterval: '15000',
  watchMode: 'true',
  logLevel: process.env['SYNCMESH_LOG'] ?? 'info',
  pingInterval: '30000',
  reconnectBase: '5000',
};

export class ConfigRepository {
  constructor(private db: DB) {}

  async get(key: string): Promise<string> {
    const rows = await this.db.select().from(config).where(eq(config.key, key)).limit(1);
    return rows[0]?.value ?? DEFAULTS[key] ?? '';
  }

  async getNumber(key: string): Promise<number> {
    return parseInt(await this.get(key), 10);
  }

  async getBool(key: string): Promise<boolean> {
    return (await this.get(key)) === 'true';
  }

  async set(key: string, value: string): Promise<void> {
    const existing = await this.db.select().from(config).where(eq(config.key, key)).limit(1);
    if (existing.length > 0) {
      await this.db.update(config).set({ value }).where(eq(config.key, key));
    } else {
      await this.db.insert(config).values({ key, value });
    }
  }

  async getAll(): Promise<Record<string, string>> {
    const rows = await this.db.select().from(config);
    const result = { ...DEFAULTS };
    for (const row of rows) {
      result[row.key] = row.value;
    }
    return result;
  }

  // ─── Relay Config ───────────────────────────────────────────────────────────

  async getRelayConfigs(): Promise<RelayConfig[]> {
    const rows = await this.db.select().from(relayConfig);
    return rows.map(r => ({
      id: r.id,
      url: r.url,
      label: r.label,
      isPrimary: r.isPrimary,
      inviteCode: r.inviteCode,
      joinedAt: r.joinedAt,
    }));
  }

  async getPrimaryRelay(): Promise<RelayConfig | null> {
    const rows = await this.db
      .select()
      .from(relayConfig)
      .where(eq(relayConfig.isPrimary, true))
      .limit(1);
    if (!rows[0]) return null;
    return {
      id: rows[0].id,
      url: rows[0].url,
      label: rows[0].label,
      isPrimary: rows[0].isPrimary,
      inviteCode: rows[0].inviteCode,
      joinedAt: rows[0].joinedAt,
    };
  }

  async addRelay(data: {
    url: string;
    label: string;
    isPrimary?: boolean;
    inviteCode?: string;
  }): Promise<RelayConfig> {
    const id = randomUUID();
    const now = Date.now();
    await this.db.insert(relayConfig).values({
      id,
      url: data.url,
      label: data.label,
      isPrimary: data.isPrimary ?? false,
      inviteCode: data.inviteCode ?? null,
      joinedAt: now,
    });
    return { id, url: data.url, label: data.label, isPrimary: data.isPrimary ?? false, inviteCode: data.inviteCode ?? null, joinedAt: now };
  }

  async removeRelay(id: string): Promise<void> {
    await this.db.delete(relayConfig).where(eq(relayConfig.id, id));
  }
}
