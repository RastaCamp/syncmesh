<script lang="ts">
  import { nodes, showToast, refreshNodes, pendingTrustRequests } from '../lib/store.js';
  import { ipc } from '../lib/ipc.js';

  let onlineCount = $derived($nodes.filter(n => n.online).length);

  function timeAgo(ts?: number | null): string {
    if (!ts) return 'never';
    const diff = (Date.now() - ts) / 1000;
    if (diff < 10) return 'just now';
    if (diff < 60) return `${Math.floor(diff)}s ago`;
    if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
    return `${Math.floor(diff/3600)}h ago`;
  }

  async function trustNode(nodeId: string, name: string) {
    try {
      await ipc('POST', '/trust', { nodeId });
      showToast(`Trusted: ${name}`);
      pendingTrustRequests.update(r => r.filter(x => x.nodeId !== nodeId));
      await refreshNodes();
    } catch (err) { showToast(`${err}`, 'error'); }
  }

  async function rejectNode(nodeId: string) {
    pendingTrustRequests.update(r => r.filter(x => x.nodeId !== nodeId));
    await refreshNodes();
  }

  async function forgetNode(nodeId: string, name: string) {
    if (!confirm(`Remove ${name}?`)) return;
    try {
      await ipc('POST', '/forget', { nodeId });
      showToast(`Removed: ${name}`);
      await refreshNodes();
    } catch (err) { showToast(`${err}`, 'error'); }
  }
</script>

<div class="page-header">
  <div class="page-title-block">
    <div class="page-eyebrow">Network</div>
    <div class="page-title">Nodes</div>
  </div>
  <button class="btn-ghost" onclick={refreshNodes}>↺ Refresh</button>
</div>

