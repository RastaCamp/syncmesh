import chokidar from 'chokidar';
import { join } from 'path';
import type { ShareInfo, SpaceInfo } from '../shared/types.ts';
import type { SyncEngine } from '../sync/SyncEngine.ts';
import { log } from './logger.ts';

export class Watcher {
  private watcher: chokidar.FSWatcher | null = null;
  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private shares: ShareInfo[] = [];
  private spaces: SpaceInfo[] = [];
  private watchDebounce: number;
  private syncsExtDir: string;

  constructor(
    private syncEngine: SyncEngine,
    watchDebounce: number = 2000,
    syncsExtDir: string = '',
  ) {
    this.watchDebounce = watchDebounce;
    this.syncsExtDir = syncsExtDir;
  }

  setShares(shares: ShareInfo[]): void {
    this.shares = shares;
  }

  setSpaces(spaces: SpaceInfo[]): void {
    this.spaces = spaces;
  }

  start(): void {
    const paths: string[] = [];

    for (const share of this.shares) {
      paths.push(share.localPath);
    }
    if (this.syncsExtDir) {
      paths.push(this.syncsExtDir);
    }

    if (paths.length === 0) {
      log.debug('Watcher: no paths to watch');
      return;
    }

    this.watcher = chokidar.watch(paths, {
      persistent: true,
      ignoreInitial: true,
      followSymlinks: false, // skip symlinks per spec decision
      ignored: /(^|[/\\])\../, // skip hidden files
    });

    this.watcher.on('add', path => this.handleChange(path));
    this.watcher.on('change', path => this.handleChange(path));
    this.watcher.on('unlink', path => this.handleChange(path));
    this.watcher.on('error', err => log.error(`Watcher: error: ${err}`));

    log.info(`Watcher: watching ${paths.length} path(s)`);
  }

  addShare(share: ShareInfo): void {
    this.shares.push(share);
    if (this.watcher) {
      this.watcher.add(share.localPath);
    }
  }

  removeShare(shareId: string): void {
    const share = this.shares.find(s => s.id === shareId);
    if (share && this.watcher) {
      this.watcher.unwatch(share.localPath);
    }
    this.shares = this.shares.filter(s => s.id !== shareId);
  }

  private handleChange(filePath: string): void {
    const resource = this.resolveResource(filePath);
    if (!resource) return;

    const existing = this.debounceTimers.get(resource.id);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.debounceTimers.delete(resource.id);
      log.debug(`Watcher: change detected in ${resource.type} ${resource.id}`);
      void this.syncEngine.triggerSync(resource.id, resource.type as 'share' | 'space');
    }, this.watchDebounce);

    this.debounceTimers.set(resource.id, timer);
  }

  private resolveResource(filePath: string): { id: string; type: string } | null {
    for (const share of this.shares) {
      if (filePath.startsWith(share.localPath)) {
        return { id: share.id, type: 'share' };
      }
    }
    for (const space of this.spaces) {
      if (filePath.startsWith(space.localPath)) {
        return { id: space.id, type: 'space' };
      }
    }
    return null;
  }

  stop(): void {
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
    void this.watcher?.close();
    log.info('Watcher: stopped');
  }
}
