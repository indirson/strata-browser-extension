import { addToGroup, groupTabs } from './session.js';

// The model's tools, and the rules that decide when the person is asked.
const fn = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const str = description => ({ type: 'string', description });
const ref = str('Element ref from find_elements, such as e12');

export const READ_TOOLS = [
  fn('read_page', 'Read the text of the current tab, a web page or a PDF.', { find: str('Words to look for in a long page. Gives only the parts that contain them'), start: { type: 'integer', description: 'Character to start from, to continue a long page' } }),
  fn('list_tabs', 'List the tabs in the Strata group.'),
  fn('switch_tab', 'Make another tab of the group the current tab.', { tab: { type: 'integer', description: 'Tab number from list_tabs' } }, ['tab'])
];
export const ACT_TOOLS = [
  ...READ_TOOLS,
  fn('find_elements', 'List the links, buttons and fields on the page with their refs. Actions return this list too, so call it only when you do not have it.', { find: str('Optional: only elements whose label contains this text') }),
  fn('click', 'Click one element.', { ref }, ['ref']),
  fn('type_text', 'Replace the text of a field.', { ref, text: str('Text to enter'), submit: { type: 'boolean', description: 'Press Enter afterwards' } }, ['ref', 'text']),
  fn('select_option', 'Choose an option of a dropdown list.', { ref, option: str('The option text') }, ['ref', 'option']),
  fn('scroll', 'Scroll the page. Gives the elements you have not seen yet, so do not read the page again after it.', { direction: { type: 'string', enum: ['down', 'up', 'top', 'bottom'] } }, ['direction']),
  fn('navigate', 'Open a web address in the current tab.', { url: str('Full http or https address') }, ['url']),
  fn('open_tab', 'Open a web address in a new tab of the group. It becomes the current tab.', { url: str('Full http or https address') }, ['url']),
  fn('go_back', 'Go back one page.')
];

