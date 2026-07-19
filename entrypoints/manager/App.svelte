<script lang="ts">
  import { encodeBookmarklet } from '../../lib/bookmarklet';
  import CodeEditor from '../../lib/components/CodeEditor.svelte';
  import { getUserScriptsApi } from '../../lib/exec';
  import { fuzzyFilter } from '../../lib/fuzzy';
  import {
    candidatesToScripts,
    findBookmarklets,
    parseImport,
    serializeExport,
  } from '../../lib/importer';
  import { sendToBackground } from '../../lib/messages';
  import { normalizeHostPattern, toOriginPattern } from '../../lib/rules';
  import {
    deleteScript,
    getRules,
    getSettings,
    getSyncUsage,
    listScripts,
    newId,
    saveRules,
    saveScript,
    saveSettings,
    type SyncUsage,
  } from '../../lib/storage';
  import type { AutoRunRule, Bookmarklet, RunOutcome, Settings } from '../../lib/types';
  import { createBookmarklet, DEFAULT_SETTINGS } from '../../lib/types';

  type View = 'editor' | 'rules' | 'settings';

  let scripts = $state<Bookmarklet[]>([]);
  let rules = $state<AutoRunRule[]>([]);
  let settings = $state<Settings>({ ...DEFAULT_SETTINGS });
  let usage = $state<SyncUsage>({ bytesInUse: 0, quota: 102400 });
  let view = $state<View>('editor');
  let draft = $state<Bookmarklet | null>(null);
  let tagsInput = $state('');
  let search = $state('');
  let activeTag = $state<string | null>(null);
  let savedSnapshot = $state('');
  let runOutcome = $state<RunOutcome | null>(null);
  let runBusy = $state(false);
  let notice = $state<{ kind: 'ok' | 'error'; text: string } | null>(null);
  let allSitesGranted = $state(false);
  let fileInput = $state<HTMLInputElement>();
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;

  const cspProof = getUserScriptsApi() !== null;

  const filtered = $derived.by(() => {
    const base = activeTag ? scripts.filter((s) => s.tags.includes(activeTag ?? '')) : scripts;
    return fuzzyFilter(base, search, (s) => `${s.name} ${s.tags.join(' ')}`);
  });

  const allTags = $derived([...new Set(scripts.flatMap((s) => s.tags))].sort());

  const dirty = $derived(draft !== null && snapshot() !== savedSnapshot);

  function snapshot(): string {
    if (!draft) return '';
    return JSON.stringify({ ...draft, tags: parseTags(tagsInput) });
  }

  function parseTags(input: string): string[] {
    return [
      ...new Set(
        input
          .split(',')
          .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
          .filter((t) => t.length > 0),
      ),
    ];
  }

  function flash(kind: 'ok' | 'error', text: string) {
    notice = { kind, text };
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = null), 3500);
  }

  async function refresh() {
    [scripts, rules, settings, usage] = await Promise.all([
      listScripts(),
      getRules(),
      getSettings(),
      getSyncUsage(),
    ]);
    allSitesGranted = await chrome.permissions.contains({ origins: ['*://*/*'] });
  }

  $effect(() => {
    void (async () => {
      await refresh();
      const match = /^#\/edit\/(.+)$/.exec(location.hash);
      if (match && match[1]) {
        const target = scripts.find((s) => s.id === match[1]);
        if (target) select(target);
      }
    })();
  });

  function select(script: Bookmarklet) {
    draft = structuredClone($state.snapshot(script)) as Bookmarklet;
    tagsInput = script.tags.join(', ');
    runOutcome = null;
    view = 'editor';
    savedSnapshot = snapshot();
  }

  function newScript() {
    const fresh = createBookmarklet({
      id: newId(),
      name: 'New bookmarklet',
      code: "// Write JavaScript here, then hit Save.\nconsole.log('Hello from Bookmarklet+');",
    });
    draft = fresh;
    tagsInput = '';
    runOutcome = null;
    view = 'editor';
    savedSnapshot = '';
  }

  async function save() {
    if (!draft) return;
    if (draft.name.trim().length === 0) {
      flash('error', 'Give the script a name first.');
      return;
    }
    let code = draft.code;
    if (settings.formatOnSave) {
      try {
        code = await formatCode(code);
      } catch (error) {
        flash(
          'error',
          `Syntax error: ${error instanceof Error ? error.message.split('\n')[0] : error}`,
        );
        return;
      }
    }
    const toSave: Bookmarklet = {
      ...$state.snapshot(draft),
      code,
      name: draft.name.trim(),
      tags: parseTags(tagsInput),
      updatedAt: Date.now(),
    };
    // A command slot can only point at one script.
    if (toSave.slot !== null) {
      for (const other of scripts) {
        if (other.id !== toSave.id && other.slot === toSave.slot) {
          await saveScript({ ...other, slot: null, updatedAt: Date.now() });
        }
      }
    }
    await saveScript(toSave);
    await refresh();
    select(toSave);
    flash('ok', `Saved "${toSave.name}".`);
  }

  async function formatCode(code: string): Promise<string> {
    const [prettier, babel, estree] = await Promise.all([
      import('prettier/standalone'),
      import('prettier/plugins/babel'),
      import('prettier/plugins/estree'),
    ]);
    const formatted = await prettier.format(code, {
      parser: 'babel',
      plugins: [babel.default, estree.default],
      singleQuote: true,
      printWidth: 90,
    });
    return formatted.trimEnd();
  }

  async function remove() {
    if (!draft) return;
    if (!confirm(`Delete "${draft.name}"? This cannot be undone.`)) return;
    await deleteScript(draft.id);
    rules = rules.filter((r) => r.scriptId !== draft?.id);
    await saveRules($state.snapshot(rules));
    draft = null;
    await refresh();
    flash('ok', 'Deleted.');
  }

  async function testRun() {
    if (!draft || runBusy) return;
    runBusy = true;
    runOutcome = null;
    try {
      runOutcome = await sendToBackground({
        type: 'run-code',
        code: draft.code,
        world: draft.world,
        capture: true,
      });
    } catch (error) {
      runOutcome = {
        ok: false,
        via: null,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      runBusy = false;
    }
  }

  async function copyAsUrl() {
    if (!draft) return;
    await navigator.clipboard.writeText(encodeBookmarklet(draft.code));
    flash('ok', 'Copied as javascript: URL.');
  }

  async function importFromBookmarks() {
    const granted = await chrome.permissions.request({ permissions: ['bookmarks'] });
    if (!granted) {
      flash('error', 'Bookmarks permission is needed to scan your bookmarks bar.');
      return;
    }
    const tree = await chrome.bookmarks.getTree();
    const candidates = findBookmarklets(tree);
    const fresh = candidatesToScripts(candidates, $state.snapshot(scripts) as Bookmarklet[]);
    for (const script of fresh) await saveScript(script);
    await refresh();
    if (fresh.length > 0) {
      flash('ok', `Imported ${fresh.length} bookmarklet${fresh.length === 1 ? '' : 's'} 🎉`);
    } else if (candidates.length > 0) {
      flash('ok', 'All of your bookmarklets are already imported.');
    } else {
      flash('error', 'No javascript: bookmarks found in your bookmarks.');
    }
  }

  function exportJson() {
    const json = serializeExport($state.snapshot(scripts) as Bookmarklet[], $state.snapshot(rules));
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bookmarklet-plus-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJson(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const parsed = parseImport(await file.text());
      for (const script of parsed.scripts) await saveScript(script);
      if (parsed.rules.length > 0) {
        const merged = [
          ...rules.filter((r) => !parsed.rules.some((n) => n.id === r.id)),
          ...parsed.rules,
        ];
        await saveRules(merged);
      }
      await refresh();
      flash(
        'ok',
        `Imported ${parsed.scripts.length} script${parsed.scripts.length === 1 ? '' : 's'}.`,
      );
    } catch (error) {
      flash('error', error instanceof Error ? error.message : String(error));
    }
  }

  // ----- auto-run rules -----
  let rulePattern = $state('');
  let ruleScriptId = $state('');

  async function addRule() {
    const pattern = normalizeHostPattern(rulePattern);
    if (!pattern) {
      flash('error', 'Enter a host like "example.com" or "*.example.com".');
      return;
    }
    if (!ruleScriptId) {
      flash('error', 'Pick a script for the rule.');
      return;
    }
    const granted = await chrome.permissions.request({ origins: [toOriginPattern(pattern)] });
    if (!granted) {
      flash('error', 'Site access is required for auto-run on that host.');
      return;
    }
    rules = [...rules, { id: newId(), scriptId: ruleScriptId, pattern, enabled: true }];
    await saveRules($state.snapshot(rules));
    rulePattern = '';
    flash('ok', `Auto-run rule added for ${pattern}.`);
  }

  async function toggleRule(rule: AutoRunRule) {
    rules = rules.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r));
    await saveRules($state.snapshot(rules));
  }

  async function removeRule(rule: AutoRunRule) {
    rules = rules.filter((r) => r.id !== rule.id);
    await saveRules($state.snapshot(rules));
  }

  async function persistSettings() {
    await saveSettings($state.snapshot(settings));
  }

  async function grantAllSites() {
    allSitesGranted = await chrome.permissions.request({ origins: ['*://*/*'] });
    if (allSitesGranted) flash('ok', 'Access to all sites granted.');
  }

  function scriptName(id: string): string {
    return scripts.find((s) => s.id === id)?.name ?? '(deleted script)';
  }

  function onKeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key === 's') {
      event.preventDefault();
      if (view === 'editor' && draft) void save();
    }
  }

  const usagePercent = $derived(Math.min(100, Math.round((usage.bytesInUse / usage.quota) * 100)));
