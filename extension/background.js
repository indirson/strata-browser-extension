// Opens the side panel for one tab and passes right-click requests to it. The chat itself runs in panel.js.
import { forgetGroup } from './session.js';

const MENU = [
  ['ask', 'Ask Strata about this', ['selection']],
  ['explain', 'Explain', ['selection']],
  ['summarize', 'Summarize', ['selection']],
  ['translate', 'Translate', ['selection']],
  ['rewrite', 'Improve the writing', ['selection']],
  ['page', 'Summarize this page with Strata', ['page']]
];

chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  // 0.2.0 asks only before important steps unless the person chooses otherwise.
  if (reason === 'update' && /^0\.1\./.test(previousVersion || '')) chrome.storage.local.set({ approval: 'risky' });
  // 0.3.0 answers without thinking first, which is much faster on a local model.
  if (reason === 'update' && /^0\.[12]\./.test(previousVersion || '')) chrome.storage.local.set({ effort: 'none' });
  chrome.contextMenus.removeAll(() => {
    for (const [id, title, contexts] of MENU) {
      chrome.contextMenus.create({ id, title, contexts, documentUrlPatterns: ['http://*/*', 'https://*/*'] });
    }
  });
});
// The panel belongs to the tab it was opened on, never to the whole window.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(console.error);
// Only the extension's own pages may read storage, never scripts running in web pages.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});

/** Must run directly in the click: Brave opens a panel only then, so nothing is awaited first. */
function openPanel(tab) {
  chrome.sidePanel.setOptions({ tabId: tab.id, path: `panel.html?tab=${tab.id}`, enabled: true });
  chrome.sidePanel.open({ tabId: tab.id }).catch(console.error);
}
chrome.action.onClicked.addListener(openPanel);
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  openPanel(tab);
  chrome.storage.session.set({ pending: { action: info.menuItemId, text: info.selectionText || '', tabId: tab.id, id: crypto.randomUUID() } });
});
// A notification leads back to the tab it is about. Approvals are given there, where the details are shown.
chrome.notifications.onClicked.addListener(async id => {
  chrome.notifications.clear(id);
  const tab = await chrome.tabs.update(Number(id.replace('strata-', '')), { active: true }).catch(() => null);
  if (tab) await chrome.windows.update(tab.windowId, { focused: true });
});
chrome.tabGroups.onRemoved.addListener(group => forgetGroup(group.id));
