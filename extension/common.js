// The desktop app's usual port, then the port Strata's server uses by default.
const PORTS = [47831, 8791];
export const DEFAULTS = {
  baseUrl: `http://127.0.0.1:${PORTS[0]}/v1`,
  apiKey: '',
  model: '',
  effort: 'none',
  approval: 'risky',
  language: 'English',
  notify: true,
  sendChats: false, // keep every chat in sync with the Strata app
  shortcuts: [], // the person's own prompts: { name, prompt }
  mode: 'read'
};
export const getSettings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) });

/** Strata must be on this computer: the key and page text are never sent anywhere else. */
export function cleanBaseUrl(value) {
  let u;
  try { u = new URL(String(value).trim()); } catch { throw new Error('Enter an address like http://127.0.0.1:47831/v1'); }
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) {
    throw new Error('The address must start with http://127.0.0.1 or http://localhost');
  }
  let path = u.pathname.replace(/\/+$/, '');
  if (!path.endsWith('/v1')) path += '/v1';
  return u.origin + path;
}

export async function api(settings, path, options = {}) {
  const headers = { 'content-type': 'application/json' };
  if (settings.apiKey) headers.authorization = `Bearer ${settings.apiKey}`;
  let res;
  try {
    res = await fetch(cleanBaseUrl(settings.baseUrl) + path, { ...options, headers, redirect: 'error', credentials: 'omit' });
  } catch (e) {
    if (e.name === 'AbortError' || e.name === 'TimeoutError') throw e;
    if (e.message.startsWith('The address') || e.message.startsWith('Enter an')) throw e;
    throw new Error("Can't reach Strata. Open the Strata app, then try again.");
  }
  if (!res.ok) {
    let message = '';
    try { const body = await res.json(); message = body.error?.message || body.error || body.message || ''; } catch {}
    if (res.status === 401) throw new Error('Strata needs an API key. Copy it from Serving in Strata into Settings here.');
    throw Object.assign(new Error(typeof message === 'string' && message ? message : `Strata answered with error ${res.status}.`), { status: res.status });
  }
  return res;
}

/**
 * Add a chat to the Strata app's own list. Strata takes it only with its API key and while “Receive chats” is on there.
 * `auto`: not asked for by a click, so a chat deleted in Strata stays deleted. `base`: the version of it this browser has seen.
 */
export async function giveChat(settings, key, { title, turns }, { auto = false, base } = {}) {
  const body = JSON.stringify({ key, title, auto, base, messages: turns.map(t => ({ role: t.role, content: t.text })) });
  const res = await api(settings, '/chats', { method: 'POST', body, signal: AbortSignal.timeout(20000) });
  return res.json();
}
/** This extension's own chat as it is in Strata, as soon as it differs from the `seen` state. Needs “Send them back” in Strata. A POST, because the browser leaves the extension's origin out of a GET, and Strata goes by it. */
export async function readBack(settings, key, seen, signal) {
  const res = await api(settings, `/chats/${key}`, { method: 'POST', body: JSON.stringify({ seen, wait: 25 }), signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]) });
  return res.json();
}

export async function listModels(settings) {
  const res = await api(settings, '/models', { signal: AbortSignal.timeout(6000) });
  const { data = [] } = await res.json();
  return data.filter(m => !m.alias_of).map(m => ({
    id: m.id, label: m.meta?.label || m.id, context: m.context_length || m.meta?.n_ctx || m.meta?.context || 0
  }));
}

/** Look for Strata on its known ports. The API key is not sent while looking. Returns the address, or ''. */
export async function findStrata() {
  for (const port of PORTS) {
    const base = `http://127.0.0.1:${port}/v1`;
    try {
      const res = await fetch(`${base}/models`, { signal: AbortSignal.timeout(2500), redirect: 'error', credentials: 'omit' });
      if (res.status === 401 || (res.ok && (await res.json()).object === 'list')) return base;
    } catch {}
  }
  return '';
}

/** List the models. If the saved address does not answer, use the one where Strata does. */
export async function connectTo(settings) {
  try { return { baseUrl: settings.baseUrl, models: await listModels(settings) }; } catch (e) {
    if (!e.message.startsWith("Can't reach") && e.name !== 'TimeoutError') throw e;
    const baseUrl = await findStrata();
    if (!baseUrl || baseUrl === settings.baseUrl) throw e;
    return { baseUrl, models: await listModels({ ...settings, baseUrl }) };
  }
}
