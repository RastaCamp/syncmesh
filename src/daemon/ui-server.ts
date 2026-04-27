import { join } from 'path';
import { existsSync } from 'fs';
import { log } from './logger.ts';

export class UiServer {
  private server: ReturnType<typeof Bun.serve> | null = null;
  private distPath: string;

  constructor(
    private port: number = 7701,
    uiDistPath?: string,
  ) {
    // Default to built UI dist relative to this file
    this.distPath = uiDistPath ?? join(import.meta.dir, '../../src/ui/dist');
  }

  start(): void {
    const self = this;

    this.server = Bun.serve({
      port: this.port,
      hostname: '127.0.0.1',
      async fetch(req) {
        const url = new URL(req.url);
        let filePath = join(self.distPath, url.pathname === '/' ? 'index.html' : url.pathname);

        if (!existsSync(filePath)) {
          // SPA fallback
          filePath = join(self.distPath, 'index.html');
        }

        if (!existsSync(filePath)) {
          return new Response('UI not built. Run: bun run ui:build', { status: 404 });
        }

        const file = Bun.file(filePath);
        return new Response(file);
      },
    });

    log.info(`UI server: listening on http://127.0.0.1:${this.port}`);
  }

  stop(): void {
    this.server?.stop();
    log.info('UI server: stopped');
  }
}
