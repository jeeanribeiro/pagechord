<script lang="ts">
  import { onMount } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { diffLines } from 'diff';
  import Icon from '../../lib/components/Icon.svelte';
  import CodeEditor from '../../lib/components/CodeEditor.svelte';
  import {
    blank,
    built,
    download,
    errorText,
    library,
    theme,
    recipeCode,
    run,
    slug,
    target,
    pin,
    unavailable,
    type Target,
    type Result,
  } from '../../lib/actions';
  import {
    saveScript,
    deleteScript,
    saveSettings,
    getSettings,
    getRules,
    saveRules,
    newId,
    onStorageChanged,
    getSyncUsage,
  } from '../../lib/storage';
  import {
    candidatesToScripts,
    findBookmarklets,
    parseImport,
    serializeExport,
  } from '../../lib/importer';
  import { getUserScriptsApi } from '../../lib/exec';
  import { normalizeHostPattern, toOriginPattern } from '../../lib/rules';
  import { encodeBookmarklet } from '../../lib/bookmarklet';
  import { fuzzyFilter } from '../../lib/fuzzy';
  import type { Settings, Bookmarklet as B, AutoRunRule } from '../../lib/types';
  const sections = ['Library', 'Discover', 'Automations', 'Settings'],
    icons = ['Library', 'Compass', 'Zap', 'Settings'];
  const templates = [
    ['Page title', 'console.log(document.title);'],
    ['Count links', 'return document.links.length;'],
    ['Parameter', "console.log('Hello', params);"],
    [
      'Async task',
      'await new Promise(resolve => setTimeout(resolve, 300));\nreturn document.title;',
    ],
  ];
  const pref = window.matchMedia('(prefers-color-scheme: dark)');
  let systemDark = $state(pref.matches),
    settings = $state<Settings>({ autoRun: false, formatOnSave: true, theme: 'system' }),
    dark = $derived(settings.theme === 'dark' || (settings.theme !== 'light' && systemDark));
  let scripts = $state.raw<B[]>([]),
    draft = $state<B | null>(null),
    original = $state(''),
    versions = $state.raw<B[]>([]),
    past = $state(-1),
    tags = $state(''),
    view = $state('Library'),
    filter = $state(''),
    group = $state('All'),
    onboard = $state(false),
    details = $state(true);
  let rules = $state.raw<AutoRunRule[]>([]),
    pattern = $state(''),
    ruleId = $state(''),
    tabs = $state.raw<chrome.tabs.Tab[]>([]),
    tab = $state.raw<Target>(),
    chosen = $state(''),
    shortcuts = $state<Record<string, string>>({});
  let status = $state(''),
    failed = $state(false),
    running = $state(false),
    saving = $state(false),
    output = $state.raw<Result>(),
    elapsed = $state(0),
    params = $state(''),
    file: HTMLInputElement,
    usage = $state(''),
    available = $state(false);
  let incoming = $state<{ s: B; mode: string; conflict: boolean }[]>([]),
    inRules = $state.raw<AutoRunRule[]>([]),
    takeRules = $state(false),
    unsaved = $state.raw<B[]>([]);
  const modal = $derived(incoming.length > 0 || inRules.length > 0);
  const fresh = $derived(
    draft &&
      JSON.stringify({
        ...draft,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      }),
  );
  const dirty = $derived(draft && !built(draft) && fresh !== original);
  const groups = $derived([
    'All',
    'Pinned',
    'Recent',
    'My actions',
    ...new Set(scripts.map((s) => s.collection).filter((c): c is string => !!c)),
  ]);
  const display = $derived.by(() => {
    const base =
      group === 'Recent'
        ? scripts.filter((s) => s.lastRunAt).sort((a, b) => b.lastRunAt! - a.lastRunAt!)
        : scripts.filter(
            (s) =>
              group === 'All' ||
              (group === 'Pinned'
                ? s.pinned
                : group === 'My actions'
                  ? !built(s)
                  : s.collection === group),
          );
    return fuzzyFilter(base, filter, (s) => [s.name, ...s.tags].join(' ')).map((i) => i.item);
  });
  let flashTimer: ReturnType<typeof setTimeout>;
  function notice(text: string, bad = false) {
    status = text;
    failed = bad;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (status = ''), bad ? 8500 : 3800);
  }
  function fail(e: unknown) {
    notice(errorText(e), true);
  }
  async function attempt(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (e) {
      fail(e);
    }
  }
  function show(v: string) {
    view = v;
    filter = '';
    group = 'All';
    past = -1;
  }
  async function refresh() {
    // Publish the saved library and drafts in one Svelte update. A newly saved
    // draft must never appear twice, even while storage listeners are running.
    const [saved, latestRules, all] = await Promise.all([
      library(),
      getRules(),
      chrome.storage.local.get(null),
    ]);
    scripts = saved;
    rules = latestRules;
    unsaved = (
      Object.entries(all)
        .filter(([k]) => k.startsWith('draft:'))
        .map(([, v]) => v) as B[]
    ).filter((s) => !scripts.find((item) => item.id === s.id));
    const u = await getSyncUsage();
    usage = (u.bytesInUse / 1024).toFixed(1) + ' / ' + Math.floor(u.quota / 1024) + ' KB';
  }
  async function reloadTabs() {
    tabs = (await chrome.tabs.query({ currentWindow: true })).filter(
      (t) => t.id && t.url && /^https?:/.test(t.url),
    );
    available = !!getUserScriptsApi();
    shortcuts = Object.fromEntries(
      (await chrome.commands.getAll()).map((c) => [c.name || '', c.shortcut || '']),
    );
  }
  let targetSequence = 0;
  async function selectTarget(id: string, doc?: string) {
    const seq = ++targetSequence;
    chosen = id;
    tab = undefined;
    output = undefined;
    if (!id) return;
    try {
      const t = await target(Number(id));
      if (seq !== targetSequence) return;
      if (doc && doc !== t.doc) throw Error('The target changed. Select it again.');
      tab = t;
    } catch (e) {
      if (seq !== targetSequence) return;
      chosen = '';
      fail(e);
    }
  }
  async function init() {
    settings = { theme: 'system', ...(await getSettings()) };
    theme(settings);
    await refresh();
    await reloadTabs();
    onboard = !(await chrome.storage.local.get('welcomed')).welcomed;
    const u = new URL(location.href);
    const id = u.searchParams.get('tab');
    if (id) await selectTarget(id, u.searchParams.get('doc') || undefined);
    else if (import.meta.env.MODE === 'e2e' && tabs.length === 1)
      await selectTarget(String(tabs[0]?.id));
    const edit = decodeURIComponent(location.hash.replace(/^#\/edit\//, ''));
    const requested = scripts.find((s) => s.id === edit);
    if (requested) await open(requested);
    else if (edit === 'new') await open(blank(), true);
  }
  onMount(() => {
    void attempt(init);
    const changed = () => (systemDark = pref.matches);
    pref.addEventListener('change', changed);
    const focus = () => void reloadTabs();
    window.addEventListener('focus', focus);
    let timer: ReturnType<typeof setTimeout>;
    const off = onStorageChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void attempt(refresh), 150);
    });
    return () => {
      off();
      clearTimeout(timer);
      pref.removeEventListener('change', changed);
      window.removeEventListener('focus', focus);
    };
  });
  let token = 0;
  async function open(s: B, isNew = false, clean = false) {
    const seq = ++token;
    const dk = 'draft:' + s.id,
      vk = 'history:' + s.id;
    const data = await chrome.storage.local.get([dk, vk]);
    if (seq !== token) return;
    const restored = clean || s.missing || built(s) ? undefined : (data[dk] as B | undefined);
    const item = restored || s;
    draft = structuredClone(item);
    tags = item.tags.join(', ');
    original = isNew ? '' : JSON.stringify(s);
    versions = (data[vk] as B[]) || [];
    past = -1;
    output = undefined;
    params = '';
    view = 'Library';
    if (restored) notice('Draft recovered. Your saved action is unchanged.');
  }
  $effect(() => {
    if (draft && !dirty && !built(draft) && !draft.missing)
      void chrome.storage.local.remove('draft:' + draft.id).catch(fail);
    if (dirty && draft && !draft.missing && fresh)
      void chrome.storage.local.set({ ['draft:' + draft.id]: JSON.parse(fresh) }).catch(fail);
  });
  async function discard() {
    if (!draft) return;
    const id = draft.id;
    await chrome.storage.local.remove('draft:' + id);
    const old = scripts.find((s) => s.id === id);
    if (old) await open(old, false, true);
    else draft = null;
  }
  async function history(s: B) {
    const k = 'history:' + s.id;
    const list = ((await chrome.storage.local.get(k))[k] as B[]) || [];
    await chrome.storage.local.set({ [k]: [s, ...list].slice(0, 20) });
  }
  async function save() {
    if (!draft || built(draft) || draft.missing || saving || !fresh) return;
    const next = JSON.parse(fresh) as B;
    const initial = fresh;
    next.name = next.name.trim();
    if (!next.name) {
      fail('Enter a name.');
      return;
    }
    saving = true;
    try {
      if (next.recipe) {
        if (!next.recipe.selector.trim()) throw Error('Pick an element or enter a CSS selector.');
        document.querySelector(next.recipe.selector);
      } else if (settings.formatOnSave) {
        const [fmt, babel, estree] = await Promise.all([
          import('prettier/standalone'),
          import('prettier/plugins/babel'),
          import('prettier/plugins/estree'),
        ]);
        next.code = (
          await fmt.format(next.code, {
            parser: 'babel',
            plugins: [babel.default, estree.default],
            singleQuote: true,
          })
        ).trimEnd();
      }
      const old = scripts.find((s) => s.id === next.id);
      if (old) await history(old);
      if (next.slot)
        for (const other of scripts)
          if (other.id !== next.id && other.slot === next.slot)
            await saveScript({ ...other, slot: null, updatedAt: Date.now() });
      next.updatedAt = Date.now();
      await saveScript(next);
      await refresh();
      if (initial === fresh) {
        await chrome.storage.local.remove('draft:' + next.id);
        await open(scripts.find((s) => s.id === next.id) || next, false, true);
      }
      notice('Saved “' + next.name + '”.');
    } catch (e) {
      fail(e);
    } finally {
      saving = false;
    }
  }
  async function remove() {
    if (!draft || !confirm('Delete “' + draft.name + '” and its history?')) return;
    const id = draft.id;
    draft = null;
    await deleteScript(id);
    await chrome.storage.local.remove(['history:' + id, 'draft:' + id, 'usage:' + id]);
    await saveRules(rules.filter((r) => r.scriptId !== id));
    await refresh();
  }
  async function action(pick = false) {
    if (!tab || !draft || running) return;
    const t = tab,
      s = $state.snapshot(draft);
    const id = s.id;
    const own = (await chrome.tabs.getCurrent())?.id;
    const interactive = pick || ['focus', 'dimensions', 'css', 'color', 'pip'].includes(slug(s));
    const start = performance.now();
    running = true;
    output = undefined;
    try {
      if (interactive) await chrome.tabs.update(t.id, { active: true });
      const work = pick ? { ...s, recipe: undefined, id: 'pc:pick', kind: 'builtin' as const } : s;
      const r = await run(t, work, { value: params }, true);
      if (id !== draft?.id || tab?.doc !== t.doc) return;
      if (pick && draft.recipe && r.selector) draft.recipe.selector = r.selector;
      output = r.tables
        ? {
            text: r.tables
              .map((t, i) => 'Table ' + (i + 1) + ' · ' + t.length + ' rows')
              .join('\n'),
          }
        : r;
    } catch (e) {
      fail(e);
      output = { text: errorText(e) };
    } finally {
      elapsed = Math.round(performance.now() - start);
      running = false;
      if (interactive && own) await chrome.tabs.update(own, { active: true });
    }
  }
  function convert() {
    if (!draft?.recipe) return;
    const b = blank();
    b.code = recipeCode(draft.recipe);
    b.name = draft.name + ' · Script';
    void open(b, true);
  }
  function preview(list: B[], newRules: AutoRunRule[] = []) {
    if (!list.length && !newRules.length) {
      notice('No new actions found.');
      return;
    }
    incoming = list.map((s) => {
      const match = scripts.find(
        (old) =>
          !built(old) &&
          (old.id === s.id ||
            (old.name === s.name &&
              old.code === s.code &&
              JSON.stringify(old.recipe) === JSON.stringify(s.recipe))),
      );
      return {
        s: match ? { ...s, id: match.id } : s,
        conflict: !!match,
        mode: match ? 'Keep existing' : 'Import',
      };
    });
    inRules = newRules;
    takeRules = false;
  }
  function cancelImport() {
    incoming = [];
    inRules = [];
  }
  async function finish() {
    const ids = new SvelteMap<string, string>();
    const occupied = new SvelteMap(scripts.filter((s) => s.slot).map((s) => [s.slot, s.id]));
    for (const row of $state.snapshot(incoming)) {
      if (row.mode.startsWith('Keep') || row.mode === 'Skip') continue;
      const before = scripts.find((s) => s.id === row.s.id);
      const id = row.mode === 'Duplicate' ? newId() : row.s.id;
      ids.set(row.s.id, id);
      if (before && id === before.id) {
        await history(before);
      }
      const conflict = row.s.slot && occupied.has(row.s.slot) && occupied.get(row.s.slot) !== id;
      if (!conflict && row.s.slot) occupied.set(row.s.slot, id);
      await saveScript({ ...row.s, id, slot: conflict ? null : row.s.slot, updatedAt: Date.now() });
    }
    if (takeRules)
      await saveRules([
        ...rules,
        ...inRules
          .filter((r) => ids.has(r.scriptId) && !!normalizeHostPattern(r.pattern))
          .map((r) => ({ ...r, scriptId: ids.get(r.scriptId)!, id: newId(), enabled: false })),
      ]);
    cancelImport();
    const id = draft?.id;
    draft = null;
    await refresh();
    const match = scripts.find((s) => s.id === id);
    if (match) await open(match);
    notice('Imported ' + ids.size + ' actions.');
  }
  async function scan() {
    if (!(await chrome.permissions.request({ permissions: ['bookmarks'] })))
      throw Error('Allow bookmark access to scan.');
    preview(candidatesToScripts(findBookmarklets(await chrome.bookmarks.getTree()), scripts));
  }
  function backup() {
    const custom = scripts.filter((s) => !built(s));
    if (custom.some((s) => s.missing))
      return fail('A script is unavailable. Export from its original device.');
    download(serializeExport(custom, rules), 'pagechord-actions.json');
  }
  async function persist() {
    theme(settings);
    await saveSettings($state.snapshot(settings));
  }
  async function addRule() {
    const host = normalizeHostPattern(pattern);
    if (!host || !ruleId) throw Error('Choose a host and action first.');
    if (!(await chrome.permissions.request({ origins: [toOriginPattern(host)] })))
      throw Error('Site access was declined.');
    rules = [...rules, { id: newId(), pattern: host, scriptId: ruleId, enabled: true }];
    await saveRules(rules);
    pattern = '';
  }
  function keyboard(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      if (!modal && view === 'Library') void save();
    }
    if (e.key === 'Escape' && modal) cancelImport();
  }
