<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Icon from '../../lib/components/Icon.svelte';
  import Highlight from '../../lib/components/Highlight.svelte';
  import {
    library,
    rank,
    run,
    target,
    pin,
    toggleGrid,
    managerUrl,
    errorText,
    theme,
    slug,
    built,
    tableText,
    download,
    type Target,
    type Result,
  } from '../../lib/actions';
  import { getSettings, onStorageChanged } from '../../lib/storage';
  import type { Bookmarklet } from '../../lib/types';
  const framed = window !== top;
  let items = $state.raw<Bookmarklet[]>([]),
    tab = $state.raw<Target>(),
    query = $state(''),
    sel = $state(0),
    grid = $state(false),
    ready = $state(false),
    busy = $state(false);
  let sourceText = '';
  let status = $state(''),
    error = $state(''),
    current = $state.raw<Bookmarklet>(),
    result = $state.raw<Result>(),
    table = $state(0),
    value = $state(''),
    extra = $state(''),
    shortcuts = $state<Record<string, string>>({});
  let search = $state<HTMLInputElement>();
  const rows = $derived(rank(items, query, tab?.ctx));
  const key = $derived(current ? slug(current) : '');
  const matrix = $derived(result?.tables?.[table] || []);
  const choices: Record<string, string[]> = {
    case: ['upper', 'lower', 'title'],
    speed: ['0.5', '1', '1.25', '1.5', '1.75', '2', '3'],
    typography: ['16', '18', '20', '22', '24', '28'],
  };
  async function refresh() {
    items = await library();
    const settings = await getSettings();
    theme(settings);
    grid = !!settings.grid;
  }
  function close() {
    if (framed) void chrome.runtime.sendMessage({ type: 'close' });
    else window.close();
  }
  async function init() {
    if (framed) {
      const r = await chrome.runtime.sendMessage({
        type: 'overlay',
        token: location.hash.slice(1),
      });
      if (!r?.ok) return;
      tab = r.data.t;
      await refresh();
      ready = true;
      if (r.data.action) {
        const item = items.find((i) => i.id === r.data.action);
        if (item) void choose(item);
      }
    } else {
      await refresh();
      ready = true;
      try {
        const here = await chrome.tabs.getCurrent();
        const requested = Number(new URLSearchParams(location.search).get('tab'));
        const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
        const id =
          here && import.meta.env.MODE === 'e2e'
            ? requested ||
              (await chrome.tabs.query({ currentWindow: true })).find((t) =>
                t.url?.startsWith('http://localhost:43170'),
              )?.id
            : active?.id;
        tab = await target(id);
      } catch (e) {
        error = errorText(e);
      }
    }
    const commands = await chrome.commands.getAll();
    shortcuts = Object.fromEntries(commands.map((c) => [c.name || '', c.shortcut || '']));
    await tick();
    search?.focus();
  }
  onMount(() => {
    void init().catch((e) => (error = errorText(e)));
    return onStorageChanged(() => {
      if (ready) void refresh();
    });
  });
  function manage(id?: string) {
    void chrome.tabs.create({ url: managerUrl(tab, id) });
    close();
  }
  async function back() {
    if (busy) return;
    current = undefined;
    result = undefined;
    status = '';
    error = '';
    value = '';
    extra = '';
    table = 0;
    await tick();
    search?.focus();
  }
  async function doCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      status = 'Copied to clipboard';
      error = '';
    } catch {
      error = 'Clipboard access unavailable. Select the text below to copy it.';
    }
  }
  async function translate(text: string) {
    const api = (
      window as unknown as {
        Translator?: {
          create: (opt: {
            sourceLanguage: string;
            targetLanguage: string;
          }) => Promise<{ translate: (s: string) => Promise<string>; destroy: () => void }>;
        };
      }
    ).Translator;
    if (!api) throw Error('On-device translation is not available in this Chrome profile.');
    status = 'Preparing the language pack…';
    const tr = await api.create({ sourceLanguage: value, targetLanguage: extra });
    try {
      return await tr.translate(text);
    } finally {
      tr.destroy();
    }
  }
  async function perform(s: Bookmarklet) {
    if (!tab || busy) return;
    busy = true;
    error = '';
    status = 'Running…';
    try {
      const k = slug(s);
      const pending = k === 'translate' ? translate(sourceText) : undefined;
      const r = pending ? { text: await pending } : await run(tab, s, { value, extra });
      if (k === 'products') {
        const list =
          ((await chrome.storage.local.get('comparison')).comparison as {
            url: string;
            text: string;
          }[]) || [];
        const next = [
          { url: tab.ctx.url, text: r.text },
          ...list.filter((i) => i.url !== tab?.ctx.url),
        ].slice(0, 20);
        await chrome.storage.local.set({ comparison: next });
        r.text = next.map((item) => item.text).join('\n\n');
      }
      result = r;
      status = '';
      if (r.copy) await doCopy(r.text);
    } catch (e) {
      error = errorText(e);
      status = '';
    } finally {
      busy = false;
    }
  }
  async function choose(s: Bookmarklet) {
    if (busy) return;
    const k = slug(s);
    if (['dimensions', 'focus', 'css'].includes(k)) {
      manage(s.id);
      return;
    }
    current = s;
    result = undefined;
    status = '';
    error = '';
    value =
      (
        { case: 'upper', speed: '1.5', typography: '20', translate: 'en' } as Record<string, string>
      )[k] || '';
    extra = k === 'translate' ? 'pt' : '';
    if (!choices[k] && k !== 'replace' && !(s.code && /\bparams\b/.test(s.code))) {
      if (k === 'translate' && tab) {
        busy = true;
        sourceText = '';
        try {
          result = await run(tab, s);
          sourceText = result?.text || '';
        } catch (e) {
          error = errorText(e);
        } finally {
          busy = false;
        }
      } else await perform(s);
    }
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (current) void back();
      else if (query) {
        query = '';
        sel = 0;
      } else close();
      return;
    }
    if (e.target !== search || !rows.length) return;
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      sel = (sel + rows.length + (e.key === 'ArrowDown' ? 1 : -1)) % rows.length;
      void tick().then(() =>
        document.getElementById('row' + sel)?.scrollIntoView({ block: 'nearest' }),
      );
    }
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      const row = rows[sel];
      if (!row) return;
      if (e.ctrlKey || e.metaKey) manage(row.item.id);
      else if (!row.reason) void choose(row.item);
      else error = row.reason;
    }
  }
