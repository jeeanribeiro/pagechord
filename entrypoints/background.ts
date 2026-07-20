import { executeOnTab } from '../lib/exec';
import { galleryScripts } from '../lib/gallery';
import type { BgRequest, BgResponse } from '../lib/messages';
import { findMatchingRules, hostFromUrl } from '../lib/rules';
import {
  getRules,
  getScript,
  getSettings,
  isSeeded,
  listScripts,
  markSeeded,
  newId,
  saveScript,
} from '../lib/storage';
import type { Bookmarklet, RunOutcome } from '../lib/types';

const MENU_ROOT = 'bp-root';

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener((details) => {
    void (async () => {
      if (details.reason === 'install') {
        await seedGallery();
      }
      await rebuildContextMenu();
    })();
  });

  chrome.runtime.onStartup.addListener(() => {
    void rebuildContextMenu();
  });

  chrome.runtime.onMessage.addListener(
    (message: BgRequest, sender, sendResponse: (response: BgResponse) => void) => {
      void handleMessage(message, sender.tab?.id).then(
        (data) => sendResponse({ ok: true, data }),
        (error: unknown) =>
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          }),
      );
      return true;
    },
  );

  chrome.commands.onCommand.addListener((command, tab) => {
    const match = /^run-slot-(\d)$/.exec(command);
    if (!match) return;
    const slot = Number(match[1]);
    void runSlot(slot, tab?.id);
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const id = String(info.menuItemId);
    if (!id.startsWith('bp-run:') || tab?.id === undefined) return;
    void runScriptById(id.slice('bp-run:'.length), tab.id, false);
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (Object.keys(changes).some((key) => key.startsWith('script:'))) {
      scheduleMenuRebuild();
    }
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete') return;
    void autoRun(tabId, tab.url ?? '');
  });
});

async function handleMessage(
  message: BgRequest,
  senderTabId: number | undefined,
): Promise<RunOutcome> {
  switch (message.type) {
    case 'run-script': {
      const tab = await resolveTargetTab(message.tabId, senderTabId);
      if (tab.id === undefined) throw new Error('Target tab has no id.');
      return runScriptById(message.scriptId, tab.id, message.capture === true);
    }
    case 'run-code': {
      const tab = await resolveTargetTab(message.tabId, senderTabId);
      if (tab.id === undefined) throw new Error('Target tab has no id.');
      return executeOnTab(tab.id, message.code, message.world, message.capture === true);
    }
  }
}

async function runScriptById(
  scriptId: string,
  tabId: number,
  capture: boolean,
): Promise<RunOutcome> {
  const script = await getScript(scriptId);
  if (!script) throw new Error(`Script ${scriptId} not found.`);
  const outcome = await executeOnTab(tabId, script.code, script.world, capture);
  if (outcome.ok) {
    await saveScript({
      ...script,
      runCount: script.runCount + 1,
      lastRunAt: Date.now(),
    });
  }
  return outcome;
}

async function runSlot(slot: number, tabId: number | undefined): Promise<void> {
  const scripts = await listScripts();
  const script = scripts.find((s) => s.slot === slot);
  if (!script) return;
  const tab = tabId !== undefined ? await chrome.tabs.get(tabId) : await resolveTargetTab();
  if (tab.id === undefined) return;
  await runScriptById(script.id, tab.id, false);
}

/**
 * Picks the tab a palette-run should target. Normally that is the active tab;
 * when the palette itself is open as a tab (pinned, or during tests) the
 * sender's own tab is excluded and the most recently used web tab is used
 * instead. The sender tab id is only set when the message comes from an
 * extension page loaded as a tab — a real action popup has no tab.
 */
async function resolveTargetTab(
  preferredTabId?: number,
  senderTabId?: number,
): Promise<chrome.tabs.Tab> {
  if (preferredTabId !== undefined) {
    return chrome.tabs.get(preferredTabId);
  }
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (active && active.id !== senderTabId && isRunnableTab(active)) return active;

  const tabs = await chrome.tabs.query({});
  const candidates = tabs
    .filter((tab) => tab.id !== senderTabId && isRunnableTab(tab))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  const best = candidates[0];
  if (!best) throw new Error('No web page tab found to run on.');
  return best;
}

function isRunnableTab(tab: chrome.tabs.Tab): boolean {
  if (tab.id === undefined) return false;
  const url = tab.url ?? tab.pendingUrl;
  // Without the "tabs" permission most URLs are hidden from us; those tabs
  // are regular web pages, which is exactly what we want to target.
  if (url === undefined) return true;
  return /^(https?|file):/.test(url);
}

async function seedGallery(): Promise<void> {
  if (await isSeeded()) return;
  const existing = await listScripts();
  if (existing.length === 0) {
    for (const script of galleryScripts(() => newId())) {
      await saveScript(script);
    }
  }
  await markSeeded();
}

let menuRebuildTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleMenuRebuild(): void {
  clearTimeout(menuRebuildTimer);
  menuRebuildTimer = setTimeout(() => void rebuildContextMenu(), 250);
}

async function rebuildContextMenu(): Promise<void> {
  await chrome.contextMenus.removeAll();
  const scripts = await listScripts();
  if (scripts.length === 0) return;
  chrome.contextMenus.create({
    id: MENU_ROOT,
    title: 'Run bookmarklet',
    contexts: ['page', 'selection'],
  });
  const pinned = scripts.filter((s) => s.pinned);
  const shown: Bookmarklet[] = (pinned.length > 0 ? pinned : scripts).slice(0, 12);
  for (const script of shown) {
    chrome.contextMenus.create({
      id: `bp-run:${script.id}`,
      parentId: MENU_ROOT,
      title: `${script.icon} ${script.name}`,
      contexts: ['page', 'selection'],
    });
  }
}

async function autoRun(tabId: number, url: string): Promise<void> {
  const host = hostFromUrl(url);
  if (!host) return;
  const settings = await getSettings();
  if (!settings.autoRun) return;
  const rules = findMatchingRules(await getRules(), host);
  if (rules.length === 0) return;

  const originPattern = originPatternForUrl(url);
  if (!originPattern) return;
  const granted = await chrome.permissions.contains({ origins: [originPattern] });
  if (!granted) return;

  for (const rule of rules) {
    const script = await getScript(rule.scriptId);
    if (!script) continue;
    await executeOnTab(tabId, script.code, script.world, false);
  }
}

/** Match pattern covering the URL's scheme+host (ports are not part of match patterns). */
function originPatternForUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `${u.protocol}//${u.hostname}/*`;
  } catch {
    return null;
  }
}
