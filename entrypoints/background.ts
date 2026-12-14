import {
  errorText,
  library,
  migrate,
  slug,
  target,
  type Parameter,
  type Result,
  type Target,
} from '../lib/actions';
import { pageAction } from '../lib/page';
import { executeOnTab } from '../lib/exec';
import { getRules, getSettings } from '../lib/storage';
import { findMatchingRules, hostFromUrl, hasSiteAccess } from '../lib/rules';
import type { Bookmarklet } from '../lib/types';

async function execute(t: Target, s: Bookmarklet, param: Parameter = {}, test = false) {
  const tab = await chrome.tabs.get(t.id);
  if (!t.doc || tab.url !== t.ctx.url) throw Error('The target changed. Choose the page again.');
  if (s.missing) throw Error('Code is only available on the original device.');
  let result: Result;
  if (s.kind === 'builtin' || s.recipe) {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: t.id, documentIds: [t.doc] },
      func: pageAction,
      args: [slug(s) || s.id, { ...param, recipe: s.recipe ?? param.recipe }],
    });
    if (!r?.result || r.result.error)
      throw Error(r?.result?.error || 'Page changed. Choose it again.');
    result = r.result;
  } else result = await executeOnTab(t, s.code, s.world, param.value);
  if (!test) {
    const k = 'usage:' + s.id;
    const old = (await chrome.storage.local.get(k))[k] as { count: number } | undefined;
    await chrome.storage.local.set({
      [k]: { count: (old?.count || s.runCount) + 1, at: Date.now() },
    });
  }
  return result;
}
async function show(t: Target, action?: string, result?: Result) {
  const token = crypto.randomUUID();
  await chrome.storage.session.set({ ['overlay:' + token]: { t, action, result } });
  await chrome.scripting.executeScript({
    target: { tabId: t.id, documentIds: [t.doc] },
    func: (url: string) => {
      document.querySelector('[data-pagechord="panel"]')?.remove();
      const host = document.createElement('div');
      host.dataset.pagechord = 'panel';
      host.style.cssText =
        'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;background:#08051d42!important;display:block!important;';
      const shadow = host.attachShadow({ mode: 'closed' });
      const frame = document.createElement('iframe');
      frame.style.cssText =
        'position:absolute;top:8%;left:50%;transform:translateX(-50%);border:none;width:min(420px,98vw);height:min(580px,90vh);border-radius:18px;box-shadow:0 25px 100px #0e092a55;';
      frame.src = url;
      frame.title = 'PageChord';
      host.onclick = (e) => {
        if (e.composedPath()[0] === host) host.remove();
      };
      shadow.append(frame);
      document.documentElement.append(host);
    },
    args: [chrome.runtime.getURL('popup.html') + '#' + token],
  });
}
async function shortcut(tabId: number, match: (s: Bookmarklet) => boolean) {
  const t = await target(tabId);
  const s = (await library()).find(match);
  await show(t, s?.id);
}
async function menus() {
  await chrome.contextMenus.removeAll();
  const pinned = (await library()).filter((s) => s.pinned).slice(0, 12);
  chrome.contextMenus.create({
    id: 'open',
    title: 'Open PageChord',
    contexts: ['page', 'selection', 'link', 'image', 'video'],
  });
  pinned.forEach((s) =>
    chrome.contextMenus.create({
      id: 'pin:' + s.id,
      title: s.name,
      contexts: ['page', 'selection'],
    }),
  );
}
async function auto(tabId: number, url: string) {
  const host = hostFromUrl(url);
  if (!host || !(await getSettings()).autoRun) return;
  const rules = findMatchingRules(await getRules(), host);
  if (!rules.length) return;
  if (!(await hasSiteAccess(host))) return;
  const t = await target(tabId);
  if (t.ctx.url !== url) return;
  const scripts = await library();
  for (const rule of rules) {
    const s = scripts.find((item) => item.id === rule.scriptId);
    if (s) await execute(t, s, {}).catch(() => {});
  }
}
export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    void migrate().then(menus);
  });
  chrome.runtime.onStartup.addListener(() => void menus());
  let timer: ReturnType<typeof setTimeout>;
  chrome.storage.onChanged.addListener((changes) => {
    if (Object.keys(changes).some((k) => k === 'favorites' || k.startsWith('script:'))) {
      clearTimeout(timer);
      timer = setTimeout(() => void menus(), 300);
    }
  });
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('')))
      return;
    const handle = async () => {
      if (m.type === 'overlay') {
        const key = 'overlay:' + m.token;
        const info = (await chrome.storage.session.get(key))[key] as { t: Target } | undefined;
        if (!info || info.t.id !== sender.tab?.id) throw Error('No active overlay.');
        await chrome.storage.session.remove(key);
        return info;
      }
      if (m.type === 'close' && sender.tab?.id)
        return chrome.scripting.executeScript({
          target: { tabId: sender.tab.id },
          func: () => document.querySelector('[data-pagechord="panel"]')?.remove(),
        });
      if (m.type === 'action') {
        const task = execute(m.target, m.action, m.param, m.test);
        return Promise.race([
          task,
          new Promise((_, reject) =>
            setTimeout(() => reject(Error('Timed out. The action may still be running.')), 50000),
          ),
        ]);
      }
    };
    void handle().then(
      (data) => respond({ ok: true, data }),
      (e) => respond({ ok: false, error: errorText(e) }),
    );
    return true;
  });
  chrome.contextMenus.onClicked.addListener((i, tab) => {
    if (tab?.id) void shortcut(tab.id, (s) => 'pin:' + s.id === i.menuItemId).catch(() => {});
  });
  chrome.commands.onCommand.addListener((cmd, tab) => {
    if (tab?.id && cmd !== '_execute_action')
      void shortcut(tab.id, (s) => !!s.slot && cmd === 'run-slot-' + s.slot).catch(() => {});
  });
  chrome.tabs.onUpdated.addListener((id, change, tab) => {
    if (change.status === 'complete' && tab.url) void auto(id, tab.url).catch(() => {});
  });
});
