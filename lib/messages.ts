import type { RunOutcome, World } from './types';

/** Requests handled by the background service worker. */
export type BgRequest =
  | { type: 'run-script'; scriptId: string; tabId?: number; capture?: boolean }
  | { type: 'run-code'; code: string; world: World; tabId?: number; capture?: boolean };

export type BgResponse = { ok: true; data: RunOutcome } | { ok: false; error: string };

/** Sends a request to the background worker and unwraps the response. */
export async function sendToBackground(request: BgRequest): Promise<RunOutcome> {
  const response = (await chrome.runtime.sendMessage(request)) as BgResponse | undefined;
  if (!response) throw new Error('No response from background worker.');
  if (!response.ok) throw new Error(response.error);
  return response.data;
}
