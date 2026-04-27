import { readdirSync, statSync, readFileSync, existsSync } from 'fs';
import { join, relative } from 'path';
import { hashFile } from '../crypto/identity.ts';
import type { Manifest, ManifestFile } from '../shared/types.ts';

export class ManifestBuilder {
  build(
    resourceId: string,
    resourceName: string,
    resourceType: 'share' | 'space',
    localPath: string,
  ): Manifest {
    if (!existsSync(localPath)) {
      return {
        resourceId,
        resourceName,
        resourceType,
        generatedAt: Date.now(),
        files: [],
      };
    }

    const files = this.walkDir(localPath, localPath);
    return {
      resourceId,
      resourceName,
      resourceType,
      generatedAt: Date.now(),
      files,
    };
  }

  private walkDir(rootPath: string, currentPath: string): ManifestFile[] {
    const result: ManifestFile[] = [];
    let entries: string[];
    try {
      entries = readdirSync(currentPath);
    } catch {
      return result;
    }

    for (const entry of entries) {
      // Skip hidden files and directories
      if (entry.startsWith('.')) continue;

      const fullPath = join(currentPath, entry);
      let stat;
      try {
        stat = statSync(fullPath);
      } catch {
        continue;
      }

      // Skip symlinks
      if (stat.isSymbolicLink()) continue;

      if (stat.isDirectory()) {
        result.push(...this.walkDir(rootPath, fullPath));
      } else if (stat.isFile()) {
        try {
          const data = readFileSync(fullPath);
          const hash = hashFile(data);
          const relativePath = relative(rootPath, fullPath).replace(/\\/g, '/');
          result.push({
            relativePath,
            size: stat.size,
            modifiedAt: stat.mtimeMs,
            hash,
          });
        } catch {
          // Skip files we can't read
        }
      }
    }

    return result;
  }
}