</script>

<svelte:window onkeydown={keyboard} />
<div class="shell" inert={modal}>
  <aside class="sidebar">
    <div class="sidebrand">
      <img width="31" height="31" src="/icon/48.png" alt="" /><b class="brand">PageChord</b>
    </div>
    <button class="primary" data-testid="new-script" onclick={() => open(blank(), true)}
      ><Icon name="Plus" />New script</button
    >
    <button
      onclick={() =>
        open(
          blank({
            selector: '',
            op: 'hide',
            value: '',
            host: tab ? new URL(tab.ctx.url).hostname : '',
          }),
          true,
        )}><Icon name="Wand" />Visual action</button
    >
    <nav>
      {#each sections as v, i (v)}<button
          class:active={view === v}
          data-testid={'nav-' + (i === 2 ? 'rules' : v.toLowerCase())}
          onclick={() => show(v)}><Icon name={icons[i] || 'Library'} />{v}</button
        >{/each}
    </nav>
    <div class="lower">
      <button class="bare" data-testid="import-bookmarks" onclick={() => attempt(scan)}
        ><Icon name="FileUp" />Import bookmarks</button
      >
      <button class="bare" onclick={() => file.click()}><Icon name="Download" />Import JSON</button>
      <button class="bare" onclick={backup}><Icon name="FileDown" />Export JSON</button>
      <input
        type="file"
        bind:this={file}
        hidden
        accept=".json"
        onchange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (f)
            void attempt(async () => {
              const b = parseImport(await f.text());
              preview(b.scripts, b.rules);
            });
        }}
      />
      <div class="flex local">
        <Icon name="ShieldCheck" size={16} /><small>Local first · v2.0</small>
      </div>
    </div>
  </aside>
  {#if view === 'Library'}
    <aside class="shelf">
      <div class="shelfhead">
        <div class="flex">
          <h2 class="grow">Library</h2>
          <small>{scripts.length} actions</small>
        </div>
        <label class="search"
          ><Icon name="Search" /><input
            type="search"
            data-testid="manager-search"
            aria-label="Filter library"
            placeholder="Search library"
            bind:value={filter}
          /></label
        >
        <select aria-label="Collection" bind:value={group}
          >{#each groups as c (c)}<option>{c}</option>{/each}</select
        >
      </div>
      <div class="scroll" data-testid="script-list">
        {#each [...unsaved.filter((d) => !scripts.some((s) => s.id === d.id) && (!filter || d.name
                  .toLowerCase()
                  .includes(filter.toLowerCase()))), ...display] as s (s.id)}
          <button
            class="action"
            class:active={draft?.id === s.id}
            data-testid="script-item"
            data-name={s.name}
            onclick={() => open(s, unsaved.includes(s))}
            ><span class="tile"><Icon name={s.icon} /></span><span class="grow"
              ><strong>{s.name}</strong><small
                >{unsaved.includes(s)
                  ? 'Draft'
                  : s.collection || (s.recipe ? 'Visual action' : 'JavaScript')}</small
              ></span
            >{#if s.pinned}<Icon name="Star" size={13} fill="currentColor" />{/if}</button
          >
        {:else}<div class="empty">No matches</div>{/each}
      </div>
    </aside>
  {/if}
  <main class="workspace">
    {#if view === 'Library' && draft}
      {@const isBuilt = built(draft)}
      <div class="toolbar">
        <span class="tile"><Icon name={draft.icon} /></span>
        {#if isBuilt}<h2 class="grow">{draft.name}</h2>{:else}<input
            data-testid="field-name"
            aria-label="Action name"
            class="grow"
            bind:value={draft.name}
          />{/if}
        {#if dirty}<small data-testid="dirty-dot" class="purple">Draft</small><button
            onclick={() => attempt(discard)}>Discard</button
          >{/if}
        {#if !isBuilt}<button
            class="primary"
            data-testid="save-script"
            disabled={saving || draft.missing}
            onclick={save}><Icon name="Save" size={15} />Save</button
          >
          <button class="bare" aria-label="Toggle properties" onclick={() => (details = !details)}
            ><Icon name="SlidersHorizontal" /></button
          >{/if}
      </div>
      <div class="targetbar">
        <Icon name="Globe" size={15} /><span>Test on</span>
        <select
          aria-label="Target tab"
          value={chosen}
          class="grow"
          onchange={(e) => selectTarget(e.currentTarget.value)}
          ><option value="">Open PageChord on a page to connect</option
          >{#each tabs as t (t.id)}<option value={String(t.id)}
              >{new URL(t.url || 'https://example.com').hostname} · {t.title}</option
            >{/each}</select
        >
        <button
          class="bare"
          title="Refresh available pages"
          aria-label="Refresh pages"
          onclick={reloadTabs}><Icon name="RefreshCw" size={15} /></button
        >
        <button
          data-testid="test-run"
          disabled={!tab || running || draft.missing}
          onclick={() => action()}
          ><Icon name="Play" size={14} />{running ? 'Running…' : 'Test run'}</button
        >
      </div>
      <div class="editarea">
        <section class="central">
          {#if isBuilt}
            <div class="pad">
              <div class="bigico"><Icon name={draft.icon} size={28} /></div>
              <h1>{draft.name}</h1>
              <p>{draft.notes}</p>
              <div class="buttons">
                <button
                  onclick={() =>
                    draft &&
                    attempt(async () => {
                      if (!draft) return;
                      await pin($state.snapshot(draft));
                      draft.pinned = !draft.pinned;
                    })}
                  ><Icon name="Star" fill={draft.pinned ? 'currentColor' : 'none'} />{draft.pinned
                    ? 'Unpin'
                    : 'Pin to palette'}</button
                ><a
                  class="button"
                  href={'https://jeanribeiro.dev/pagechord/actions/' + slug(draft) + '/'}
                  target="_blank"
                  rel="noreferrer">Guide <Icon name="ArrowUpRight" size={15} /></a
                >
              </div>
              <div class="panel">
                <h3>{draft.collection} · Built in</h3>
                <p>
                  {unavailable(draft, tab?.ctx) ||
                    'Ready on this page. Use the palette for interactive previews and export options.'}
                </p>
                {#if ['dimensions', 'css', 'focus'].includes(slug(draft))}<small
                    >Test run opens the page. Select an element or press Esc to cancel.</small
                  >{/if}
              </div>
            </div>
          {:else if draft.recipe}
            <div class="pad">
              <h2>Build a visual action</h2>
              <p>Pick a target on the connected page or enter its CSS selector.</p>
              <button class="primary" disabled={!tab || running} onclick={() => action(true)}
                ><Icon name="SquareDashedMousePointer" />Pick an element</button
              >
              <label
                >CSS selector<input
                  placeholder="article h1"
                  bind:value={draft.recipe.selector}
                /></label
              >
              <label
                >Operation<select bind:value={draft.recipe.op}
                  ><option value="hide">Hide elements</option><option value="copy">Copy text</option
                  ><option value="extract">Extract all matches</option><option value="replace"
                    >Replace text</option
                  ><option value="style">Change text color</option></select
                ></label
              >
              {#if ['style', 'replace'].includes(draft.recipe.op)}<label
                  >New value<input
                    bind:value={draft.recipe.value}
                    placeholder={draft.recipe.op === 'style' ? '#7254db' : 'Replacement text'}
                  /></label
                >{/if}
              <label
                >Restrict to domain<input
                  bind:value={draft.recipe.host}
                  placeholder="Any site"
                /></label
              >
              <button onclick={convert}><Icon name="CodeXml" />Create JavaScript copy</button>
            </div>
          {:else if draft.missing}<div class="pad">
              The source is on the original device. Restore a complete backup to edit this action.
            </div>
          {:else}
            {#if !available}<div class="hint">
                To test custom code, turn on “Allow User Scripts” in <button
                  class="bare"
                  onclick={() =>
                    chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id })}
                  >Chrome settings</button
                >.
              </div>{/if}
            {#key draft.id}<CodeEditor bind:value={draft.code} {dark} />{/key}
          {/if}
          {#if output}<div class="console" data-testid="run-output">
              <div class="flex">
                <strong>Output</strong><small class="grow">{elapsed} ms</small>
                {#if output.undo}<button onclick={() => action()}>Undo</button>{/if}
                <button class="bare" aria-label="Close output" onclick={() => (output = undefined)}
                  ><Icon name="X" /></button
                >
              </div>
              <pre>{[...(output.logs || []), output.text].join('\n')}</pre>
            </div>{/if}
        </section>
        {#if !isBuilt && details}
          <aside class="properties">
            <h3>Properties</h3>
            <small
              >{draft.missing
                ? 'Code unavailable'
                : draft.deviceOnly
                  ? 'Only on this device'
                  : 'Chrome sync · saved versions'} · {draft.runCount} runs</small
            >
            <label
              >Icon<select bind:value={draft.icon} data-testid="field-icon"
                >{#each [...new Set( [draft.icon, 'CodeXml', 'Zap', 'Wand', 'Star', 'Clipboard', 'Globe', 'Image', 'Link', 'Timer', 'Palette', 'FileText'] )] as name (name)}<option
                    >{name}</option
                  >{/each}</select
              ></label
            >
            <label>Collection<input bind:value={draft.collection} placeholder="My actions" /></label
            >
            <label
              >Tags<input
                bind:value={tags}
                data-testid="field-tags"
                placeholder="design, links"
              /></label
            >
            <label>Description<textarea bind:value={draft.notes} rows="2"></textarea></label>
            <label class="check"
              ><input type="checkbox" data-testid="field-pinned" bind:checked={draft.pinned} />Pin
              to palette</label
            >
            <label
              >Keyboard shortcut<select id="slot" bind:value={draft.slot}
                ><option value={null}>None</option>{#each [1, 2, 3, 4] as k (k)}<option value={k}
                    >{shortcuts['run-slot-' + k] || 'Slot ' + k + ' · Not assigned'}</option
                  >{/each}</select
              ></label
            >
            <button onclick={() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}
              >Configure shortcuts</button
            >
            {#if !draft.recipe}
              <label
                >Execution context<select bind:value={draft.world}
                  ><option value="MAIN">Page</option><option value="ISOLATED">Isolated</option
                  ></select
                ></label
              >
              <label
                >Test parameter<input
                  placeholder="Available as params"
                  bind:value={params}
                /></label
              >
              <label
                >Insert template<select
                  value=""
                  onchange={(e) => {
                    if (draft) draft.code += String.fromCharCode(10) + e.currentTarget.value;
                    e.currentTarget.value = '';
                  }}
                  ><option value="">Select a template</option
                  >{#each templates as item (item[0])}<option value={item[1]}>{item[0]}</option
                    >{/each}</select
                ></label
              >
              <button
                onclick={() =>
                  attempt(async () => {
                    await navigator.clipboard.writeText(encodeBookmarklet(draft?.code || ''));
                    notice('Copied bookmarklet URL.');
                  })}>Copy as bookmarklet</button
              >
            {/if}
            <label
              >Version history<select bind:value={past}
                ><option value={-1}>Current · {versions.length} saved</option
                >{#each versions as v, i (i)}<option value={i}
                    >{new Date(v.updatedAt).toLocaleString()}</option
                  >{/each}</select
              ></label
            >
            {#if versions[past]}{@const old = versions[past]!}
              <pre>{#each diffLines(draft.recipe ? JSON.stringify(draft.recipe, null, 2) : draft.code, old.recipe ? JSON.stringify(old.recipe, null, 2) : old.code) as d, i (i)}<span
                    class:danger={d.removed}
                    class:added={d.added}>{d.removed ? '− ' : d.added ? '+ ' : ''}{d.value}</span
                  >{/each}</pre>
              <button
                onclick={() => {
                  draft = structuredClone(old);
                  tags = old.tags.join(', ');
                  past = -1;
                }}>Restore as draft</button
              >{/if}
            <button class="danger" data-testid="delete-script" onclick={() => attempt(remove)}
              ><Icon name="Trash2" size={14} />Delete action</button
            >
          </aside>
        {/if}
      </div>
    {:else if view === 'Library'}
      <div class="intro">
        <div class="bigico"><Icon name="Command" size={30} /></div>
        <h1>Make the page yours.</h1>
        <p>
          {#if shortcuts._execute_action}Press <kbd>{shortcuts._execute_action}</kbd>{:else}Click
            the PageChord icon{/if} on a web page to find actions for what’s in front of you.
        </p>
        <div class="buttons">
          <button class="primary" onclick={() => show('Discover')}>Explore 42 actions</button
          ><button onclick={() => open(blank(), true)}>New script</button>
        </div>
        {#if onboard}
          <div class="panel">
            <div class="flex">
              <h3 class="grow">Try these first</h3>
              <button
                aria-label="Dismiss tips"
                class="bare"
                onclick={() => {
                  onboard = false;
                  void chrome.storage.local.set({ welcomed: true });
                }}><Icon name="X" /></button
              >
            </div>
            {#each scripts.filter( (s) => ['markdown', 'tables', 'outline'].includes(slug(s)) ) as s (s.id)}<button
                class="action"
                onclick={() => open(s)}
                ><span class="tile"><Icon name={s.icon} /></span><span class="grow"
                  ><strong>{s.name}</strong><small>{s.notes}</small></span
                ><Icon name="ChevronRight" /></button
              >{/each}
          </div>
        {/if}
      </div>
    {:else if view === 'Discover'}
      <div class="pad wide">
        <h1>Discover</h1>
        <p>42 built-in actions. No account needed.</p>
        <label class="search"
          ><Icon name="Search" /><input
            type="search"
            aria-label="Search actions"
            placeholder="Find an action"
            bind:value={filter}
          /></label
        >
        <div class="buttons">
          {#each ['All', ...new Set(scripts
                .filter(built)
                .map((s) => s.collection!))] as name (name)}<button
              class:active={group === name}
              onclick={() => (group = name)}>{name}</button
            >{/each}
        </div>
        <div class="discover">
          {#each display.filter(built) as s (s.id)}
            <button onclick={() => open(s)}
              ><span class="tile"><Icon name={s.icon} /></span><strong>{s.name}</strong><small
                >{s.notes}</small
              ></button
            >
          {:else}<p>No matching actions.</p>{/each}
        </div>
      </div>
    {:else if view === 'Automations'}
      <div class="pad">
        <h1>Automations</h1>
        <p>
          Run a saved action after a matching site finishes loading. Only grant access to sites you
          trust.
        </p>
        <label class="check panel"
          ><input
            type="checkbox"
            data-testid="autorun-toggle"
            bind:checked={settings.autoRun}
            onchange={() => attempt(persist)}
          />Enable automatic actions</label
        >
        <div class="panel">
          <label
            >Website<input
              bind:value={pattern}
              placeholder="example.com"
              data-testid="rule-pattern"
            /></label
          >
          <label
            >Action<select bind:value={ruleId} data-testid="rule-script"
              ><option value="">Choose an action</option
              >{#each scripts.filter((s) => !built(s) || ['sticky', 'outline', 'typography', 'speed', 'loop', 'grid'].includes(slug(s))) as s (s.id)}<option
                  value={s.id}>{s.name}</option
                >{/each}</select
            ></label
          >
          <button class="primary" data-testid="add-rule" onclick={() => attempt(addRule)}
            >Add rule</button
          >
        </div>
        {#each rules as r (r.id)}
          <div class="flex" data-testid="rule-row">
            <label class="check grow"
              ><input
                type="checkbox"
                checked={r.enabled}
                onchange={() =>
                  attempt(async () => {
                    if (
                      !r.enabled &&
                      !(await chrome.permissions.request({ origins: [toOriginPattern(r.pattern)] }))
                    ) {
                      await refresh();
                      throw Error('Access required.');
                    }
                    await saveRules(
                      rules.map((a) => (a.id === r.id ? { ...a, enabled: !a.enabled } : a)),
                    );
                    await refresh();
                  })}
              />{r.pattern} · {scripts.find((s) => s.id === r.scriptId)?.name ||
                'Missing action'}</label
            >
            <button
              onclick={() =>
                attempt(async () => {
                  await saveRules(rules.filter((a) => a.id !== r.id));
                  await refresh();
                })}>Remove</button
            >
          </div>
        {:else}<p>No rules yet.</p>{/each}
      </div>
    {:else}
      <div class="pad">
        <h1>Settings</h1>
        <div class="panel">
          <label
            >Appearance<select bind:value={settings.theme} onchange={() => attempt(persist)}
              ><option value="system">System</option><option value="light">Light</option><option
                value="dark">Dark</option
              ></select
            ></label
          >
          <label class="check"
            ><input
              type="checkbox"
              bind:checked={settings.grid}
              onchange={() => attempt(persist)}
            />Compact palette</label
          >
          <label class="check"
            ><input
              type="checkbox"
              bind:checked={settings.formatOnSave}
              onchange={() => attempt(persist)}
            />Format JavaScript on save</label
          >
        </div>
        <div class="panel">
          <h3>Keyboard shortcuts</h3>
          {#each Object.entries(shortcuts) as [name, binding] (name)}<div class="flex">
              <span class="grow"
                >{name === '_execute_action'
                  ? 'Open palette'
                  : name === 'overlay'
                    ? 'Open over page'
                    : name.replace('run-slot-', 'Action slot ')}</span
              ><kbd>{binding || 'Not assigned'}</kbd>
            </div>{/each}
          <button onclick={() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}
            >Customize shortcuts</button
          >
        </div>
        <div class="panel">
          <h3>User scripts · {available ? 'Enabled' : 'Off'}</h3>
          <p>
            Chrome requires “Allow User Scripts” for your own JavaScript. Built-in actions work
            without this switch.
          </p>
          <button
            onclick={() =>
              chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id })}
            >Open extension settings</button
          >
        </div>
        <div class="panel">
          <h3>Storage · {usage}</h3>
          <p>
            Chrome can sync small actions. Drafts, history, comparison results and large script
            bodies stay on this device.
          </p>
          <button onclick={backup}>Export JSON</button><button
            onclick={() =>
              attempt(async () => {
                const data = await chrome.storage.local.get('backupV1');
                if (!data.backupV1) throw Error('No legacy backup on this device.');
                download(JSON.stringify(data.backupV1), 'bookmarklet-plus-v1.json');
              })}>Export pre-upgrade backup</button
          >
        </div>
      </div>
    {/if}
  </main>
</div>
{#if modal}
  <div class="shade">
    <div class="dialog" role="dialog" aria-modal="true" aria-label="Review import">
      <h2>Review import</h2>
      <p>Only import code you trust. Existing versions are kept unless you choose Replace.</p>
      {#each incoming as row, i (i)}
        <div class="flex">
          <details class="grow">
            <summary>{row.s.name} · {row.conflict ? 'Existing' : 'New'}</summary>
            <pre>{row.s.recipe ? JSON.stringify(row.s.recipe) : row.s.code}</pre>
          </details>
          <select class="half" aria-label={'Import ' + row.s.name} bind:value={row.mode}
            >{#if row.conflict}<option>Keep existing</option><option>Duplicate</option><option
                >Replace</option
              >{:else}<option>Import</option><option>Skip</option>{/if}</select
          >
        </div>
      {/each}
      {#if inRules.length}<label class="check"
          ><input type="checkbox" bind:checked={takeRules} />Import matching rules disabled ({inRules.length})</label
        >{/if}
      <div class="buttons">
        <button onclick={cancelImport}>Cancel</button><button
          class="primary"
          onclick={() => attempt(finish)}>Apply import</button
        >
      </div>
    </div>
  </div>
{/if}
{#if status}<div class="toast" class:error={failed} role="status" data-testid="notice">
    {status}
  </div>{/if}