</script>

<svelte:window onkeydown={onKeydown} />

<div class="flex h-screen bg-ink-950 text-ink-100">
  <!-- ============ sidebar ============ -->
  <aside class="flex w-80 shrink-0 flex-col border-r border-ink-800 bg-ink-900">
    <header class="flex items-center gap-2.5 border-b border-ink-800 px-4 py-3.5">
      <div
        class="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-spark-500 to-glow-500 text-lg font-bold text-white"
      >
        +
      </div>
      <div>
        <h1 class="text-sm font-semibold tracking-tight">
          Bookmarklet<span class="text-glow-500">+</span>
        </h1>
        <p class="text-[11px] text-ink-400">{scripts.length} scripts · everything local</p>
      </div>
    </header>

    <div class="flex gap-2 p-3">
      <input
        bind:value={search}
        type="text"
        placeholder="Search…"
        data-testid="manager-search"
        class="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-950 px-3 py-1.5 text-sm placeholder:text-ink-600 focus:border-glow-600 focus:outline-none"
      />
      <button
        onclick={newScript}
        data-testid="new-script"
        class="rounded-lg bg-gradient-to-br from-spark-500 to-glow-500 px-3 py-1.5 text-sm font-semibold text-white transition hover:brightness-110"
      >
        New
      </button>
    </div>

    {#if allTags.length > 0}
      <div class="flex flex-wrap gap-1.5 px-3 pb-2">
        {#each allTags as tag (tag)}
          <button
            class="rounded-full border px-2 py-0.5 text-[11px] transition {activeTag === tag
              ? 'border-glow-600 bg-glow-600/20 text-glow-500'
              : 'border-ink-700 text-ink-400 hover:border-ink-600 hover:text-ink-300'}"
            onclick={() => (activeTag = activeTag === tag ? null : tag)}
          >
            #{tag}
          </button>
        {/each}
      </div>
    {/if}

    <nav class="min-h-0 flex-1 overflow-y-auto px-2 pb-2" data-testid="script-list">
      {#each filtered as entry (entry.item.id)}
        <button
          class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition
            {draft?.id === entry.item.id ? 'bg-ink-800 ring-1 ring-ink-700' : 'hover:bg-ink-850'}"
          onclick={() => select(entry.item)}
          data-testid="script-item"
          data-name={entry.item.name}
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink-850 text-base ring-1 ring-ink-700"
          >
            {entry.item.icon}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px] font-medium">{entry.item.name}</span>
            <span class="block truncate text-[11px] text-ink-400">
              {entry.item.runCount > 0 ? `${entry.item.runCount} runs` : 'never run'}
              {entry.item.world === 'ISOLATED' ? ' · isolated' : ''}
            </span>
          </span>
          {#if entry.item.pinned}<span class="text-xs text-amber-400">★</span>{/if}
        </button>
      {/each}
      {#if filtered.length === 0}
        <p class="px-3 py-6 text-center text-xs text-ink-400">Nothing matches.</p>
      {/if}
    </nav>

    <footer class="space-y-1.5 border-t border-ink-800 p-3">
      <button
        onclick={importFromBookmarks}
        data-testid="import-bookmarks"
        class="w-full rounded-lg border border-glow-600/40 bg-glow-600/10 px-3 py-2 text-left text-[13px] font-medium text-glow-500 transition hover:bg-glow-600/20"
      >
        ✨ Import from bookmarks bar
      </button>
      <div class="flex gap-1.5">
        <button
          onclick={exportJson}
          class="flex-1 rounded-lg border border-ink-700 px-2 py-1.5 text-xs text-ink-300 transition hover:bg-ink-800"
        >
          Export JSON
        </button>
        <button
          onclick={() => fileInput?.click()}
          class="flex-1 rounded-lg border border-ink-700 px-2 py-1.5 text-xs text-ink-300 transition hover:bg-ink-800"
        >
          Import JSON
        </button>
        <input
          bind:this={fileInput}
          type="file"
          accept=".json"
          class="hidden"
          onchange={importJson}
        />
      </div>
      <div class="flex gap-1.5 pt-1">
        <button
          class="flex-1 rounded-lg px-2 py-1.5 text-xs transition {view === 'rules'
            ? 'bg-ink-800 text-ink-100'
            : 'text-ink-400 hover:bg-ink-800'}"
          onclick={() => (view = 'rules')}
          data-testid="nav-rules"
        >
          ⚙ Auto-run
        </button>
        <button
          class="flex-1 rounded-lg px-2 py-1.5 text-xs transition {view === 'settings'
            ? 'bg-ink-800 text-ink-100'
            : 'text-ink-400 hover:bg-ink-800'}"
          onclick={() => (view = 'settings')}
          data-testid="nav-settings"
        >
          ☰ Settings
        </button>
      </div>
    </footer>
  </aside>

  <!-- ============ main pane ============ -->
  <main class="flex min-w-0 flex-1 flex-col">
    {#if notice}
      <div
        class="absolute top-4 right-4 z-50 rounded-lg border px-4 py-2 text-sm shadow-xl {notice.kind ===
        'ok'
          ? 'border-emerald-500/40 bg-emerald-950 text-emerald-300'
          : 'border-rose-500/40 bg-rose-950 text-rose-300'}"
        data-testid="notice"
      >
        {notice.text}
      </div>
    {/if}

    {#if view === 'editor' && draft}
      <div class="flex items-center gap-3 border-b border-ink-800 px-5 py-3">
        <input
          bind:value={draft.icon}
          maxlength="4"
          title="Icon (emoji)"
          data-testid="field-icon"
          class="w-12 rounded-lg border border-ink-700 bg-ink-900 px-1 py-1.5 text-center text-lg focus:border-glow-600 focus:outline-none"
        />
        <input
          bind:value={draft.name}
          placeholder="Script name"
          data-testid="field-name"
          class="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-[15px] font-medium focus:border-glow-600 focus:outline-none"
        />
        {#if dirty}<span class="text-xs text-amber-400" data-testid="dirty-dot">● unsaved</span
          >{/if}
        <button
          onclick={() => void testRun()}
          disabled={runBusy}
          data-testid="test-run"
          class="rounded-lg border border-ink-700 px-3.5 py-2 text-sm font-medium text-ink-300 transition hover:bg-ink-800 disabled:opacity-50"
        >
          {runBusy ? 'Running…' : '▶ Test run'}
        </button>
        <button
          onclick={() => void save()}
          data-testid="save-script"
          class="rounded-lg bg-gradient-to-br from-spark-500 to-glow-500 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
        >
          Save
        </button>
      </div>

      <div class="grid min-h-0 flex-1 grid-cols-[1fr_280px]">
        <section class="flex min-h-0 flex-col border-r border-ink-800">
          <div class="min-h-0 flex-1 overflow-hidden bg-ink-900/50 [&>div]:h-full">
            <CodeEditor bind:value={draft.code} />
          </div>

          {#if runOutcome}
            <div
              class="max-h-44 shrink-0 overflow-y-auto border-t border-ink-800 bg-ink-900 px-4 py-2.5 font-mono text-xs"
              data-testid="run-output"
            >
              <p class={runOutcome.ok ? 'text-emerald-400' : 'text-rose-400'}>
                {runOutcome.ok
                  ? `✓ ran via ${runOutcome.via === 'userScripts' ? 'userScripts (CSP-proof)' : 'scripting API'}`
                  : `✗ ${runOutcome.error ?? 'failed'}`}
              </p>
              {#each runOutcome.logs ?? [] as log, i (i)}
                <p
                  class="mt-1 {log.level === 'error'
                    ? 'text-rose-300'
                    : log.level === 'warn'
                      ? 'text-amber-300'
                      : 'text-ink-300'}"
                >
                  <span class="text-ink-600">console.{log.level}</span>
                  {log.text}
                </p>
              {/each}
              {#if runOutcome.result}
                <p class="mt-1 text-ink-400">→ {runOutcome.result}</p>
              {/if}
            </div>
          {/if}
        </section>

        <aside class="space-y-4 overflow-y-auto p-4 text-sm">
          <div>
            <label
              class="mb-1 block text-[11px] font-semibold tracking-widest text-ink-600 uppercase"
              for="tags"
            >
              Tags
            </label>
            <input
              id="tags"
              bind:value={tagsInput}
              placeholder="dev, cleanup"
              data-testid="field-tags"
              class="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm focus:border-glow-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              class="mb-1 block text-[11px] font-semibold tracking-widest text-ink-600 uppercase"
              for="notes"
            >
              Notes
            </label>
            <textarea
              id="notes"
              bind:value={draft.notes}
              rows="4"
              placeholder="What does this script do?"
              data-testid="field-notes"
              class="w-full resize-none rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm focus:border-glow-600 focus:outline-none"
            ></textarea>
          </div>

          <div>
            <span
              class="mb-1 block text-[11px] font-semibold tracking-widest text-ink-600 uppercase"
            >
              Execution world
            </span>
            <div class="flex rounded-lg border border-ink-700 p-0.5">
              <button
                class="flex-1 rounded-md px-2 py-1.5 text-xs transition {draft.world === 'MAIN'
                  ? 'bg-ink-700 text-ink-100'
                  : 'text-ink-400'}"
                onclick={() => draft && (draft.world = 'MAIN')}
              >
                MAIN
              </button>
              <button
                class="flex-1 rounded-md px-2 py-1.5 text-xs transition {draft.world === 'ISOLATED'
                  ? 'bg-ink-700 text-ink-100'
                  : 'text-ink-400'}"
                onclick={() => draft && (draft.world = 'ISOLATED')}
              >
                ISOLATED
              </button>
            </div>
            <p class="mt-1.5 text-[11px] leading-snug text-ink-400">
              MAIN sees the page's own JavaScript (like a classic bookmarklet). ISOLATED runs in a
              private sandbox next to it.
            </p>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-sm">Pin to top of palette</span>
            <input
              type="checkbox"
              bind:checked={draft.pinned}
              data-testid="field-pinned"
              class="size-4 accent-fuchsia-500"
            />
          </div>

          <div>
            <label
              class="mb-1 block text-[11px] font-semibold tracking-widest text-ink-600 uppercase"
              for="slot"
            >
              Keyboard slot
            </label>
            <select
              id="slot"
              value={draft.slot === null ? '' : String(draft.slot)}
              onchange={(e) => {
                const v = (e.currentTarget as HTMLSelectElement).value;
                if (draft) draft.slot = v === '' ? null : Number(v);
              }}
              class="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm focus:border-glow-600 focus:outline-none"
            >
              <option value="">None</option>
              <option value="1">Slot 1 (Alt+Shift+1)</option>
              <option value="2">Slot 2 (Alt+Shift+2)</option>
              <option value="3">Slot 3</option>
              <option value="4">Slot 4</option>
            </select>
            <p class="mt-1.5 text-[11px] leading-snug text-ink-400">
              Rebind keys under chrome://extensions/shortcuts.
            </p>
          </div>

          <div class="space-y-1.5 border-t border-ink-800 pt-3">
            <button
              onclick={() => void copyAsUrl()}
              class="w-full rounded-lg border border-ink-700 px-3 py-2 text-left text-xs text-ink-300 transition hover:bg-ink-800"
            >
              Copy as javascript: URL
            </button>
            <button
              onclick={() => void remove()}
              data-testid="delete-script"
              class="w-full rounded-lg border border-rose-900 px-3 py-2 text-left text-xs text-rose-400 transition hover:bg-rose-950"
            >
              Delete script
            </button>
          </div>

          <p class="text-[11px] text-ink-600">
            {draft.runCount} runs · updated {new Date(draft.updatedAt).toLocaleDateString()}
          </p>
        </aside>
      </div>
    {:else if view === 'rules'}
      <section class="mx-auto w-full max-w-2xl space-y-5 overflow-y-auto p-8">
        <div>
          <h2 class="text-lg font-semibold">Auto-run rules</h2>
          <p class="mt-1 text-sm text-ink-400">
            Run a script automatically when a page on a matching host finishes loading. Rules are
            opt-in and each host needs explicit site access.
          </p>
        </div>

        <label
          class="flex items-center justify-between rounded-xl border border-ink-800 bg-ink-900 px-4 py-3"
        >
          <span class="text-sm font-medium">Enable auto-run</span>
          <input
            type="checkbox"
            bind:checked={settings.autoRun}
            onchange={persistSettings}
            data-testid="autorun-toggle"
            class="size-4 accent-fuchsia-500"
          />
        </label>

        <div class="rounded-xl border border-ink-800 bg-ink-900 p-4">
          <h3 class="mb-2 text-sm font-medium">Add a rule</h3>
          <div class="flex gap-2">
            <input
              bind:value={rulePattern}
              placeholder="*.example.com"
              data-testid="rule-pattern"
              class="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm focus:border-glow-600 focus:outline-none"
            />
            <select
              bind:value={ruleScriptId}
              data-testid="rule-script"
              class="w-48 rounded-lg border border-ink-700 bg-ink-950 px-2 py-2 text-sm focus:border-glow-600 focus:outline-none"
            >
              <option value="" disabled>Pick a script…</option>
              {#each scripts as s (s.id)}
                <option value={s.id}>{s.icon} {s.name}</option>
              {/each}
            </select>
            <button
              onclick={() => void addRule()}
              data-testid="add-rule"
              class="rounded-lg bg-gradient-to-br from-spark-500 to-glow-500 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
            >
              Add
            </button>
          </div>
        </div>

        {#each rules as rule (rule.id)}
          <div
            class="flex items-center gap-3 rounded-xl border border-ink-800 bg-ink-900 px-4 py-3"
            data-testid="rule-row"
          >
            <input
              type="checkbox"
              checked={rule.enabled}
              onchange={() => void toggleRule(rule)}
              class="size-4 accent-fuchsia-500"
            />
            <code class="rounded bg-ink-950 px-2 py-0.5 text-xs text-glow-500">{rule.pattern}</code>
            <span class="text-xs text-ink-400">runs</span>
            <span class="truncate text-sm">{scriptName(rule.scriptId)}</span>
            <button
              onclick={() => void removeRule(rule)}
              class="ml-auto rounded px-2 py-1 text-xs text-rose-400 hover:bg-rose-950"
            >
              Remove
            </button>
          </div>
        {:else}
          <p class="text-sm text-ink-600">No rules yet.</p>
        {/each}
      </section>
    {:else if view === 'settings'}
      <section class="mx-auto w-full max-w-2xl space-y-5 overflow-y-auto p-8">
        <div>
          <h2 class="text-lg font-semibold">Settings</h2>
          <p class="mt-1 text-sm text-ink-400">
            Everything is stored locally and synced through your browser profile. No servers, no
            analytics.
          </p>
        </div>

        <label
          class="flex items-center justify-between rounded-xl border border-ink-800 bg-ink-900 px-4 py-3"
        >
          <span>
            <span class="block text-sm font-medium">Format on save</span>
            <span class="block text-xs text-ink-400">Run Prettier on the script before saving.</span
            >
          </span>
          <input
            type="checkbox"
            bind:checked={settings.formatOnSave}
            onchange={persistSettings}
            class="size-4 accent-fuchsia-500"
          />
        </label>

        <div class="rounded-xl border border-ink-800 bg-ink-900 px-4 py-3">
          <div class="flex items-center justify-between">
            <span>
              <span class="block text-sm font-medium">CSP-proof engine</span>
              <span class="block text-xs text-ink-400">
                Uses the userScripts API so scripts run even on pages whose CSP blocks eval.
              </span>
            </span>
            <span
              class="rounded-full px-2.5 py-1 text-xs font-semibold {cspProof
                ? 'bg-emerald-950 text-emerald-400'
                : 'bg-amber-950 text-amber-400'}"
              data-testid="csp-engine-status"
            >
              {cspProof ? 'Active' : 'Off'}
            </span>
          </div>
          {#if !cspProof}
            <p class="mt-2 rounded-lg bg-ink-950 px-3 py-2 text-xs leading-relaxed text-ink-300">
              To enable it: open <code class="text-glow-500">chrome://extensions</code>, find
              <strong>Bookmarklet Plus</strong> and turn on <strong>Allow User Scripts</strong>
              (Chrome 138+; on older versions enable Developer Mode). Without it, scripts still run through
              the scripting API, which strict-CSP pages can block.
            </p>
          {/if}
        </div>

        <div
          class="flex items-center justify-between rounded-xl border border-ink-800 bg-ink-900 px-4 py-3"
        >
          <span>
            <span class="block text-sm font-medium">Site access</span>
            <span class="block text-xs text-ink-400">
              Default is on-click only (activeTab). Grant all sites to run on background tabs and
              enable auto-run anywhere.
            </span>
          </span>
          {#if allSitesGranted}
            <span
              class="rounded-full bg-emerald-950 px-2.5 py-1 text-xs font-semibold text-emerald-400"
              >All sites</span
            >
          {:else}
            <button
              onclick={() => void grantAllSites()}
              class="rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 transition hover:bg-ink-800"
            >
              Grant all sites
            </button>
          {/if}
        </div>

        <div class="rounded-xl border border-ink-800 bg-ink-900 px-4 py-3">
          <div class="mb-2 flex items-center justify-between text-sm">
            <span class="font-medium">Sync storage</span>
            <span class="text-xs text-ink-400">
              {(usage.bytesInUse / 1024).toFixed(1)} / {(usage.quota / 1024).toFixed(0)} KB
            </span>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-ink-950">
            <div
              class="h-full rounded-full bg-gradient-to-r from-spark-500 to-glow-500"
              style="width: {usagePercent}%"
            ></div>
          </div>
          <p class="mt-2 text-xs text-ink-400">
            Scripts too big for Chrome sync overflow to local storage automatically.
          </p>
        </div>
      </section>
    {:else}
      <div class="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <div
          class="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-spark-500 to-glow-500 text-3xl font-bold text-white"
        >
          +
        </div>
        <h2 class="text-lg font-semibold">Pick a script to edit</h2>
        <p class="max-w-sm text-sm text-ink-400">
          Select a bookmarklet from the list, create a new one, or import everything from your
          bookmarks bar in one click.
        </p>
        <button
          onclick={importFromBookmarks}
          class="mt-2 rounded-lg bg-gradient-to-br from-spark-500 to-glow-500 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
        >
          ✨ Import from bookmarks bar
        </button>
      </div>
    {/if}
  </main>
</div>
