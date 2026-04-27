<script lang="ts">
  import { status, syncing, triggerSyncAll, currentPage } from '../lib/store.js';

  let nodeName = $derived($status?.nodeName ?? '...');
  let nodeId = $derived($status?.nodeId?.slice(0, 8) ?? '...');
  let peersOnline = $derived($status?.peersOnline ?? 0);
  let activeShares = $derived($status?.activeShares ?? 0);
  let syncStatus = $derived($syncing ? 'SYNCING' : 'IDLE');
</script>

<div class="topbar">
  <div class="topbar-logo">
    <svg class="logo-hex" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M12 2L22 7v10L12 22 2 17V7z"/>
    </svg>
    SYNCMESH
  </div>

  <div class="topbar-node">
    <div class="node-pulse"></div>
    <div>
      <div class="node-name">{nodeName}</div>
      <div class="node-id">{nodeId}...</div>
    </div>
  </div>

  <div class="topbar-right">
    <div class="topbar-stat">PEERS &nbsp;<span class="val pink">{peersOnline}</span></div>
    <div class="topbar-stat">SHARES &nbsp;<span class="val violet">{activeShares}</span></div>
    <div class="topbar-stat">STATUS &nbsp;<span class="val" class:green={!$syncing} class:pink={$syncing}>{syncStatus}</span></div>
    <button class="sync-btn" class:syncing={$syncing} onclick={triggerSyncAll}>
      ↺ &nbsp;{$syncing ? 'SYNCING...' : 'SYNC ALL'}
    </button>
  </div>
</div>

<style>
  .topbar {
    height: 48px;
    background: var(--bg1);
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    padding: 0 16px;
    flex-shrink: 0;
    position: relative;
    z-index: 50;
  }
  .topbar-logo {
    font-family: var(--cond);
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.2em;
    color: var(--white);
    display: flex;
    align-items: center;
    gap: 8px;
    padding-right: 20px;
    border-right: 1px solid var(--border);
  }
  .logo-hex { color: var(--pink); filter: drop-shadow(0 0 4px var(--pink)); }
  .topbar-node {
    display: flex; align-items: center; gap: 8px;
    padding: 0 20px;
    border-right: 1px solid var(--border);
  }
  .node-pulse {
    width: 6px; height: 6px; border-radius: 50%;
    background: var(--pink); box-shadow: 0 0 8px var(--pink);
    animation: pulse 2s ease-in-out infinite;
  }
  .node-name { font-family: var(--mono); font-size: 11px; color: var(--white); }
  .node-id   { font-family: var(--mono); font-size: 9px; color: var(--muted); }
  .topbar-right { margin-left: auto; display: flex; align-items: center; gap: 16px; }
  .topbar-stat {
    display: flex; align-items: center; gap: 6px;
    font-family: var(--mono); font-size: 10px; color: var(--muted);
    padding: 0 14px; border-left: 1px solid var(--border);
  }
  .topbar-stat .val { color: var(--white); font-size: 12px; }
  .topbar-stat .val.pink { color: var(--pink); }
  .topbar-stat .val.violet { color: var(--violet2); }
  .topbar-stat .val.green { color: var(--green); }
  .sync-btn {
    background: var(--pink3);
    border: 1px solid var(--border-pk);
    color: var(--pink);
    font-family: var(--mono); font-size: 10px;
    letter-spacing: 0.15em; text-transform: uppercase;
    padding: 7px 16px; cursor: pointer; transition: all 0.2s;
    box-shadow: 0 0 10px rgba(255,0,128,0.1);
  }
  .sync-btn:hover { background: rgba(255,0,128,0.25); box-shadow: 0 0 20px rgba(255,0,128,0.3); }
  .sync-btn.syncing { animation: syncPulse 1s ease-in-out infinite; }
</style>
