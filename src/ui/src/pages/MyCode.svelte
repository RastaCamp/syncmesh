<script lang="ts">
  import { ipc } from '../lib/ipc.js';
  import { showToast } from '../lib/store.js';
  import { onMount } from 'svelte';

  interface CodeResponse {
    shortCode: string;
    uri: string;
    nodeId: string;
    nodeName: string;
    publicKey: string;
    qrDataUrl?: string;
  }

  let code: CodeResponse | null = $state(null);

  onMount(async () => {
    try {
      code = await ipc<CodeResponse>('GET', '/code');
    } catch { /* daemon offline */ }
  });

  function copy(text: string, label: string) {
    navigator.clipboard.writeText(text);
    showToast(`${label} copied`);
  }
</script>

<div class="page-header">
  <div class="page-title-block">
    <div class="page-eyebrow">Identity</div>
    <div class="page-title">My Code</div>
  </div>
</div>

{#if code}
  <div class="panel-row panel-row-2">
    <div class="panel">
      <div class="panel-head"><div class="panel-title">Share Codes</div></div>
      <div style="padding:24px;display:flex;flex-direction:column;gap:20px;">
        <!-- Short code -->
        <div>
          <div class="field-label" style="margin-bottom:8px;">Short Code</div>
          <div class="code-display">
            <span class="code-text">{code.shortCode}</span>
            <button class="btn-ghost" style="font-size:9px;padding:6px 12px;" onclick={() => copy(code!.shortCode, 'Short code')}>
              Copy
            </button>
          </div>
        </div>

        <!-- URI -->
        <div>
          <div class="field-label" style="margin-bottom:8px;">Full URI</div>
          <div class="code-display">
            <span class="code-text uri">{code.uri}</span>
            <button class="btn-ghost" style="font-size:9px;padding:6px 12px;" onclick={() => copy(code!.uri, 'URI')}>
              Copy
            </button>
          </div>
        </div>

        <!-- Node info -->
        <div style="border-top:1px solid var(--border);padding-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div>
            <div class="field-label" style="margin-bottom:4px;">Node Name</div>
            <div class="cell-mono">{code.nodeName}</div>
          </div>
          <div>
            <div class="field-label" style="margin-bottom:4px;">Node ID</div>
            <div class="cell-mono" style="font-size:10px;">{code.nodeId.slice(0,16)}...</div>
          </div>
        </div>

        <!-- Share via -->
        <div style="border-top:1px solid var(--border);padding-top:16px;">
          <div class="field-label" style="margin-bottom:8px;">Share Via</div>
          <div style="display:flex;gap:8px;">
            <button class="btn-ghost" style="font-size:9px;padding:7px 14px;"
              onclick={() => copy(`Add me on SyncMesh: ${code!.shortCode}`, 'Message')}>
              📋 Copy Message
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- QR Code panel -->
    <div class="panel">
      <div class="panel-head"><div class="panel-title">QR Code</div></div>
      <div style="padding:32px;display:flex;flex-direction:column;align-items:center;gap:16px;">
        {#if code.qrDataUrl}
          <img src={code.qrDataUrl} alt="QR Code" style="width:200px;height:200px;image-rendering:pixelated;">
        {:else}
          <div style="
            width:200px;height:200px;
            background:var(--bg2);
            border:1px solid var(--dim);
            display:flex;align-items:center;justify-content:center;
          ">
            <div style="font-family:var(--mono);font-size:9px;color:var(--dim)">QR unavailable</div>
          </div>
        {/if}
        <div style="font-family:var(--mono);font-size:9px;color:var(--dim);text-align:center;">
          Scan to add this node
        </div>
        <button class="btn-pk" style="font-size:9px;padding:8px 18px;"
          onclick={() => copy(code!.uri, 'URI')}>
          Copy URI
        </button>
      </div>
    </div>
  </div>
{:else}
  <div style="padding:60px;text-align:center;color:var(--dim);font-family:var(--mono);font-size:10px;">
    Daemon not connected — start with <span style="color:var(--pink)">syncmesh start</span>
  </div>
{/if}

<style>
  .code-display {
    display: flex; align-items: center; gap: 12px;
    background: var(--bg2); border: 1px solid var(--dim);
    padding: 10px 14px;
  }
  .code-text {
    font-family: var(--mono); font-size: 18px;
    color: var(--pink); letter-spacing: 0.15em;
    flex: 1;
  }
  .code-text.uri { font-size: 11px; color: var(--off); word-break: break-all; }
</style>
