<script lang="ts">
  import { status, showToast } from '../lib/store.js';
  import { ipc } from '../lib/ipc.js';

  // Local editable copies
  let nodeName = $state('');
  let relayUrl = $state('');
  let relayEnabled = $state(true);
  let lanDiscovery = $state(true);
  let peerPort = $state(7702);
  let ipcPort = $state(7700);
  let uiPort = $state(7701);
  let watchMode = $state(true);
  let watchDebounce = $state(2000);
  let chunkSize = $state(65536);
  let logLevel = $state('info');

  // Sync from daemon status
  $effect(() => {
    if ($status) {
      nodeName = $status.nodeName;
    }
  });

  // Load all config
  async function loadConfig() {
    try {
      const all = await ipc<Record<string, string>>('GET', '/config');
      relayUrl = all['relay'] ?? 'https://syncmesh.rastacamp.com';
      relayEnabled = all['relayEnabled'] !== 'false';
      lanDiscovery = all['lanDiscovery'] !== 'false';
      peerPort = Number(all['peerPort'] ?? 7702);
      ipcPort = Number(all['ipcPort'] ?? 7700);
      uiPort = Number(all['uiPort'] ?? 7701);
      watchMode = all['watchMode'] !== 'false';
      watchDebounce = Number(all['watchDebounce'] ?? 2000);
      chunkSize = Number(all['chunkSize'] ?? 65536);
      logLevel = all['logLevel'] ?? 'info';
    } catch { /* daemon offline */ }
  }

  loadConfig();

  async function saveSettings() {
    try {
      const entries: [string, string][] = [
        ['name', nodeName],
        ['relay', relayUrl],
        ['relayEnabled', String(relayEnabled)],
        ['lanDiscovery', String(lanDiscovery)],
        ['peerPort', String(peerPort)],
        ['ipcPort', String(ipcPort)],
        ['uiPort', String(uiPort)],
        ['watchMode', String(watchMode)],
        ['watchDebounce', String(watchDebounce)],
        ['chunkSize', String(chunkSize)],
        ['logLevel', logLevel],
      ];
      for (const [key, value] of entries) {
        await ipc('POST', `/config/${key}`, { value });
      }
      showToast('Settings saved — restart daemon for port/name changes');
    } catch (err) { showToast(`${err}`, 'error'); }
  }
</script>

<div class="page-header">
  <div class="page-title-block">
    <div class="page-eyebrow">System</div>
    <div class="page-title">Settings</div>
  </div>
  <button class="btn-pk" onclick={saveSettings}>Save Changes</button>
</div>

<div class="panel-row panel-row-2">
  <!-- Node Identity -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">Node Identity</div></div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Node Name</div>
        <div class="setting-desc">Human-readable name for this machine</div>
      </div>
      <input class="setting-val" type="text" bind:value={nodeName}>
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Node ID</div>
        <div class="setting-desc">Permanent UUID — do not edit</div>
      </div>
      <div class="setting-val" style="color:var(--dim);font-size:10px;cursor:default">{$status?.nodeId ?? '—'}</div>
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Public Key</div>
        <div class="setting-desc">Ed25519 — share with peers</div>
      </div>
      <div class="setting-val" style="color:var(--dim);font-size:10px;cursor:default">{$status?.publicKey?.slice(0,16) ?? '—'}...</div>
    </div>
  </div>

  <!-- Relay & Discovery -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">Relay & Discovery</div></div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Relay URL</div>
        <div class="setting-desc">Internet discovery server</div>
      </div>
      <input class="setting-val" type="text" bind:value={relayUrl}>
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Relay Registration</div>
        <div class="setting-desc">Register this node with relay on startup</div>
      </div>
      <div class="toggle" class:on={relayEnabled} onclick={() => relayEnabled = !relayEnabled}></div>
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">LAN Discovery</div>
        <div class="setting-desc">UDP broadcast on local network</div>
      </div>
      <div class="toggle" class:on={lanDiscovery} onclick={() => lanDiscovery = !lanDiscovery}></div>
    </div>
  </div>

  <!-- Ports -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">Ports</div></div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Peer Port</div>
        <div class="setting-desc">Inbound WebSocket :7702</div>
      </div>
      <input class="setting-val" type="text" bind:value={peerPort} style="min-width:80px;max-width:80px;">
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">IPC Port</div>
        <div class="setting-desc">CLI/UI commands :7700</div>
      </div>
      <input class="setting-val" type="text" bind:value={ipcPort} style="min-width:80px;max-width:80px;">
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">UI Port</div>
        <div class="setting-desc">Web dashboard :7701</div>
      </div>
      <input class="setting-val" type="text" bind:value={uiPort} style="min-width:80px;max-width:80px;">
    </div>
  </div>

  <!-- Sync Behavior -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">Sync Behavior</div></div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Watch Mode</div>
        <div class="setting-desc">Auto-sync on file change (chokidar)</div>
      </div>
      <div class="toggle" class:on={watchMode} onclick={() => watchMode = !watchMode}></div>
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Watch Debounce</div>
        <div class="setting-desc">Delay before triggering sync (ms)</div>
      </div>
      <input class="setting-val" type="text" bind:value={watchDebounce} style="min-width:80px;max-width:80px;">
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Chunk Size</div>
        <div class="setting-desc">Transfer chunk size in bytes</div>
      </div>
      <input class="setting-val" type="text" bind:value={chunkSize} style="min-width:80px;max-width:80px;">
    </div>
    <div class="setting-row">
      <div class="setting-label">
        <div class="setting-name">Log Level</div>
        <div class="setting-desc">Daemon output verbosity</div>
      </div>
      <select class="field-select" bind:value={logLevel} style="min-width:100px;max-width:120px;">
        <option>info</option>
        <option>debug</option>
        <option>warn</option>
        <option>error</option>
      </select>
    </div>
  </div>
</div>
