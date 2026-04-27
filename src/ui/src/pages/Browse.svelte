<script lang="ts">
  import { ipc } from '../lib/ipc.js';
  import { showToast } from '../lib/store.js';
  import { onMount } from 'svelte';

  interface FileNode {
    name: string;
    path: string;
    size: number;
    sha256?: string;
    modified?: number;
    isDir: boolean;
    children?: FileNode[];
    source?: string;
  }

  let tree: FileNode[] = $state([]);
  let selected: FileNode | null = $state(null);
  let expanded = $state(new Set<string>());

  onMount(async () => {
    try {
      tree = await ipc<FileNode[]>('GET', '/browse');
    } catch { /* daemon offline */ }
  });

  function toggle(path: string) {
    if (expanded.has(path)) expanded.delete(path);
    else expanded.add(path);
    expanded = new Set(expanded);
  }

  function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)}GB`;
  }

  function timeAgo(ts?: number): string {
    if (!ts) return '—';
    const diff = (Date.now() - ts) / 1000;
    if (diff < 60) return 'now';
    if (diff < 86400) return `${Math.floor(diff/3600)}h`;
    return `${Math.floor(diff/86400)}d`;
  }
</script>

<div class="page-header">
  <div class="page-title-block">
    <div class="page-eyebrow">~/syncs</div>
    <div class="page-title">Browse</div>
  </div>
</div>

<div class="panel-row panel-row-2">
  <!-- File Tree -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">File Tree</div></div>
    <div class="file-tree">
      {#each tree as node}
        <div class="file-node dir" onclick={() => toggle(node.path)}>
          <svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>
          </svg>
          {node.name}/
          <span class="file-size">{formatSize(node.size)}</span>
        </div>
        {#if expanded.has(node.path) && node.children}
          {#each node.children as child}
            {#if child.isDir}
              <div class="file-node dir indent-1" onclick={() => toggle(child.path)}>
                <svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>
                </svg>
                {child.name}/
                <span class="file-size">{formatSize(child.size)}</span>
              </div>
              {#if expanded.has(child.path) && child.children}
                {#each child.children as f}
                  <div class="file-node indent-2" onclick={() => selected = f}>
                    <svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                    </svg>
                    {f.name}
                    <span class="file-size">{formatSize(f.size)}</span>
                    <span class="file-date">{timeAgo(f.modified)}</span>
                  </div>
                {/each}
              {/if}
            {:else}
              <div class="file-node indent-1" onclick={() => selected = child}>
                <svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                </svg>
                {child.name}
                <span class="file-size">{formatSize(child.size)}</span>
                <span class="file-date">{timeAgo(child.modified)}</span>
              </div>
            {/if}
          {/each}
        {/if}
      {/each}
      {#if tree.length === 0}
        <div style="padding:20px 16px;color:var(--dim);font-family:var(--mono);font-size:10px;">No synced files yet</div>
      {/if}
    </div>
  </div>

  <!-- File Detail -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">File Detail</div></div>
    {#if selected}
      <div style="padding:20px;display:flex;flex-direction:column;gap:14px;">
        <div>
          <div class="field-label" style="margin-bottom:6px;">Selected File</div>
          <div style="font-family:var(--mono);font-size:12px;color:var(--pink)">{selected.name}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div>
            <div class="field-label" style="margin-bottom:4px;">Source</div>
            <div class="cell-mono">{selected.source ?? '—'}</div>
          </div>
          <div>
            <div class="field-label" style="margin-bottom:4px;">Size</div>
            <div class="cell-mono">{formatSize(selected.size)}</div>
          </div>
          <div>
            <div class="field-label" style="margin-bottom:4px;">Modified</div>
            <div class="cell-mono">{selected.modified ? new Date(selected.modified).toLocaleString() : '—'}</div>
          </div>
          <div>
            <div class="field-label" style="margin-bottom:4px;">SHA-256</div>
            <div class="cell-mono" style="font-size:9px;color:var(--dim)">{selected.sha256?.slice(0,12) ?? '—'}...</div>
          </div>
        </div>
        <div style="border-top:1px solid var(--border);padding-top:14px;">
          <div class="field-label" style="margin-bottom:8px;">Sync State</div>
          <div class="progress-wrap">
            <div class="progress-label"><span>this file</span><strong>current</strong></div>
            <div class="progress-track"><div class="progress-fill fill-pink" style="width:100%"></div></div>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-top:4px;">
          <button class="btn-pk" style="font-size:9px;padding:7px 14px;"
            onclick={() => { navigator.clipboard.writeText(selected!.path); showToast('Path copied'); }}>
            Copy Path
          </button>
        </div>
      </div>
    {:else}
      <div style="padding:40px 20px;color:var(--dim);font-family:var(--mono);font-size:10px;text-align:center;">
        Select a file from the tree
      </div>
    {/if}
  </div>
</div>
