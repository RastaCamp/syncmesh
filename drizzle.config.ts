import { defineConfig } from 'drizzle-kit';
import { homedir } from 'os';
import { join } from 'path';

const configDir = process.env['SYNCMESH_CONFIG_DIR'] ?? join(homedir(), '.syncmesh');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'sqlite',
  dbCredentials: {
    url: join(configDir, 'data.db'),
  },
});
