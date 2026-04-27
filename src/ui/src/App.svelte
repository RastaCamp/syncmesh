<script lang="ts">
  import './lib/design/tokens.css';
  import { onMount, onDestroy } from 'svelte';
  import { currentPage, refreshAll, initEventBus } from './lib/store.js';
  import TopBar from './components/TopBar.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Toast from './components/Toast.svelte';
  import Dashboard from './pages/Dashboard.svelte';
  import Nodes from './pages/Nodes.svelte';
  import Shares from './pages/Shares.svelte';
  import Browse from './pages/Browse.svelte';
  import Settings from './pages/Settings.svelte';
  import MyCode from './pages/MyCode.svelte';
  import AddNode from './pages/AddNode.svelte';

  let unsubEventBus: (() => void) | null = null;

  onMount(async () => {
    await refreshAll();
    unsubEventBus = initEventBus();
    // Poll status every 10s as fallback
    const poll = setInterval(refreshAll, 10_000);
    return () => clearInterval(poll);
  });

  onDestroy(() => unsubEventBus?.());
</script>

<div class="app">
  <TopBar />
  <div class="shell">
    <Sidebar />
    <main>
      <!-- Grid background -->
      <div class="grid-bg"></div>

      <div class="page-wrap page-enter">
        {#key $currentPage}
          <div class="page-wrap page-enter" style="padding:28px 28px 40px;position:relative;z-index:1;">
            {#if $currentPage === 'dashboard'}
              <Dashboard />
            {:else if $currentPage === 'nodes'}
              <Nodes />
            {:else if $currentPage === 'shares'}
              <Shares />
            {:else if $currentPage === 'browse'}
              <Browse />
            {:else if $currentPage === 'settings'}
              <Settings />
            {:else if $currentPage === 'mycode'}
              <MyCode />
            {:else if $currentPage === 'addnode'}
              <AddNode />
            {/if}
          </div>
        {/key}
      </div>
    </main>
  </div>
</div>

<Toast />

<style>
  :global(html, body, #app) { height: 100%; overflow: hidden; }
  .app { display: flex; flex-direction: column; height: 100%; }
  .shell { display: flex; flex: 1; overflow: hidden; }
  main {
    flex: 1; overflow-y: auto; overflow-x: hidden;
    background: var(--bg0); position: relative;
  }
  .grid-bg {
    position: fixed;
    inset: 48px 0 0 200px;
    background-image:
      linear-gradient(rgba(255,255,255,0.012) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.012) 1px, transparent 1px);
    background-size: 60px 60px;
    pointer-events: none;
    z-index: 0;
  }
  .page-wrap { position: relative; }
</style>