<!-- Network Map -->
<div class="panel" style="margin-bottom:3px;">
  <div class="panel-head">
    <div class="panel-title">Network Map</div>
    <span style="font-family:var(--mono);font-size:9px;color:var(--dim)">UDP :7699 · WS :7702</span>
  </div>
  <div class="node-map">
    <svg width="600" height="180" viewBox="0 0 600 180" fill="none">
      <!-- This node center -->
      <circle cx="300" cy="90" r="36" fill="rgba(255,0,128,0.08)" stroke="rgba(255,0,128,0.5)" stroke-width="1.5"/>
      <circle cx="300" cy="90" r="8" fill="var(--pink)" style="filter:drop-shadow(0 0 8px var(--pink))"/>
      <text x="300" y="140" text-anchor="middle" font-family="'Share Tech Mono'" font-size="9" fill="rgba(255,0,128,0.8)">this node</text>
      <text x="300" y="152" text-anchor="middle" font-family="'Share Tech Mono'" font-size="7" fill="rgba(255,0,128,0.4)">THIS NODE</text>
      <circle cx="300" cy="90" r="56" stroke="rgba(255,0,128,0.1)" stroke-width="1" stroke-dasharray="3 4"/>

      {#each $nodes.slice(0, 4) as node, i}
        {@const angle = (i / Math.max($nodes.length, 1)) * Math.PI * 2 - Math.PI / 2}
        {@const cx = 300 + Math.cos(angle) * 180}
        {@const cy = 90 + Math.sin(angle) * 70}
        {@const color = node.isOwner ? 'rgba(176,96,255,0.5)' : node.online ? 'rgba(176,96,255,0.3)' : 'rgba(80,60,100,0.3)'}
        <line x1="300" y1="90" x2={cx} y2={cy}
          stroke={color} stroke-width="1.2"
          stroke-dasharray={node.online ? '' : '4 3'}/>
        <circle cx={cx} cy={cy} r="22" fill="rgba(109,31,168,0.12)" stroke={color} stroke-width="1.2"/>
        <circle cx={cx} cy={cy} r="5" fill={node.online ? 'var(--violet2)' : 'rgba(100,80,120,0.4)'}/>
        <text x={cx} y={cy + 36} text-anchor="middle" font-family="'Share Tech Mono'" font-size="8"
          fill={node.online ? 'rgba(176,96,255,0.7)' : 'rgba(100,80,120,0.5)'}>{node.name}</text>
        <text x={cx} y={cy + 47} text-anchor="middle" font-family="'Share Tech Mono'" font-size="7"
          fill={node.online ? 'rgba(176,96,255,0.35)' : 'rgba(80,60,100,0.3)'}>
          {node.isOwner ? 'OWNER' : 'TRUSTED'} · {node.online ? 'ONLINE' : 'OFFLINE'}
        </text>
      {/each}

      <!-- Relay indicator -->
      <line x1="300" y1="54" x2="300" y2="24" stroke="rgba(255,0,128,0.2)" stroke-width="1" stroke-dasharray="3 3"/>
      <rect x="240" y="6" width="120" height="18" rx="1" fill="rgba(255,0,128,0.06)" stroke="rgba(255,0,128,0.25)" stroke-width="1"/>
      <text x="300" y="19" text-anchor="middle" font-family="'Share Tech Mono'" font-size="7" fill="rgba(255,0,128,0.5)" letter-spacing="1">RELAY · rastacamp.com</text>

      <text x="10" y="178" font-family="'Share Tech Mono'" font-size="7" fill="rgba(176,96,255,0.4)">── direct WS</text>
      <text x="90" y="178" font-family="'Share Tech Mono'" font-size="7" fill="rgba(176,96,255,0.3)">╌╌ relay/WAN</text>
    </svg>
  </div>
</div>

<!-- All Nodes table -->
<div class="panel">
  <div class="panel-head">
    <div class="panel-title">All Nodes</div>
    <span style="font-family:var(--mono);font-size:9px;color:var(--muted)">{$nodes.length} known · {onlineCount} online</span>
  </div>
  <table class="data-table">
    <thead><tr><th>Node</th><th>Status</th><th>Trust</th><th>Address</th><th>Last Seen</th><th></th></tr></thead>
    <tbody>
      {#each $nodes as node}
        <tr>
          <td>
            <div class="cell-name">{node.name}</div>
            <div class="cell-sub">ed25519: {node.publicKey?.slice(0,8) ?? '—'}...</div>
          </td>
          <td>
            {#if node.online}
              <span class="badge badge-online"><span class="badge-dot"></span>Online</span>
            {:else}
              <span class="badge badge-offline">Offline</span>
            {/if}
          </td>
          <td>
            {#if node.isOwner}
              <span class="badge badge-owner">Owner</span>
            {:else if node.trusted}
              <span class="badge badge-trusted">Trusted</span>
            {:else}
              <span class="badge badge-idle">Unknown</span>
            {/if}
          </td>
          <td><span class="cell-mono">{node.lastIp ?? '—'}</span></td>
          <td><span class="cell-dim">{timeAgo(node.lastSeen)}</span></td>
          <td>
            <div class="row-actions">
              {#if node.online}
                <button class="row-btn row-btn-sync">Sync</button>
              {/if}
              {#if !node.trusted && !node.isOwner}
                <button class="row-btn row-btn-trust" onclick={() => trustNode(node.id, node.name)}>Trust</button>
              {/if}
              {#if !node.isOwner}
                <button class="row-btn row-btn-del" onclick={() => forgetNode(node.id, node.name)}>Remove</button>
              {/if}
            </div>
          </td>
        </tr>
      {/each}
      {#if $nodes.length === 0}
        <tr><td colspan="6" style="padding:20px 16px;color:var(--dim);font-family:var(--mono);font-size:10px;">No nodes discovered yet</td></tr>
      {/if}
    </tbody>
  </table>
</div>

<!-- Trust Request overlay cards -->
{#if $pendingTrustRequests.length > 0}
  <div style="position:fixed;bottom:80px;right:24px;display:flex;flex-direction:column;gap:10px;z-index:200;">
    {#each $pendingTrustRequests as req}
      <div style="
        background:var(--bg2);
        border:1px solid rgba(255,0,128,0.5);
        border-top:2px solid var(--pink);
        padding:16px 18px;
        min-width:280px;
        animation:slideIn 0.3s ease;
      ">
        <div style="font-family:var(--mono);font-size:8px;letter-spacing:0.18em;color:var(--pink);margin-bottom:6px;">
          TRUST REQUEST
        </div>
        <div style="font-family:var(--cond);font-size:16px;font-weight:700;letter-spacing:0.08em;margin-bottom:4px;">
          {req.name}
        </div>
        <div style="font-family:var(--mono);font-size:9px;color:var(--dim);margin-bottom:12px;word-break:break-all;">
          {req.nodeId.slice(0,24)}...
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn-pk" style="font-size:9px;padding:6px 14px;" onclick={() => trustNode(req.nodeId, req.name)}>
            Trust ✓
          </button>
          <button class="btn-ghost" style="font-size:9px;padding:6px 14px;" onclick={() => rejectNode(req.nodeId)}>
            Reject
          </button>
        </div>
      </div>
    {/each}
  </div>
{/if}

<style>
  .node-map {
    padding: 16px; display: flex;
    align-items: center; justify-content: center;
  }
</style>
