import { linked } from './markdown.js';
// Saved chats, kept in this browser profile only. Long page text is left out: it is large, can be private,
// and Strata can read the page again.
const MAX = 200;
const locked = work => navigator.locks.request('history', work);
const read = async () => (await chrome.storage.local.get('chats')).chats || [];
const slim = text => typeof text !== 'string' ? text : text.replace(/<web_content>[\s\S]*?<\/web_content>/g, block =>
  block.length > 1500 ? '<web_content>\n[Page text not kept in the history. Read the page again if needed.]\n</web_content>' : block);

export const listChats = read;
export const saveChat = (id, messages, site) => locked(async () => {
  const first = messages.find(m => m.role === 'user');
  if (!first) return;
  const chats = await read(), old = chats.find(c => c.id === id);
  const title = (first.shown || first.content).replace(/\s+/g, ' ').trim().slice(0, 90);
  const next = [{ id, title, site: old?.site || site || '', at: Date.now() }, ...chats.filter(c => c.id !== id)];
  const dropped = next.splice(MAX);
  await chrome.storage.local.set({ [`chat:${id}`]: messages.map(m => ({ ...m, content: slim(m.content), links: m.role === 'assistant' ? m.links : undefined })), chats: next });
  if (dropped.length) await chrome.storage.local.remove(dropped.flatMap(c => [`chat:${c.id}`, `sync:${c.id}`]));
});
export const loadChat = async id => (await chrome.storage.local.get(`chat:${id}`))[`chat:${id}`] || null;
/** The words of each chat, to search in: what the person saw, not the page text sent along. */
export const chatTexts = async ids => {
  const saved = await chrome.storage.local.get(ids.map(id => `chat:${id}`));
  return new Map(ids.map(id => [id, (saved[`chat:${id}`] || []).filter(m => m.role === 'user' || m.role === 'assistant')
    .map(m => m.shown || linked(m.content || '')).join(' ').replace(/\s+/g, ' ')]));
};
export const deleteChats = ids => locked(async () => {
  await chrome.storage.local.set({ chats: (await read()).filter(c => !ids.includes(c.id)) });
  await chrome.storage.local.remove(ids.flatMap(id => [`chat:${id}`, `sync:${id}`]));
});
export const asText = messages => messages.filter(m => (m.role === 'user' || m.role === 'assistant') && (m.shown || m.content))
  .map(m => `**${m.role === 'user' ? 'Me' : 'Strata'}:**\n${m.shown || linked(m.content, m.links)}`).join('\n\n');

/** One message as Strata's file needs it: no line that looks like the start of another message, and no code block left open. */
function fileText(text) {
  let open = '';
  const lines = text.trim().split('\n').map(line => {
    const mark = /^\s*(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1];
    if (open) { if (mark && mark[0] === open[0] && mark.length >= open.length && line.trim() === mark) open = ''; }
    else if (mark) open = mark;
    else if (/^## (User|Assistant|Note|System)\s*$/.test(line)) return ` ${line}`;
    return line;
  });
  return lines.join('\n') + (open && `\n${open}`);
}
/** Where this chat and its copy in Strata last agreed: `version` names Strata's, `mine` this one. */
export const getSync = async id => (await chrome.storage.local.get(`sync:${id}`))[`sync:${id}`] || null;
export const setSync = (id, version, mine) => chrome.storage.local.set({ [`sync:${id}`]: { version: version || '', mine } });
export async function digest(turns) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(turns.map(t => [t.role, t.text])))));
  return [...bytes.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** The chat with Strata's turns after the `both` first ones, which are the same on both sides. */
export function withTurns(messages, turns, both, theirs) {
  const kept = both === turns.length ? messages : messages.slice(0, both ? turns[both - 1].end : 0);
  return [...kept, ...theirs.slice(both).map(({ role, content }) => ({ role, content }))];
}

/** What the two said, without the steps between and without page text. `end`: where the turn ends in the chat. */
export function turnsOf(messages) {
  const turns = [];
  for (const [i, m] of messages.entries()) {
    if (m.role === 'tool' && turns.at(-1)?.end === i) turns.at(-1).end++; // a call stays with its result
    const text = m.role === 'user' ? m.shown || m.content : m.role === 'assistant' ? linked(m.content || '', m.links) : '';
    if (!text.trim()) continue;
    // What was written between the steps of one task is one answer.
    if (turns.at(-1)?.role === m.role) { turns.at(-1).text += `\n\n${text.trim()}`; turns.at(-1).end = i + 1; } else turns.push({ role: m.role, text: text.trim(), end: i + 1 });
  }
  return { title: (turns[0]?.text || 'Chat').replace(/\s+/g, ' ').trim().slice(0, 90), turns };
}
/** The chat as the file Strata's "Export as Markdown" writes, so that its "Import conversation" can open it. */
export function forStrata(messages) {
  const { title, turns } = turnsOf(messages);
  return {
    name: `${title.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'chat'}.md`,
    text: [`# ${title}`, ...turns.map(t => `## ${t.role === 'user' ? 'User' : 'Assistant'}\n\n${fileText(t.text)}`)].join('\n\n')
  };
}
