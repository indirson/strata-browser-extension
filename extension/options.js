import { cleanBaseUrl, connectTo, getSettings } from './common.js';
const $ = id => document.getElementById(id);
const FIELDS = ['baseUrl', 'apiKey', 'effort', 'language'];
const ALL = ['http://*/*', 'https://*/*'];
const status = text => { $('status').textContent = text; };
const read = () => ({ ...Object.fromEntries(FIELDS.map(f => [f, $(f).value.trim()])), notify: $('notify').checked, sendChats: $('sendChats').checked, approval: document.querySelector('[name=approval]:checked').value, baseUrl: cleanBaseUrl($('baseUrl').value) });

const LANGUAGES = ['ar', 'bn', 'bg', 'ca', 'zh-Hans', 'zh-Hant', 'hr', 'cs', 'da', 'nl', 'en', 'fi', 'fr', 'de', 'el', 'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'ms', 'no', 'fa', 'pl', 'pt', 'ro', 'ru', 'sr', 'sk', 'es', 'sw', 'sv', 'ta', 'th', 'tr', 'uk', 'ur', 'vi'];
/** Each language by its English name, which the model gets, and its own name. */
function fillLanguages(saved) {
  const inEnglish = new Intl.DisplayNames('en', { type: 'language' });
  const options = LANGUAGES.map(code => {
    const name = inEnglish.of(code), own = new Intl.DisplayNames(code, { type: 'language' }).of(code);
    return new Option(own.toLowerCase() === name.toLowerCase() ? name : `${name} – ${own}`, name);
  }).sort((a, b) => a.value.localeCompare(b.value));
  const known = options.find(o => o.value.toLowerCase() === saved.trim().toLowerCase());
  if (!known && saved.trim()) options.unshift(new Option(saved, saved)); // typed in an earlier version
  $('language').replaceChildren(...options);
  return known?.value || saved;
}

const s = await getSettings();
s.language = fillLanguages(s.language);
for (const f of FIELDS) $(f).value = s[f];
$('notify').checked = s.notify;
$('sendChats').checked = s.sendChats;
document.querySelector(`[value="${s.approval}"]`).checked = true;

/* ---- The person's own shortcuts ---- */
function addRow({ name = '', prompt = '' } = {}) {
  const row = document.createElement('div'), title = document.createElement('input'), text = document.createElement('textarea'), drop = document.createElement('button');
  row.className = 'shortcut';
  title.value = name; title.maxLength = 40; title.placeholder = 'Name, such as Explain simply'; title.setAttribute('aria-label', 'Shortcut name');
  text.value = prompt; text.rows = 2; text.placeholder = 'What Strata should do, such as: Explain this in simple words, with one example.'; text.setAttribute('aria-label', 'What Strata should do');
  title.dir = text.dir = 'auto';
  drop.type = 'button'; drop.className = 'quiet'; drop.textContent = 'Remove'; drop.setAttribute('aria-label', `Remove ${name || 'this shortcut'}`);
  drop.onclick = () => { row.remove(); status('Click Save to keep this change.'); };
  row.append(title, drop, text);
  $('rows').append(row);
  return title;
}
function readShortcuts() {
  return [...document.querySelectorAll('.shortcut')].map(row => {
    const name = row.querySelector('input').value.trim(), prompt = row.querySelector('textarea').value.trim();
    if (name && !prompt) { row.querySelector('textarea').focus(); throw new Error(`Write what Strata should do for “${name}”.`); }
    return { name: name || prompt.replace(/\s+/g, ' ').slice(0, 40).replace(/[\s.,:;!?]+$/, '') || 'Shortcut', prompt };
  }).filter(x => x.prompt);
}
s.shortcuts.forEach(addRow);
$('add').onclick = () => addRow().focus();

/* ---- Keys that open the panel. Only the browser can change them. ---- */
async function showKeys() {
  const keys = (await chrome.commands.getAll()).find(c => c.name === '_execute_action')?.shortcut;
  $('keys').textContent = keys ? `Press ${keys} to open Strata on the current tab.` : 'No keys are set. Another extension may already use Alt+Shift+S.';
}
$('changeKeys').onclick = () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
window.addEventListener('focus', showKeys);
showKeys();

$('form').onsubmit = async e => {
  e.preventDefault();
  try { const next = { ...read(), shortcuts: readShortcuts() }; await chrome.storage.local.set(next); $('baseUrl').value = next.baseUrl; status('Saved.'); } catch (err) { status(err.message); }
};
$('test').onclick = async () => {
  status('Testing…');
  try { const { baseUrl, models: m } = await connectTo(read()); $('baseUrl').value = baseUrl; await chrome.storage.local.set({ baseUrl }); status(m.length ? `Connected. Loaded: ${m.map(x => x.label).join(', ')}` : 'Connected, but no model is loaded in Strata.'); } catch (err) { status(err.message); }
};
const LOCAL = ['http://127.0.0.1/*', 'http://localhost/*'];
async function sites() {
  const { origins = [] } = await chrome.permissions.getAll();
  const list = origins.filter(o => !LOCAL.includes(o));
  $('sites').textContent = ALL.every(o => list.includes(o)) ? 'All sites' : list.map(o => o.startsWith('file:') ? 'PDFs on this computer' : o.replace(/^\w+:\/\/|\/\*$/g, '')).join(', ') || 'No sites yet';
  return list;
}
$('all').onclick = async () => { await chrome.permissions.request({ origins: ALL }); sites(); };
$('none').onclick = async () => { const list = await sites(); if (list.length) await chrome.permissions.remove({ origins: list }); sites(); };
sites();
