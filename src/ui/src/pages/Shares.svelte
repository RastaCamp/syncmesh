<script lang="ts">
  import { shares, nodes, showToast, refreshShares } from '../lib/store.js';
  import { ipc } from '../lib/ipc.js';

  let newPath = $state('');
  let newName = $state('');
  let newTarget = $state('all');

  async function addShare() {
    if (!newPath) { showToast('Enter a path', 'error'); return; }
    try {
      await ipc('POST', '/share', {
        localPath: newPath,
        name: newName || undefined,
        targets: newTarget !== 'all' ? [newTarget] : undefined,
      });
      newPath = ''; newName = ''; newTarget = 'all';
      showToast('Share created');
      await refreshShares();
    } catch (err) { showToast(`${err}`, 'error'); }
  }

  async function removeShare(shareId: string, name: string) {
    if (!confirm(`Remove share "${name}"?`)) return;
    try {
      await ipc('POST', '/unshare', { shareId });
      showToast(`Removed: ${name}`);
      await refreshShares();
    } catch (err) { showToast(`${err}`, 'error'); }
  }

  function syncBadgeClass(state?: string) {
    if (state === 'current') return 'badge-online';
    if (state === 'syncing') return 'badge-syncing';
    return 'badge-idle';
  }
</script>

<div class="page-header">
  <div class="page-title-block">
    <div class="page-eyebrow">Files</div>
    <div class="page-title">Shares</div>
  </div>
</div>

<!-- Add Share form -->
<div class="panel" style="margin-bottom:3px;">
  <div class="panel-head"><div class="panel-title">New Share</div></div>
  <div class="field-row" style="grid-template-columns:1fr 1fr 1fr;">
    <div class="field-group" style="grid-column:1/-1;">
      <label class="field-label">Local Path</label>
      <input class="field-input" type="text" placeholder="/Users/you/Documents/projects" bind:value={newPath}>
    </div>
    <div class="field-group">
      <label class="field-label">Share Name</label>
      <input class="field-input" type="text" placeholder="auto from folder name" bind:value={newName}>
    </div>
    <div class="field-group">
      <label class="field-label">Target Nodes</label>
      <select class="field-select" bind:value={newTarget}>
        <option value="all">All owner nodes (default)</option>
        {#each $nodes as node}
          <option value={node.id}>{node.name}</option>
        {/each}
      </select>
    </div>
  </div>
  <div class="form-actions">
    <button class="btn-pk" onclick={addShare}>+ Add Share</button>
    <button class="btn-ghost" onclick={() => { newPath=''; newName=''; newTarget='all'; }}>Cancel</button>
  </div>
</div>

<!-- Active Shares table -->
<div class="panel">
  <div class="panel-head">
    <div class="panel-title">Active Shares</div>
    <span style="font-family:var(--mono);font-size:9px;color:var(--muted)">{$shares.length} shares</span>
  </div>
  <table class="data-table">
    <thead><tr><th>Name</th><th>Type</th><th>Local Path</th><th>Targets</th><th>Last Sync</th><th>Status</th><th></th></tr></thead>
    <tbody>
      {#each $shares as share}
        <tr>
          <td><div class="cell-name">{share.name}</div></td>
          <td>
            <span class="badge {share.type === 'file' ? 'badge-file' : 'badge-folder'}">
              {share.type === 'file' ? 'File' : 'Folder'}
            </span>
          </td>
          <td><span class="cell-mono" style="font-size:10px">{share.localPath}</span></td>
          <td>
            <div style="display:flex;flex-wrap:wrap;gap:4px;">
              {#each share.targets as t}
                <span class="target-chip"><span class="chip-dot"></span>{t.nodeName ?? t.nodeId.slice(0,6)}</span>
              {/each}
            </div>
          </td>
          <td><span class="cell-dim">{share.lastSync ? new Date(share.lastSync).toLocaleTimeString() : 'never'}</span></td>
          <td><span class="badge {syncBadgeClass(share.syncState)}">{share.syncState ?? 'pending'}</span></td>
          <td>
            <div class="row-actions">
              <button class="row-btn row-btn-sync">Sync</button>
              <button class="row-btn row-btn-del" onclick={() => removeShare(share.id, share.name)}>Remove</button>
            </div>
          </td>
        </tr>
      {/each}
      {#if $shares.length === 0}
        <tr><td colspan="7" style="padding:20px 16px;color:var(--dim);font-family:var(--mono);font-size:10px;">No shares configured</td></tr>
      {/if}
    </tbody>
  </table>
</div>
