import { parse } from 'acorn';
import type { Target, Result } from './actions';
import type { World } from './types';
export function getUserScriptsApi() {
  try {
    return typeof chrome.userScripts?.execute === 'function' ? chrome.userScripts : null;
  } catch {
    return null;
  }
}
// Capture logs lexically rather than replacing the page's console. Await the
// final expression so bookmarklets returning promises complete before success.
export function buildCaptureSource(code: string, params = '') {
  const tree = parse(code, {
    ecmaVersion: 'latest',
    allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true,
  });
  const last = tree.body.at(-1);
  const src =
    last?.type === 'ExpressionStatement'
      ? code.slice(0, last.start) +
        'return (' +
        code.slice(last.expression.start, last.expression.end) +
        ');'
      : code;
  return (
    '(async()=>{const logs=[];const fmt=v=>{try{return typeof v==="string"?v:JSON.stringify(v)??String(v)}catch{return String(v)}}; const sink=Object.create(console);for(const k of ["log","info","warn","error","debug"])sink[k]=(...args)=>{if(logs.length<150)logs.push(k+"  "+args.map(fmt).join(" ").slice(0,4000))};try{ const val=await (async function(console,params){\n' +
    src +
    '\n}).call(globalThis,sink,' +
    JSON.stringify(params) +
    ');return {text:val===undefined?"Finished":fmt(val),logs}}catch(e){return {error:String(e),logs}}})()'
  );
}
export async function executeOnTab(
  t: Target,
  code: string,
  world: World,
  params = '',
): Promise<Result> {
  const api = getUserScriptsApi();
  if (!api)
    throw Error('Enable “Allow User Scripts” in Chrome’s PageChord details to run your own code.');
  const [r] = await api.execute({
    target: { tabId: t.id, documentIds: [t.doc] },
    world: world === 'ISOLATED' ? 'USER_SCRIPT' : 'MAIN',
    js: [{ code: buildCaptureSource(code, params) }],
  });
  const result = r?.result as (Result & { error?: string }) | undefined;
  if (!result || r?.error || result.error)
    throw Error(r?.error || result?.error || 'The script did not return a result.');
  return result;
}