</script>

<svelte:window onkeydown={onKey} />
<main class="popup" class:framed>
  <header class="bar">
    <img width="28" height="28" src="/icon/48.png" alt="" /><b class="brand">PageChord</b>
    {#if tab}<div class="domain" title={tab.ctx.title}>
        <Icon name="Globe" size={14} /><span>{new URL(tab.ctx.url).hostname}</span>
      </div>{/if}
    <button
      class="bare"
      title="Manage actions"
      aria-label="Manage"
      data-testid="open-manager"
      onclick={() => manage()}><Icon name="Library" /></button
    >
    {#if framed}<button class="bare" aria-label="Close" onclick={close}><Icon name="X" /></button
      >{/if}
  </header>
  {#if !current}
    <label class="search"
      ><Icon name="Search" /><input
        type="search"
        role="combobox"
        aria-haspopup="grid"
        aria-label="Search actions"
        aria-expanded="true"
        aria-controls="pc-list"
        aria-activedescendant={rows.length ? 'row' + sel : undefined}
        bind:this={search}
        bind:value={query}
        placeholder="Search actions or shortcuts"
        spellcheck="false"
        data-testid="palette-search"
        oninput={() => {
          sel = 0;
          document.getElementById('pc-list')?.scrollTo(0, 0);
          error = '';
        }}
      />{#if !query && shortcuts._execute_action}<kbd>{shortcuts._execute_action}</kbd>{/if}</label
    >
    <div
      class="scroll"
      id="pc-list"
      role="grid"
      aria-label="Actions"
      data-testid="palette-list"
      class:tiles={grid}
    >
      {#each rows as row, i (row.item.id)}
        {@const s = row.item}
        {#if rows[i - 1]?.label !== row.label}<div class="group" aria-hidden="true">
            {row.label}
          </div>{/if}
        <div
          class="row"
          role="row"
          aria-selected={sel === i}
          class:chosen={sel === i}
          class:unavailable={!!row.reason}
        >
          <div role="gridcell" class="run-cell" id={'row' + i}>
            <button
              class="action"
              data-testid="palette-item"
              data-name={s.name}
              aria-disabled={!!row.reason}
              onclick={() => (row.reason ? (error = row.reason) : choose(s))}
              onfocus={() => (sel = i)}
              onpointermove={() => (sel = i)}
            >
              <span class="tile"><Icon name={s.icon} size={18} /></span><span class="grow"
                ><strong><Highlight text={s.name} indices={row.indices} /></strong><small
                  >{row.reason || row.info || s.notes || s.collection || 'Custom script'}</small
                ></span
              >
              {#if s.slot}<kbd>{shortcuts['run-slot-' + s.slot] || 'Unbound'}</kbd
                >{:else if sel === i && !grid}<Icon
                  name={slug(s) === 'tables' ? 'ChevronRight' : 'CornerDownLeft'}
                  size={15}
                />{/if}
            </button>
          </div>
          <div role="gridcell">
            <button
              class="bare favorite"
              class:isPin={s.pinned}
              disabled={s.missing}
              aria-label={'Pin ' + s.name}
              aria-pressed={s.pinned}
              onclick={() => pin(s).catch((e) => (error = errorText(e)))}
              ><Icon name="Star" size={15} fill={s.pinned ? 'currentColor' : 'none'} /></button
            >
          </div>
          {#if !grid}<div role="gridcell">
              <button
                class="bare pen"
                title={built(s) ? 'View action' : 'Edit'}
                aria-label={'Manage ' + s.name}
                onclick={() => manage(s.id)}
                ><Icon name={built(s) ? 'Ellipsis' : 'Pencil'} size={15} /></button
              >
            </div>{/if}
        </div>
      {:else}<div role="row">
          <div role="gridcell" class="empty">
            {ready ? 'No actions match your search.' : 'Loading actions…'}{#if ready}<button
                onclick={() => manage('new')}>Create an action</button
              >{/if}
          </div>
        </div>{/each}
    </div>
  {:else}
    <div class="detail scroll">
      <button class="back" disabled={busy} onclick={back}
        ><Icon name="ArrowLeft" />{current.name}</button
      >
      <p>{current.notes}</p>
      {#if !result || key === 'translate'}
        {#if choices[key]}<label
            >Choose a value<select bind:value
              >{#each choices[key] || [] as v (v)}<option>{v}</option>{/each}</select
            ></label
          >
        {:else if key === 'translate'}<div class="flex">
            <label>From<input bind:value /></label><label>To<input bind:value={extra} /></label>
          </div>
          <small
            >Use language codes such as en, pt or es. Chrome may download a language pack.</small
          >
        {:else if key === 'replace'}<label>Find<input bind:value /></label><label
            >Replace with<input bind:value={extra} /></label
          >
        {:else if current.code}<label>Parameter<input bind:value /></label>{/if}
        {#if !busy}<button
            disabled={!tab}
            class="primary"
            onclick={() => current && perform(current)}
            >{key === 'translate' ? 'Translate' : 'Run action'}</button
          >{/if}
      {/if}
      {#if result?.tables}
        <label
          >Table<select bind:value={table}
            >{#each result.tables as t, i (i)}<option value={i}
                >{i + 1}. {t[0]?.join(' · ').slice(0, 40)} — {t.length} rows</option
              >{/each}</select
          ></label
        >
        <div class="tablewrap">
          <table>
            <tbody
              >{#each matrix.slice(0, 5) as row, i (i)}<tr
                  >{#each row as cell, j (j)}<td>{cell}</td>{/each}</tr
                >{/each}</tbody
            >
          </table>
        </div>
        <div class="flex">
          <button onclick={() => download(tableText(matrix, 'csv'), 'table.csv', 'text/csv')}
            >CSV</button
          ><button onclick={() => download(tableText(matrix, 'json'), 'table.json')}>JSON</button
          ><button class="primary" onclick={() => doCopy(tableText(matrix, 'tsv'))}
            >Copy for Sheets</button
          >
        </div>
      {:else if result}
        {#if result.png}<img src={result.png} alt="Captured frame" /><a
            class="button"
            download="pagechord-frame.png"
            href={result.png}>Download PNG</a
          >{/if}
        <pre>{[...(result.logs || []), result.text].join('\n')}</pre>
        <div class="flex">
          {#if result.url}<button
              class="primary"
              onclick={() => chrome.tabs.create({ url: result?.url })}>Open Internet Archive</button
            >{/if}
          {#if result.undo}<button onclick={() => current && perform(current)}
              ><Icon name="Undo2" />{key === 'edit' ? 'Stop editing' : 'Undo'}</button
            >{/if}
          {#if key === 'products'}<button
              onclick={async () => {
                await chrome.storage.local.remove('comparison');
                await back();
              }}>Clear list</button
            >{/if}
          <button onclick={() => doCopy(result?.text || '')}><Icon name="Copy" />Copy</button>
        </div>
      {/if}
    </div>
  {/if}
  {#if status || error}<div
      data-testid="palette-status"
      role="status"
      class="status"
      class:error={!!error}
    >
      {error || status}
    </div>{/if}
  <footer class="bar">
    <span class="grow">{current ? 'Esc  Back' : '↑ ↓  Navigate     ↵  Run     Ctrl ↵  Edit'}</span
    ><button
      class="bare"
      aria-label="Switch layout"
      onclick={async () => (grid = await toggleGrid())}
      ><Icon name={grid ? 'List' : 'LayoutGrid'} size={16} /></button
    ><button class="bare" onclick={() => manage('new')}><Icon name="Plus" size={15} />New</button>
  </footer>
</main>
