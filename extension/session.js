// A session is one chat and the tab group it works in. Every tab of the group shares the chat.
const read = async () => (await chrome.storage.session.get('sessions')).sessions || {};
const write = sessions => chrome.storage.session.set({ sessions });
const locked = work => navigator.locks.request('sessions', work);

/** The session of a tab. A tab that has none gets a new one, with its own group. */
export const sessionFor = tabId => locked(async () => {
  const sessions = await read();
  const tab = await chrome.tabs.get(tabId);
  const known = Object.entries(sessions).find(([, s]) => (tab.groupId !== -1 && s.groupId === tab.groupId) || (tab.pinned && s.home === tabId));
  if (known) return known[0];
  const key = crypto.randomUUID().slice(0, 8);
  let groupId = tab.groupId; // a group the person made is used as it is
  if (groupId === -1 && !tab.pinned) groupId = await makeGroup([tabId], tab.windowId); // grouping would unpin a pinned tab
  sessions[key] = { groupId, home: tabId };
  await write(sessions);
  return key;
});
async function makeGroup(tabIds, windowId) {
  try {
    const id = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
    await chrome.tabGroups.update(id, { title: 'Strata', color: 'green' });
    return id;
  } catch { return -1; } // some windows, such as web apps, have no groups
}

export const addToGroup = (key, tabId) => locked(async () => {
  const sessions = await read(), s = sessions[key], tab = await chrome.tabs.get(tabId);
  if (!s || (s.groupId !== -1 && s.groupId === tab.groupId)) return;
  if (s.groupId !== -1 && await chrome.tabGroups.get(s.groupId).catch(() => null)) await chrome.tabs.group({ tabIds: [tabId], groupId: s.groupId });
  else { s.groupId = await makeGroup([tabId], tab.windowId); await write(sessions); }
});

/** The tabs Strata may use: the group, and the tab the panel is on. */
export async function groupTabs(key, own) {
  const { groupId = -1 } = (await read())[key] || {};
  const tabs = groupId === -1 ? [] : await chrome.tabs.query({ groupId });
  if (own && !tabs.some(t => t.id === own)) tabs.unshift(await chrome.tabs.get(own));
  return tabs;
}

export const forgetGroup = groupId => locked(async () => {
  const sessions = await read();
  for (const [key, s] of Object.entries(sessions)) {
    if (s.groupId !== groupId) continue;
    delete sessions[key];
    await chrome.storage.session.remove(`chat_${key}`);
  }
  await write(sessions);
});
