<script lang="ts">
  import { toasts } from '../lib/store.js';
</script>

<div class="toast-container">
  {#each $toasts as toast (toast.id)}
    <div class="toast show" class:error={toast.kind === 'error'}>
      <div class="toast-dot" class:error-dot={toast.kind === 'error'}></div>
      <span>{toast.message}</span>
    </div>
  {/each}
</div>

<style>
  .toast-container {
    position: fixed; bottom: 24px; right: 24px;
    display: flex; flex-direction: column; gap: 8px;
    z-index: 200;
  }
  .toast {
    background: var(--bg2); border: 1px solid var(--border-pk);
    border-left: 2px solid var(--pink);
    padding: 12px 16px;
    display: flex; align-items: center; gap: 10px;
    font-family: var(--mono); font-size: 11px; color: var(--off);
    box-shadow: 0 4px 24px rgba(0,0,0,0.5), 0 0 20px rgba(255,0,128,0.1);
    animation: slideIn 0.3s ease;
  }
  .toast.error { border-left-color: #ff4444; border-color: rgba(255,68,68,0.25); }
  .toast-dot {
    width: 7px; height: 7px; border-radius: 50%;
    background: var(--pink); box-shadow: 0 0 8px var(--pink);
  }
  .toast-dot.error-dot { background: #ff4444; box-shadow: 0 0 8px #ff4444; }
  @keyframes slideIn {
    from { opacity: 0; transform: translateX(20px); }
    to   { opacity: 1; transform: translateX(0); }
  }
</style>
