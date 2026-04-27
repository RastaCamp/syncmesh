<script lang="ts">
  import { status, nodes, shares, activity, syncing } from '../lib/store.js';
  import { onMount } from 'svelte';

  // Sparklines: each peer gets an array of heights
  let sparks: Record<string, number[]> = {};
  function buildSpark() {
    return Array.from({ length: 14 }, () => Math.floor(Math.random() * 20) + 3);
  }

  $effect(() => {
    for (const n of $nodes) {
      if (!sparks[n.id]) sparks[n.id] = buildSpark();
    }
  });

  onMount(() => {
    const t = setInterval(() => {
      for (const id in sparks) {
        sparks[id] = sparks[id].map(() => Math.floor(Math.random() * 20) + 3);
      }
    }, 1800);
    return () => clearInterval(t);
  });

  let peersOnline = $derived($status?.peersOnline ?? 0);
  let peerTotal = $derived($nodes.length);
  let ownerCount = $derived($nodes.filter(n => n.isOwner).length);
  let trustedCount = $derived($nodes.filter(n => n.trusted && !n.isOwner).length);
  let shareCount = $derived($shares.length);
  let folderCount = $derived($shares.filter(s => s.type === 'folder').length);
  let fileCount = $derived($shares.filter(s => s.type === 'file').length);

  function timeAgo(ts?: number | null): string {
    if (!ts) return 'never';
    const diff = (Date.now() - ts) / 1000;
    if (diff < 10) return 'just now';
    if (diff < 60) return `${Math.floor(diff)}s ago`;
    if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
    return `${Math.floor(diff/3600)}h ago`;
  }

  function dotClass(kind: string) {
    if (kind === 'sync') return 'dot-sync';
    if (kind === 'connect') return 'dot-connect';
    if (kind === 'discover') return 'dot-discover';
    if (kind === 'warn') return 'dot-warn';
    return 'dot-error';
  }
</script>

<div class="page-header">
  <div class="page-title-block">
    <div class="page-eyebrow">Overview</div>
    <div class="page-title">Dashboard</div>
  </div>
  <div style="font-family:var(--mono);font-size:9px;color:var(--dim)">
    {$status ? 'running' : 'connecting...'}
  </div>
</div>

<!-- Stats -->
<div class="stat-row">
  <div class="stat-card">
    <div class="stat-label">Peers Online</div>
    <div class="stat-value pink">{peersOnline}<span class="unit">/{peerTotal}</span></div>
    <div class="stat-sub">{ownerCount} owner · {trustedCount} trusted</div>
  </div>
  <div class="stat-card">
    <div class="stat-label">Active Shares</div>
    <div class="stat-value violet">{shareCount}</div>
    <div class="stat-sub">{folderCount} folder · {fileCount} file</div>
  </div>
  <div class="stat-card">
    <div class="stat-label">Sync Status</div>
    <div class="stat-value" class:green={!$syncing} class:pink={$syncing}>
      {$syncing ? 'SYNCING' : 'IDLE'}
    </div>
    <div class="stat-sub">{$syncing ? 'in progress' : 'all peers current'}</div>
  </div>
  <div class="stat-card">
    <div class="stat-label">Node</div>
    <div class="stat-value" style="font-size:18px;padding-top:8px;">{$status?.nodeName ?? '—'}</div>
    <div class="stat-sub">{$status?.nodeId?.slice(0,8) ?? '—'}...</div>
  </div>
</div>

<div class="panel-row panel-row-3" style="margin-bottom:3px;">
  <!-- Connected Peers table -->
  <div class="panel">
    <div class="panel-head">
      <div class="panel-title">Connected Peers</div>
    </div>
    <table class="data-table">
      <thead><tr><th>Node</th><th>Trust</th><th>Last Seen</th><th>Activity</th><th></th></tr></thead>
      <tbody>
        {#each $nodes.filter(n => n.online) as node}
          <tr>
            <td>
              <div class="cell-name">{node.name}</div>
              <div class="cell-sub">{node.lastIp ?? '—'}:7702</div>
            </td>
            <td>
              {#if node.isOwner}
                <span class="badge badge-owner"><span class="badge-dot"></span>Owner</span>
              {:else}
                <span class="badge badge-trusted"><span class="badge-dot"></span>Trusted</span>
              {/if}
            </td>
            <td><span class="cell-mono">{timeAgo(node.lastSeen)}</span></td>
            <td>
              <div class="sparkline">
                {#each (sparks[node.id] ?? buildSpark()) as h}
                  <div class="spark-bar" style="height:{h}px;opacity:{0.3 + h/30}"></div>
                {/each}
              </div>
            </td>
            <td><div class="row-actions"><button class="row-btn row-btn-sync">Sync</button></div></td>
          </tr>
        {/each}
        {#if $nodes.filter(n => n.online).length === 0}
          <tr><td colspan="5" style="padding:20px 16px;color:var(--dim);font-family:var(--mono);font-size:10px;">No peers online</td></tr>
        {/if}
      </tbody>
    </table>
  </div>

  <!-- Activity feed -->
  <div class="panel">
    <div class="panel-head">
      <div class="panel-title">Activity</div>
      <span style="font-family:var(--mono);font-size:9px;color:var(--dim)">LIVE</span>
    </div>
    <div>
      {#each $activity.slice(0, 8) as item}
        <div class="activity-item">
          <div class="activity-dot {dotClass(item.kind)}"></div>
          <div class="activity-text">
            <div class="activity-main">{item.message}</div>
            <div class="activity-time">{timeAgo(item.ts)}{item.detail ? ' · ' + item.detail : ''}</div>
          </div>
        </div>
      {/each}
      {#if $activity.length === 0}
        <div style="padding:20px 16px;color:var(--dim);font-family:var(--mono);font-size:10px;">No activity yet</div>
      {/if}
    </div>
  </div>
</div>

<!-- Share sync status -->
<div class="panel">
  <div class="panel-head">
    <div class="panel-title">Share Sync Status</div>
  </div>
  <div style="padding:16px;display:flex;flex-direction:column;gap:12px;">
    {#each $shares as share}
      <div class="progress-wrap">
        <div class="progress-label">
          <span>{share.name}</span>
          <strong>{share.syncState ?? 'pending'} · {share.targets.length} peer{share.targets.length !== 1 ? 's' : ''}</strong>
        </div>
        <div class="progress-track">
          <div class="progress-fill fill-pink" style="width:{share.syncState === 'current' ? 100 : share.syncState === 'syncing' ? 60 : 0}%"></div>
        </div>
      </div>
    {/each}
    {#if $shares.length === 0}
      <div style="color:var(--dim);font-family:var(--mono);font-size:10px;">No shares configured</div>
    {/if}
  </div>
</div>
