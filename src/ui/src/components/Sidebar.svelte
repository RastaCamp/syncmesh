<script lang="ts">
  import { currentPage, type Page, nodes, shares } from '../lib/store.js';

  const nav: { page: Page; label: string; section: string; icon: string }[] = [
    {
      section: 'Monitor', page: 'dashboard', label: 'Dashboard',
      icon: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    },
    {
      section: 'Network', page: 'nodes', label: 'Nodes',
      icon: '<circle cx="12" cy="12" r="3"/><circle cx="4" cy="6" r="2"/><circle cx="20" cy="6" r="2"/><circle cx="4" cy="18" r="2"/><circle cx="20" cy="18" r="2"/><line x1="6" y1="6" x2="10" y2="10"/><line x1="18" y1="6" x2="14" y2="10"/><line x1="6" y1="18" x2="10" y2="14"/><line x1="18" y1="18" x2="14" y2="14"/>',
    },
    {
      section: 'Files', page: 'shares', label: 'Shares',
      icon: '<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>',
    },
    {
      section: '', page: 'browse', label: 'Browse',
      icon: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    },
    {
      section: 'Identity', page: 'mycode', label: 'My Code',
      icon: '<rect x="3" y="3" width="5" height="5"/><rect x="16" y="3" width="5" height="5"/><rect x="3" y="16" width="5" height="5"/><path d="M16 16h5v5"/><path d="M16 16v5"/>',
    },
    {
      section: '', page: 'addnode', label: 'Add Node',
      icon: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"/>',
    },
    {
      section: 'System', page: 'settings', label: 'Settings',
      icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>',
    },
  ];

  let nodeBadge = $derived($nodes.length);
  let shareBadge = $derived($shares.length);

  function badge(page: Page) {
    if (page === 'nodes') return nodeBadge > 0 ? nodeBadge : null;
    if (page === 'shares') return shareBadge > 0 ? shareBadge : null;
    return null;
  }

  let sections = $derived((() => {
    const seen = new Set<string>();
    return nav.map(item => {
      const showSection = item.section && !seen.has(item.section);
      if (item.section) seen.add(item.section);
      return { ...item, showSection };
    });
  })());
</script>

<aside class="sidebar">
  <div style="height:8px"></div>

  {#each sections as item}
    {#if item.showSection}
      <div class="nav-section-label">{item.section}</div>
    {/if}
    <button
      class="nav-item"
      class:active={$currentPage === item.page}
      onclick={() => currentPage.set(item.page)}
    >
      <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        {@html item.icon}
      </svg>
      {item.label}
      {#if badge(item.page) !== null}
        <span class="nav-badge">{badge(item.page)}</span>
      {/if}
    </button>
  {/each}

  <div class="sidebar-footer">
    <div class="version-tag">v0.2.0 · bun</div>
  </div>
</aside>

<style>
  .sidebar {
    width: 200px; flex-shrink: 0;
    background: var(--bg1);
    border-right: 1px solid var(--border);
    display: flex; flex-direction: column;
    overflow: hidden; position: relative;
  }
  .sidebar::after {
    content: ''; position: absolute; right: 0; top: 0; bottom: 0; width: 1px;
    background: linear-gradient(to bottom, transparent, var(--pink), transparent);
    opacity: 0.15;
  }
  .nav-section-label {
    font-family: var(--mono); font-size: 8px;
    letter-spacing: 0.25em; text-transform: uppercase;
    color: var(--dim); padding: 16px 16px 6px;
  }
  .nav-item {
    display: flex; align-items: center; gap: 10px;
    padding: 9px 16px; cursor: pointer;
    color: var(--muted); font-family: var(--mono); font-size: 11px;
    letter-spacing: 0.05em; transition: all 0.15s;
    position: relative; border: none; background: none;
    width: 100%; text-align: left;
  }
  .nav-item::before {
    content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 2px;
    background: var(--pink); box-shadow: 0 0 8px var(--pink);
    opacity: 0; transition: opacity 0.15s;
  }
  .nav-item:hover { color: var(--off); background: rgba(255,255,255,0.02); }
  .nav-item.active { color: var(--white); background: rgba(255,0,128,0.06); }
  .nav-item.active::before { opacity: 1; }
  .nav-icon { width: 14px; height: 14px; flex-shrink: 0; opacity: 0.6; transition: opacity 0.15s; }
  .nav-item.active .nav-icon { opacity: 1; color: var(--pink); }
  .nav-badge {
    margin-left: auto; font-family: var(--mono); font-size: 9px;
    background: var(--bg3); border: 1px solid var(--dim);
    color: var(--muted); padding: 1px 5px; border-radius: 2px;
  }
  .nav-item.active .nav-badge {
    background: rgba(255,0,128,0.1); border-color: rgba(255,0,128,0.3); color: var(--pink);
  }
  .sidebar-footer { margin-top: auto; padding: 12px 16px; border-top: 1px solid var(--border); }
  .version-tag { font-family: var(--mono); font-size: 9px; color: var(--dim); letter-spacing: 0.1em; }
</style>
