<script lang="ts">
  import Highlight from '../../lib/components/Highlight.svelte';
  import { fuzzyFilter, type RankedItem } from '../../lib/fuzzy';
  import { sendToBackground } from '../../lib/messages';
  import { listScripts, onStorageChanged } from '../../lib/storage';
  import type { Bookmarklet } from '../../lib/types';

  let scripts = $state<Bookmarklet[]>([]);
  let query = $state('');
  let selected = $state(0);
  let running = $state(false);
  let status = $state<{ kind: 'ok' | 'error'; text: string } | null>(null);
  let searchEl = $state<HTMLInputElement>();

  const ranked = $derived.by((): RankedItem<Bookmarklet>[] => {
    const results = fuzzyFilter(scripts, query, (s) => `${s.name} ${s.tags.join(' ')}`);
    if (query.trim().length === 0) {
      return [...results].sort(
        (a, b) =>
          Number(b.item.pinned) - Number(a.item.pinned) || b.item.runCount - a.item.runCount,
      );
    }
    return results;
  });

  const pinnedCount = $derived(
    query.trim().length === 0 ? ranked.filter((r) => r.item.pinned).length : 0,
  );

  async function refresh() {
    scripts = await listScripts();
  }

  $effect(() => {
    void refresh();
    const unsubscribe = onStorageChanged(() => void refresh());
    return unsubscribe;
  });

  $effect(() => {
    searchEl?.focus();
  });

  $effect(() => {
    void ranked;
    if (selected >= ranked.length) selected = Math.max(0, ranked.length - 1);
  });

  async function run(script: Bookmarklet) {
    if (running) return;
    running = true;
    status = null;
    try {
      const outcome = await sendToBackground({ type: 'run-script', scriptId: script.id });
      if (outcome.ok) {
        status = { kind: 'ok', text: `Ran "${script.name}"` };
        setTimeout(() => window.close(), 350);
      } else {
        status = { kind: 'error', text: outcome.error ?? 'The script failed.' };
      }
    } catch (error) {
      status = { kind: 'error', text: error instanceof Error ? error.message : String(error) };
    } finally {
      running = false;
    }
  }

  function openManager(scriptId?: string) {
    const url = chrome.runtime.getURL('/manager.html') + (scriptId ? `#/edit/${scriptId}` : '');
    void chrome.tabs.create({ url });
    window.close();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      selected = Math.min(selected + 1, ranked.length - 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      selected = Math.max(selected - 1, 0);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = ranked[selected];
      if (!entry) return;
      if (event.ctrlKey || event.metaKey) openManager(entry.item.id);
      else void run(entry.item);
    } else if (event.key === 'Escape') {
      window.close();
    }
  }

  const slotLabel = (slot: number | null) => (slot ? `Alt+Shift+${slot}` : null);
</script>

<svelte:window onkeydown={onKeydown} />

<main class="flex max-h-[560px] w-[400px] flex-col bg-ink-950 text-ink-100">
  <header class="flex items-center gap-2 border-b border-ink-800 px-3 py-2.5">
    <div
      class="flex size-6 items-center justify-center rounded-md bg-gradient-to-br from-spark-500 to-glow-500 text-[13px] font-bold text-white"
    >
      +
    </div>
    <h1 class="text-sm font-semibold tracking-tight">
      Bookmarklet<span class="text-glow-500">+</span>
    </h1>
    <button
      class="ml-auto rounded-md px-2 py-1 text-xs text-ink-400 transition hover:bg-ink-800 hover:text-ink-100"
      onclick={() => openManager()}
      title="Open the manager"
      data-testid="open-manager"
    >
      Manage
    </button>
  </header>

  <div class="border-b border-ink-800 p-2">
    <input
      bind:this={searchEl}
      bind:value={query}
      type="text"
      placeholder="Search bookmarklets…"
      autocomplete="off"
      spellcheck="false"
      data-testid="palette-search"
      class="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm placeholder:text-ink-600 focus:border-glow-600 focus:outline-none"
      oninput={() => (selected = 0)}
    />
  </div>

  <ul class="min-h-0 flex-1 overflow-y-auto p-1.5" data-testid="palette-list">
    {#if ranked.length === 0 && scripts.length > 0}
      <li class="px-3 py-8 text-center text-sm text-ink-400">No matches for “{query}”.</li>
    {:else if scripts.length === 0}
      <li class="px-3 py-8 text-center text-sm text-ink-400">
        No bookmarklets yet.
        <button
          class="mt-2 block w-full text-glow-500 hover:underline"
          onclick={() => openManager()}
        >
          Open the manager to add or import some →
        </button>
      </li>
    {/if}
    {#each ranked as entry, index (entry.item.id)}
      {#if pinnedCount > 0 && index === 0}
        <li
          class="px-2.5 pt-1 pb-1 text-[10px] font-semibold tracking-widest text-ink-600 uppercase"
        >
          Pinned
        </li>
      {:else if pinnedCount > 0 && index === pinnedCount}
        <li
          class="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-widest text-ink-600 uppercase"
        >
          All scripts
        </li>
      {/if}
      <li>
        <button
          class="group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition
            {index === selected ? 'bg-ink-800 ring-1 ring-ink-700' : 'hover:bg-ink-850'}"
          onclick={() => void run(entry.item)}
          onmouseenter={() => (selected = index)}
          data-testid="palette-item"
          data-name={entry.item.name}
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink-850 text-base ring-1 ring-ink-700"
          >
            {entry.item.icon}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px] font-medium">
              <Highlight text={entry.item.name} indices={entry.indices} />
            </span>
            {#if entry.item.tags.length > 0}
              <span class="mt-0.5 block truncate text-[11px] text-ink-400">
                {entry.item.tags.map((t) => `#${t}`).join(' ')}
              </span>
            {/if}
          </span>
          {#if entry.item.slot}
            <kbd
              class="rounded border border-ink-700 bg-ink-900 px-1.5 py-0.5 text-[10px] text-ink-400"
            >
              {slotLabel(entry.item.slot)}
            </kbd>
          {/if}
          {#if entry.item.pinned}
            <span class="text-xs text-amber-400" title="Pinned">★</span>
          {/if}
          <span
            class="hidden text-[10px] font-semibold text-glow-500 group-hover:block {index ===
            selected
              ? '!block'
              : ''}"
          >
            run ⏎
          </span>
        </button>
      </li>
    {/each}
  </ul>

  {#if status}
    <div
      class="border-t border-ink-800 px-3 py-2 text-xs {status.kind === 'ok'
        ? 'text-emerald-400'
        : 'text-rose-400'}"
      data-testid="palette-status"
    >
      {status.text}
    </div>
  {/if}

  <footer
    class="flex items-center gap-3 border-t border-ink-800 px-3 py-1.5 text-[10px] text-ink-600"
  >
    <span><kbd class="font-sans">↑↓</kbd> navigate</span>
    <span><kbd class="font-sans">⏎</kbd> run</span>
    <span><kbd class="font-sans">Ctrl⏎</kbd> edit</span>
    <span class="ml-auto"><kbd class="font-sans">Esc</kbd> close</span>
  </footer>
</main>
