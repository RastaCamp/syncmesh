import type { ManifestFile, Permission, ResourceType } from '../shared/types.ts';

export interface ISyncResource {
  resourceId: string;
  resourceName: string;
  resourceType: ResourceType;
  localPath: string;
  direction: 'push' | 'pull' | 'bidirectional';
  getTargetNodeIds(): string[];
  canNodeWrite(nodeId: string): boolean;
}

export function diffManifests(
  remote: ManifestFile[],
  local: ManifestFile[],
): ManifestFile[] {
  const localMap = new Map(local.map(f => [f.relativePath, f]));
  const needed: ManifestFile[] = [];
  for (const remoteFile of remote) {
    const localFile = localMap.get(remoteFile.relativePath);
    if (!localFile || localFile.hash !== remoteFile.hash) {
      needed.push(remoteFile);
    }
  }
  return needed;
}
