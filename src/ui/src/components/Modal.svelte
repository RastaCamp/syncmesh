<script lang="ts">
  let { title = '', onclose }: { title?: string; onclose?: () => void } = $props();
  let { children } = $props();
</script>

<div class="overlay" onclick={onclose}>
  <div class="modal" onclick={(e) => e.stopPropagation()}>
    {#if title}
      <div class="modal-head">
        <div class="modal-title">{title}</div>
        <button class="modal-close" onclick={onclose}>✕</button>
      </div>
    {/if}
    <div class="modal-body">
      {@render children?.()}
    </div>
  </div>
</div>

<style>
  .overlay {
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.7);
    display: flex; align-items: center; justify-content: center;
    z-index: 100;
  }
  .modal {
    background: var(--bg1);
    border: 1px solid var(--border-pk);
    border-top: 2px solid var(--pink);
    min-width: 420px; max-width: 600px; width: 100%;
    box-shadow: 0 16px 48px rgba(0,0,0,0.6), 0 0 40px rgba(255,0,128,0.1);
  }
  .modal-head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 16px 20px; border-bottom: 1px solid var(--border);
  }
  .modal-title {
    font-family: var(--cond); font-size: 14px; font-weight: 700;
    letter-spacing: 0.15em; text-transform: uppercase; color: var(--off);
  }
  .modal-close {
    background: none; border: none; color: var(--dim);
    font-size: 14px; cursor: pointer; transition: color 0.15s;
  }
  .modal-close:hover { color: var(--pink); }
  .modal-body { padding: 20px; }
</style>
