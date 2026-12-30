import { cleanBaseUrl, connectTo, getSettings } from './common.js';
const $ = id => document.getElementById(id);
const FIELDS = ['baseUrl', 'apiKey', 'effort', 'language'];
const ALL = ['http://*/*', 'https://*/*'];
const status = text => { $('status').textContent = text; };
const read = () => ({ ...Object.fromEntries(FIELDS.map(f => [f, $(f).value.trim()])), notify: $('notify').checked, approval: document.querySelector('[name=approval]:checked').value, baseUrl: cleanBaseUrl($('baseUrl').value) });

const s = await getSettings();
for (const f of FIELDS) $(f).value = s[f];
$('notify').checked = s.notify;
document.querySelector(`[value="${s.approval}"]`).checked = true;

$('form').onsubmit = async e => {
  e.preventDefault();
  try { const next = read(); await chrome.storage.local.set(next); $('baseUrl').value = next.baseUrl; status('Saved.'); } catch (err) { status(err.message); }
};
$('test').onclick = async () => {
  status('Testing…');
  try { const { baseUrl, models: m } = await connectTo(read()); $('baseUrl').value = baseUrl; await chrome.storage.local.set({ baseUrl }); status(m.length ? `Connected. Loaded: ${m.map(x => x.label).join(', ')}` : 'Connected, but no model is loaded in Strata.'); } catch (err) { status(err.message); }
};
const LOCAL = ['http://127.0.0.1/*', 'http://localhost/*'];
async function sites() {
  const { origins = [] } = await chrome.permissions.getAll();
  const list = origins.filter(o => !LOCAL.includes(o));
  $('sites').textContent = ALL.every(o => list.includes(o)) ? 'All sites' : list.map(o => o.replace(/^\w+:\/\/|\/\*$/g, '')).join(', ') || 'No sites yet';
  return list;
}
$('all').onclick = async () => { await chrome.permissions.request({ origins: ALL }); sites(); };
$('none').onclick = async () => { const list = await sites(); if (list.length) await chrome.permissions.remove({ origins: list }); sites(); };
sites();
