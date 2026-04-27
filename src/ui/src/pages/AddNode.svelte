<script lang="ts">
  import { ipc } from '../lib/ipc.js';
  import { showToast, refreshNodes, currentPage } from '../lib/store.js';

  let step = $state(1);
  let code = $state('');
  let lookupResult: { nodeId: string; name: string; ip: string } | null = $state(null);
  let lookupError = $state('');
  let requestSent = $state(false);

  async function lookupCode() {
    lookupError = '';
    lookupResult = null;
    if (!code.trim()) { lookupError = 'Enter a code'; return; }
    try {
      lookupResult = await ipc<typeof lookupResult>('POST', '/lookup', { code: code.trim() });
      step = 2;
    } catch (err) {
      lookupError = `${err}`;
    }
  }

  async function sendRequest() {
    if (!lookupResult) return;
    try {
      await ipc('POST', '/connect', { nodeId: lookupResult.nodeId, code: code.trim() });
      step = 3;
    } catch (err) {
      showToast(`${err}`, 'error');
    }
  }

  async function done() {
    await refreshNodes();
    currentPage.set('nodes');
  }

  const steps = ['Paste Code', 'Verify Node', 'Send Request', 'Await Approval'];
</script>

<div class="page-header">
  <div class="page-title-block">
    <div class="page-eyebrow">Network</div>
    <div class="page-title">Add Node</div>
  </div>
</div>

<div class="panel-row panel-row-2">
  <!-- Left: step flow -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">Connect a Node</div></div>
    <div style="padding:24px;">

      <!-- Step indicators -->
      <div class="steps">
        {#each steps as label, i}
          <div class="step-row">
            <div class="step-num-col">
              <div class="step-circle" class:active={step === i+1} class:done={step > i+1}>
                {step > i+1 ? '✓' : i+1}
              </div>
              {#if i < steps.length - 1}
                <div class="step-line"></div>
              {/if}
            </div>
            <div class="step-body">
              <div class="step-title">{label}</div>
              {#if i === 0}
                {#if step === 1}
                  <div style="margin-top:10px;">
                    <input class="field-input" type="text" placeholder="SM-A4F2-C9D1 or syncmesh://..." bind:value={code}
                      onkeydown={(e) => { if (e.key === 'Enter') lookupCode(); }}>
                    {#if lookupError}
                      <div style="color:#ff4444;font-family:var(--mono);font-size:9px;margin-top:6px;">{lookupError}</div>
                    {/if}
                    <button class="btn-pk" style="margin-top:12px;" onclick={lookupCode}>
                      Look Up →
                    </button>
                  </div>
                {/if}
              {:else if i === 1}
                {#if step >= 2 && lookupResult}
                  <div style="margin-top:8px;font-family:var(--mono);font-size:10px;color:var(--off);">
                    <div>Node: <span style="color:var(--pink)">{lookupResult.name}</span></div>
                    <div style="margin-top:4px;color:var(--dim);">{lookupResult.nodeId.slice(0,24)}...</div>
                    <div style="margin-top:4px;color:var(--dim);">{lookupResult.ip}</div>
                  </div>
                {/if}
              {:else if i === 2}
                {#if step === 2}
                  <div style="margin-top:10px;">
                    <button class="btn-pk" onclick={sendRequest}>Send Trust Request →</button>
                  </div>
                {/if}
              {:else}
                {#if step === 3}
                  <div style="margin-top:10px;">
                    <div style="font-family:var(--mono);font-size:10px;color:var(--muted);line-height:1.6;">
                      Waiting for {lookupResult?.name ?? 'node'} to approve…<br>
                      They'll see a trust request popup on their machine.
                    </div>
                    <button class="btn-ghost" style="margin-top:12px;" onclick={done}>Done</button>
                  </div>
                {/if}
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </div>
  </div>

  <!-- Right: preview -->
  <div class="panel">
    <div class="panel-head"><div class="panel-title">What They See</div></div>
    <div style="padding:24px;">
      <div style="
        background:var(--bg2);
        border:1px solid var(--border-pk);
        border-top:2px solid var(--pink);
        padding:20px;
      ">
        <div style="font-family:var(--mono);font-size:8px;letter-spacing:0.2em;color:var(--pink);margin-bottom:8px;">
          TRUST REQUEST
        </div>
        <div style="font-family:var(--cond);font-size:18px;font-weight:700;letter-spacing:0.1em;margin-bottom:12px;">
          {lookupResult?.name ?? 'unknown-node'}
        </div>
        <div style="font-family:var(--mono);font-size:9px;color:var(--muted);line-height:1.8;margin-bottom:16px;">
          Wants to connect to your mesh.<br>
          Code: <span style="color:var(--pink)">{code || 'SM-XXXX-XXXX'}</span>
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn-pk" style="font-size:9px;padding:7px 14px;">Trust ✓</button>
          <button class="btn-ghost" style="font-size:9px;padding:7px 14px;">Reject</button>
        </div>
      </div>
    </div>
  </div>
</div>

<style>
  .steps { display: flex; flex-direction: column; gap: 0; }
  .step-row { display: flex; gap: 14px; }
  .step-num-col {
    display: flex; flex-direction: column; align-items: center;
    flex-shrink: 0; width: 26px;
  }
  .step-circle {
    width: 26px; height: 26px; border-radius: 50%;
    border: 1px solid rgba(176,96,255,0.4);
    background: rgba(176,96,255,0.06);
    display: flex; align-items: center; justify-content: center;
    font-family: var(--mono); font-size: 9px; color: var(--muted);
    flex-shrink: 0;
  }
  .step-circle.active { border-color: var(--pink); color: var(--pink); background: rgba(255,0,128,0.06); }
  .step-circle.done { border-color: var(--green); color: var(--green); background: rgba(80,255,144,0.06); }
  .step-line { flex: 1; width: 1px; background: linear-gradient(to bottom, rgba(176,96,255,0.3), transparent); min-height: 24px; }
  .step-body { padding: 2px 0 20px 0; flex: 1; }
  .step-title {
    font-family: var(--cond); font-size: 14px; font-weight: 600;
    letter-spacing: 0.1em; text-transform: uppercase; color: var(--off);
  }
</style>