// Steps that send, spend, publish, delete, agree or change an account.
const RISKY = /\b(buy|purchase|order now|place order|pay|checkout|subscribe|donate|transfer|withdraw|send|post|publish|share|reply|comment|submit|save|confirm|accept|agree|allow|authori[sz]e|delete|remove|discard|deactivate|disable|cancel|close account|unsubscribe|block|report|invite|boost|sign ?(up|out)|log ?out|register|install|apply|acheter|commander|payer|envoyer|publier|partager|répondre|commenter|supprimer|confirmer|accepter|valider|enregistrer|annuler|désactiver|déconnexion|inscri\w*|comprar|pagar|enviar|publicar|eliminar|borrar|aceptar|guardar)\b|شراء|دفع|إرسال|ارسال|نشر|مشاركة|تعليق|حذف|تأكيد|موافق|قبول|إلغاء|حفظ|تسجيل الخروج/i;
const SEARCH_SITES = /(^|\.)(google\.[a-z.]{2,6}|bing\.com|duckduckgo\.com|search\.brave\.com|wikipedia\.org|youtube\.com)$/;
/** An address the model wrote could carry page content to another site: ask when there is room for that. */
const carriesData = u => !SEARCH_SITES.test(u.hostname) && (u.search.length > 1 || u.hash.length > 1 || u.pathname.length > 60 || u.hostname.length > 45);
const originOf = url => { try { return new URL(url).origin; } catch { return ''; } };
export const siteName = url => { try { return new URL(url).host || 'this file'; } catch { return 'this page'; } };
const isWeb = url => /^https?:\/\//i.test(url || '');
const isLocalPdf = url => /^file:\/\/.*\.pdf([?#]|$)/i.test(url || '');
/** Tabs whose text Strata can read. Of the files on this computer, only PDFs. */
export const readable = url => isWeb(url) || isLocalPdf(url);

function isPrivateHost(host) {
  host = host.toLowerCase().replace(/\.$/, '');
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.startsWith('[') ||
    /^(0|10|127)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

export class Browser {
  /** ask(card) resolves true or false. askAccess(origin) requests site access from the person's own click. */
  constructor({ key, tabId, approval, limit, ask, askAccess, signal, firstRef = 1 }) { Object.assign(this, { key, home: tabId, tabId, approval, limit, ask, askAccess, signal, firstRef, links: {}, refused: new Set() }); }

  async tab() {
    try { return await chrome.tabs.get(this.tabId); } catch { throw new Error('The tab was closed.'); }
  }
  async access() {
    const tab = await this.tab();
    if (!readable(tab.url)) throw new Error('This tab is not a web page Strata can use. Ask the person to open a normal website.');
    if (isLocalPdf(tab.url)) {
      if (!(await chrome.extension.isAllowedFileSchemeAccess())) throw new Error('To read PDFs saved on this computer, open brave://extensions, then Details of this extension, and turn on “Allow access to file URLs”. Do not try again.');
      return this.allowed(tab, 'file:///*', 'PDFs on this computer');
    }
    const u = new URL(tab.url);
    if (['127.0.0.1', 'localhost'].includes(u.hostname)) return tab;
    return this.allowed(tab, `${u.protocol}//${u.hostname}/*`, u.host);
  }
  async allowed(tab, pattern, name) {
    if (!(await chrome.permissions.contains({ origins: [pattern] }))) {
      // One question per site and task: a refusal is not asked again.
      if (this.refused.has(pattern) || !(await this.askAccess(pattern, name))) {
        this.refused.add(pattern);
        throw new Error(`Strata has no access to ${name}. The person can allow it in Settings. Do not try again.`);
      }
    }
    return tab;
  }
  async call(method, ...args) {
    await this.access();
    this.signal?.throwIfAborted();
    const target = { tabId: this.tabId };
    try {
      await chrome.scripting.executeScript({ target, files: ['page.js'] });
      const [out] = await chrome.scripting.executeScript({ target, func: (m, a) => globalThis.__strata[m](...a), args: [method, args] });
      return out?.result;
    } catch (e) {
      if (['click', 'type'].includes(method) && /frame|removed|navigat/i.test(e.message)) return { ok: true }; // the action itself changed the page
      throw new Error(`Brave does not allow this on the page: ${e.message}`);
    }
  }
  /** Read something with refs in it. Refs are never used twice, on any page, so a link in an answer cannot lead to another item. */
  async callRefs(method, ...args) {
    const from = Math.max(this.firstRef, (await chrome.storage.session.get('nextRef')).nextRef || 1);
    const p = await this.call(method, ...args, from);
    if (p?.next > from) await chrome.storage.session.set({ nextRef: p.next });
    Object.assign(this.links, p?.links);
    return p;
  }
  /** The addresses behind the refs given since the last time. */
  takeLinks() { const links = this.links; this.links = {}; return links; }
  async settle() {
    await new Promise(r => setTimeout(r, 450));
    for (let i = 0; i < 40; i++) {
      this.signal?.throwIfAborted();
      if ((await this.tab()).status === 'complete') break;
      await new Promise(r => setTimeout(r, 250));
    }
    await new Promise(r => setTimeout(r, 250));
  }
  /** The viewer gives no text for a file on this computer, but does for a copy opened out of sight in the panel. */
  async savedPdf(url, title, start, find) {
    await this.access();
    await import('./page.js');
    if (this.saved?.url !== url) {
      const file = await fetch(url).then(r => r.blob()).catch(() => { throw new Error('The file could not be opened. It may have been moved or deleted'); });
      const copy = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
      const frame = document.createElement('iframe');
      frame.className = 'unseen';
      frame.inert = true;
      frame.src = copy;
      document.body.append(frame);
      try { this.saved = { url, text: await __strata.pdfText(() => frame.contentDocument) }; }
      catch (e) { throw /password/.test(e.message) ? new Error('Strata cannot read saved PDFs that need a password') : e; }
      finally { frame.remove(); URL.revokeObjectURL(copy); }
    }
    return __strata.answer(this.saved.text, this.limit, start, find, true, title, url);
  }
  async readText(start = 0, find = '') {
    const { url, title } = await this.tab();
    const p = isLocalPdf(url) ? await this.savedPdf(url, title, start, find) : await this.callRefs('text', this.limit, start, find);
    if (p.error) throw new Error(p.error);
    if (p.pdf && !p.total) throw new Error('This PDF has no text to read. It is probably a scan or pictures.');
    if (find) return { ...p, shown: `${p.title}\n${p.url}\n\n${p.found || 'None of these words are on the page. Try other words.'}` };
    const end = p.start + p.text.length;
    return { ...p, shown: `${p.title}\n${p.url}\n\n${p.text}${end < p.total ? `\n\n[Characters ${p.start} to ${end} of ${p.total}. Use read_page with find for the parts about something, or with start ${end} for what comes next.]` : ''}` };
  }
  async elements(max, find = '', fresh = false) {
    const p = await this.callRefs('elements', max, find, fresh);
    if (p.pdf) return `${p.title}\n${p.url}\n\nThis tab shows a PDF. It has nothing to click. Use read_page to read it.`;
    return `${p.title}\n${p.url}\nScroll: ${p.scroll}\n\n${p.lines.join('\n') || (fresh ? 'Nothing new appeared.' : 'No matching elements.')}${p.more ? `\n[${p.more} more. Use find_elements with "find" to narrow the list.]` : ''}`;
  }

  listSize(share = 1) { return Math.max(30, Math.min(200, Math.floor(this.limit * share / 110))); }
  async approve(risky, title, detail, target) {
    if (this.approval === 'risky' && !risky) return;
    if (!(await this.ask({ title, detail, site: target }))) throw new Error('The person said no to this action. Do not try it another way. Ask what they want instead.');
    this.signal?.throwIfAborted();
  }
  async after(note) {
    await this.settle();
    const tab = await this.tab();
    // Send the new page state along: every extra request costs a local model several seconds.
    const now = await this.elements(this.listSize(0.6)).catch(e => { this.signal?.throwIfAborted(); return `${tab.title}\n${tab.url}\n(${e.message})`; });
    return `${note} The current tab is number ${tab.id}. The page now:\n${now}`;
  }
  /** Follow a link that opens in a new tab. */
  async acting(work) {
    let opened = null;
    const { groupId } = await this.tab();
    // Links that hide where they came from have no opener, but Brave still puts them in the same group.
    const watch = t => { if (t.openerTabId === this.tabId || (groupId !== -1 && t.groupId === groupId)) opened = t.id; };
    chrome.tabs.onCreated.addListener(watch);
    try {
      const out = await work();
      if (out?.error) throw new Error(out.error);
      await new Promise(r => setTimeout(r, 400));
      if (opened) {
        await addToGroup(this.key, opened);
        const tab = await chrome.tabs.get(opened);
        // The panel shows only on its own tab, so go back there: approvals must stay in view.
        if (tab.active) await chrome.tabs.update(this.home, { active: true }).catch(() => {});
        this.tabId = opened;
      }
    } finally { chrome.tabs.onCreated.removeListener(watch); }
  }

  async run(name, a) {
    if (name === 'read_page') {
      return (await this.readText(Math.max(0, Number(a.start) || 0), String(a.find || ''))).shown;
    }
    if (name === 'find_elements') {
      return this.elements(this.listSize(), a.find);
    }
    if (name === 'list_tabs') {
      return (await groupTabs(this.key, this.home)).map(t => `${t.id}${t.id === this.tabId ? ' (current)' : ''} "${t.title}" ${t.url}`).join('\n');
    }
    if (name === 'switch_tab') {
      const tab = (await groupTabs(this.key, this.home)).find(t => t.id === Number(a.tab));
      if (!tab) throw new Error('That tab is not in the Strata group. Call list_tabs.');
      this.tabId = tab.id;
      return `Switched to tab ${tab.id}: "${tab.title}" ${tab.url}`;
    }
    if (name === 'scroll') {
      // Pages that load more while scrolling give a few items at a time: go on until there is enough to be worth a step.
      for (let i = 0; i < 5; i++) {
        const out = await this.call('scroll', a.direction);
        if (out?.error) throw new Error(out.error);
        await new Promise(r => setTimeout(r, 600));
        this.signal?.throwIfAborted();
        if (a.direction !== 'down' || await this.call('unseen') >= 20) break;
      }
      return `Scrolled. New on the page:\n${await this.elements(this.listSize(0.6), '', true)}`;
    }
    if (['navigate', 'open_tab', 'go_back'].includes(name)) {
      const tab = await this.tab();
      if (name === 'go_back') {
        await this.approve(false, 'Go back one page', '', siteName(tab.url));
        await chrome.tabs.goBack(this.tabId).catch(() => { throw new Error('There is no earlier page.'); });
        return this.after('Went back.');
      }
      let u;
      try { u = new URL(a.url); } catch { throw new Error('Give a full address that starts with https://'); }
      if (!isWeb(u.href) || u.username || u.password) throw new Error('Only ordinary http and https addresses can be opened.');
      if (isPrivateHost(u.hostname)) throw new Error('Addresses on this computer or home network cannot be opened.');
      await this.approve(originOf(tab.url) !== u.origin && carriesData(u), name === 'open_tab' ? 'Open this address in a new tab' : 'Open this address', u.href, u.host);
      if (name === 'open_tab') {
        // Opened behind the current tab, so the panel stays in view.
        const made = await chrome.tabs.create({ url: u.href, active: false, windowId: tab.windowId, index: tab.index + 1 });
        await addToGroup(this.key, made.id);
        this.tabId = made.id;
        return this.after('Opened a new tab.');
      }
      await chrome.tabs.update(this.tabId, { url: u.href });
      return this.after('Opened.');
    }

    if (!['click', 'type_text', 'select_option'].includes(name)) throw new Error(`There is no tool called ${name}.`);
    const target = await this.call('inspect', String(a.ref));
    if (!target) throw new Error('That element is not on the page. Call find_elements again.');
    if (target.secret) throw new Error('This is a private field (password, card, code or file). Ask the person to fill it in themselves.');
    const what = target.label ? `“${target.label}”` : `an unnamed ${target.kind}`;
    const where = siteName(target.url);
    if (name === 'click') {
      const leaves = isWeb(target.href) && originOf(target.href) !== target.site;
      if (isWeb(target.href) && leaves && isPrivateHost(new URL(target.href).hostname)) throw new Error('That link leads to this computer or home network, so it cannot be opened.');
      // A long link text is a headline, not a command.
      const command = !(isWeb(target.href) && target.label.length > 40) && RISKY.test(target.label);
      await this.approve(!target.label || (target.submits && !target.search) || command, `Click ${what}`, leaves ? `Leads to ${target.href}` : '', where);
      await this.acting(() => this.call('click', a.ref, target));
      return this.after(`Clicked ${what}.`);
    }
    if (name === 'type_text') {
      const text = String(a.text ?? '');
      await this.approve((!!a.submit || /\n/.test(text)) && !target.search, `Type in ${what}${a.submit ? ' and press Enter' : ''}`, text, where);
      await this.acting(() => this.call('type', a.ref, text, !!a.submit, target));
      if (!a.submit) return `Typed in ${what}.`;
      return this.after(`Typed in ${what} and pressed Enter.`);
    }
    await this.approve(RISKY.test(target.label), `Choose “${a.option}” in ${what}`, '', where);
    await this.acting(() => this.call('select', a.ref, String(a.option), target));
    return this.after(`Chose “${a.option}”.`);
  }
}
