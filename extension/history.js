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
  if (dropped.length) await chrome.storage.local.remove(dropped.map(c => `chat:${c.id}`));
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
  await chrome.storage.local.remove(ids.map(id => `chat:${id}`));
});
export const asText = messages => messages.filter(m => (m.role === 'user' || m.role === 'assistant') && (m.shown || m.content))
  .map(m => `**${m.role === 'user' ? 'Me' : 'Strata'}:**\n${m.shown || linked(m.content, m.links)}`).join('\n\n');
