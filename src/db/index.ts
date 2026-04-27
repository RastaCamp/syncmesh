import { Database } from 'bun:sqlite';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { sql } from 'drizzle-orm';
import { mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import * as schema from './schema.ts';

export type DB = BunSQLiteDatabase<typeof schema>;

let _db: DB | null = null;

export function getConfigDir(): string {
  return process.env['SYNCMESH_CONFIG_DIR'] ?? join(homedir(), '.syncmesh');
}

export function getDb(): DB {
  if (!_db) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return _db;
}

export function initDb(configDir?: string): DB {
  const dir = configDir ?? getConfigDir();
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  const dbPath = join(dir, 'data.db');
  const sqlite = new Database(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  _db = drizzle(sqlite, { schema });
  migrateDb(_db);
  return _db;
}

function migrateDb(db: DB): void {
  const sqlite = (db as unknown as { session: { db: Database } }).session?.db;
  // Use raw SQL for table creation to avoid drizzle-kit dependency at runtime
  const rawDb = (db as unknown as { _: { client: Database } })._.client as Database;
  rawDb.exec(`
    CREATE TABLE IF NOT EXISTS identity (
      id TEXT PRIMARY KEY DEFAULT 'local',
      node_id TEXT NOT NULL,
      node_name TEXT NOT NULL,
      owner_key_hash TEXT NOT NULL,
      public_key TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS nodes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_key_hash TEXT NOT NULL,
      public_key TEXT NOT NULL,
      last_seen INTEGER,
      last_ip TEXT,
      port INTEGER NOT NULL DEFAULT 7702,
      trusted INTEGER NOT NULL DEFAULT 0,
      relay_known INTEGER NOT NULL DEFAULT 0,
      relay_url TEXT
    );

    CREATE TABLE IF NOT EXISTS shares (
      id TEXT PRIMARY KEY,
      local_path TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS share_targets (
      id TEXT PRIMARY KEY,
      share_id TEXT NOT NULL REFERENCES shares(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collab_spaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      local_path TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS space_members (
      id TEXT PRIMARY KEY,
      space_id TEXT NOT NULL REFERENCES collab_spaces(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      permission TEXT NOT NULL DEFAULT 'write',
      invited_at INTEGER NOT NULL,
      joined_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS sync_state (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      node_id TEXT NOT NULL,
      last_sync_at INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      direction TEXT NOT NULL,
      bytes_transferred INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );

    CREATE TABLE IF NOT EXISTS file_manifest (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      size INTEGER NOT NULL,
      modified_at INTEGER NOT NULL,
      hash TEXT NOT NULL,
      last_edited_by TEXT,
      synced_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS relay_config (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      label TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      invite_code TEXT,
      joined_at INTEGER NOT NULL
    );
  `);
}

export { schema };
