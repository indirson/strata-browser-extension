// Runs inside the web page, isolated from the page's own scripts. The panel also loads it, to read PDFs saved on this computer.
(() => {
  if (globalThis.__strata) return;
  const refs = new Map();
  const ids = new WeakMap();
  const byHref = new Map(); // a list drawn again by the page keeps its refs
  const seen = new Set();   // refs the model was given
  let next = 1;
  const clean = (s, n = 120) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const SELECTOR = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=switch],[role=combobox],[role=textbox],[contenteditable=""],[contenteditable=true],[onclick]';

  function* walk(root) {
    for (const el of root.querySelectorAll('*')) {
      yield el;
      if (el.shadowRoot) yield* walk(el.shadowRoot);
    }
  }
  function visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    return el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true;
  }
  /** A label's words without the text of a field nested in it. */
  function labelText(node) {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('select,textarea,input,button').forEach(n => n.remove());
    return copy.textContent;
  }
  function label(el) {
    const by = el.getAttribute('aria-labelledby');
    const named = by && by.split(/\s+/).map(id => el.getRootNode().getElementById?.(id)?.textContent || '').join(' ');
    const isField = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    const button = el.tagName === 'INPUT' && /^(submit|button|reset|image)$/.test(el.type);
    return clean(named || el.getAttribute('aria-label') || (button && (el.value || el.alt)) ||
      (isField && [...(el.labels || [])].map(labelText).join(' ')) || el.getAttribute('placeholder') ||
      (!isField && el.innerText) || el.getAttribute('title') || el.querySelector?.('img[alt]')?.alt || el.getAttribute('name'));
  }
  /** Fields the model may neither read nor fill. */
  function secret(el) {
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return false;
    if (['password', 'file', 'hidden'].includes(el.type)) return true;
    const auto = (el.autocomplete || '').toLowerCase();
    if (/(^|\s)cc-|one-time-code|password/.test(auto)) return true;
    const hint = [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), ...[...(el.labels || [])].map(l => l.textContent)].join(' ');
    return /passw|passcode|mot de passe|card.?num|carte.?(num|banc)|cvv|cvc|security.?code|\biban\b|\bssn\b|one.?time|\botp\b/i.test(hint);
  }
  const editable = el => el.isContentEditable || el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !/^(submit|button|reset|image|checkbox|radio|range|color|file|hidden)$/.test(el.type));

  function describe(el) {
    const tag = el.tagName.toLowerCase();
    const form = el.form || el.closest?.('form');
    const kind = el.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'input' ? el.type : tag);
    const submits = !!form && ((tag === 'button' && el.type === 'submit') || (tag === 'input' && /^(submit|image)$/.test(el.type)));
    const field = node => node.type === 'search' || node.getAttribute('role') === 'searchbox' || /^(q|query|search|search_query|s)$/i.test(node.name || '') || /^(search|recherche|buscar|بحث)/i.test(label(node));
    const search = field(el) || !!el.closest?.('[role=search],search') || (submits && [...form.elements].some(n => n.tagName === 'INPUT' && n.type !== 'hidden' && field(n)));
    return { kind, label: label(el), secret: secret(el), submits, search, href: tag === 'a' ? el.href : '' };
  }
  const site = () => location.origin;

  function find(ref) {
    const el = refs.get(ref)?.deref();
    if (!el || !el.isConnected) return null;
    return el;
  }

  const linkOf = el => el.tagName === 'A' && /^https?:/.test(el.href) && el.href.length < 2000 ? el.href : '';
  /** The ref this element has, or had before the page drew it again. */
  function known(el) {
    let ref = ids.get(el);
    const old = !ref && linkOf(el) && byHref.get(el.href);
    if (old && !find(old)) { ref = old; ids.set(el, ref); refs.set(ref, new WeakRef(el)); }
    return ref;
  }
  function refFor(el) {
    let ref = known(el);
    if (!ref) {
      ref = `e${next++}`;
      ids.set(el, ref); refs.set(ref, new WeakRef(el));
      if (linkOf(el)) byHref.set(el.href, ref);
    }
    return ref;
  }
  /** Put the ref before every link that names an item, such as a headline or a product. Short links inside a sentence stay as they are. */
  function mark(text, root) {
    const lines = text.split('\n'), done = new Set(), here = location.href.split('#')[0];
    let at = 0;
    for (const a of root.querySelectorAll('a[href]')) {
      if (done.size >= 150) break;
      const href = linkOf(a);
      if (!href || done.has(href) || href.split('#')[0] === here) continue;
      const own = a.innerText.split('\n').map(l => clean(l, 1000)).filter(Boolean);
      if (!own.length || (own.length === 1 && own[0].length < 20) || !visible(a)) continue;
      let i = at;
      while (i < lines.length && !(own.length > 1 ? lines[i] === own[0] && lines[i + 1] === own[1] : lines[i].includes(own[0]))) i++;
      if (i === lines.length) continue;
      const from = lines[i].indexOf(own[0]);
      lines[i] = `${lines[i].slice(0, from)}[${refFor(a)}] ${lines[i].slice(from)}`;
      done.add(href);
      at = i;
    }
    return lines.join('\n');
  }

  /** Same element, same site and same wording as the person approved. */
  function checked(ref, expect) {
    const el = find(ref);
    if (!el) return { error: 'That element is no longer on the page. Read the page again.' };
    if (expect && site() !== expect.site) return { error: 'The page moved to another site. Read the page again.' };
    const now = describe(el);
    if (expect && (now.label !== expect.label || now.href !== expect.href)) return { error: 'That element changed. Read the page again.' };
    if (now.secret) return { error: 'This is a private field (password, card, code or file). The person must fill it in.' };
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { error: 'That element is disabled.' };
    return { el };
  }
  function setValue(el, text) {
    el.focus();
    if (el.isContentEditable) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('insertText', false, text);
      return;
    }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: text, inputType: 'insertText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /* ---- PDFs ---- */
  const isPdf = document.contentType === 'application/pdf';
  const VIEWER = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai'; // the browser's own PDF viewer
  let pdf;
  /** Ask the viewer for the whole text. It can only give selected text, so the PDF stays highlighted until it is clicked. */
  const pdfText = getDocument => new Promise((resolve, reject) => {
    const say = type => {
      const body = getDocument()?.body;
      const frame = body && (chrome.dom.openOrClosedShadowRoot(body)?.querySelector('iframe,embed') || body.querySelector('embed'));
      if (frame?.postMessage) frame.postMessage({ type }); else frame?.contentWindow?.postMessage({ type }, VIEWER);
    };
    const end = (done, value) => { clearInterval(hello); clearTimeout(limit); removeEventListener('message', hear); done(value); };
    let loaded = false, tries = 0;
    const select = () => { tries++; say('selectAll'); setTimeout(say, 150, 'getSelectedText'); };
    const hear = ({ origin, data }) => {
      if (origin !== VIEWER) return;
      if (data?.type === 'passwordPrompted') end(reject, new Error('This PDF needs a password. Enter it in the tab, then ask again'));
      if (data?.type === 'documentLoaded' && !loaded) { loaded = true; clearInterval(hello); select(); }
      if (data?.type === 'getSelectedTextReply') {
        if (data.selectedText || tries === 3) end(resolve, data.selectedText || ''); else setTimeout(select, 500);
      }
    };
    const hello = setInterval(say, 300, 'initialize');
    const limit = setTimeout(end, 20000, reject, new Error('The PDF did not finish opening'));
    addEventListener('message', hear);
    say('initialize');
  }).then(t => tidy(logical(t.replace(/[\u0002\ufffe]\s*/g, '')))); // those two mark a word split at the end of a line

  const RTL = '\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc';
  const count = (text, re) => (text.match(re) || []).length;
  /**
   * The viewer can give the letters of Arabic and Hebrew words in reverse, and not always in every word. Letters that only
   * end a word, and the Arabic article, show which way a word is. Other words follow the rest of the text.
   */
  function logical(text) {
    const rtl = new RegExp(`[${RTL}]+`, 'g');
    if (!rtl.test(text)) return text;
    text = text.replace(/[\ufb1d-\ufdff\ufe70-\ufefc]+/g, s => s.normalize('NFKC'));
    const sign = w => /^[ةىךםןףץ]./.test(w) - /.[ةىךםןףץ]$/.test(w) + /..لا$/.test(w) - /^ال../.test(w);
    if (text.match(rtl).reduce((sum, w) => sum + Math.sign(sign(w)), 0) <= 0) return text;
    const turn = w => sign(w) < 0 ? w : [...w].reverse().join('');
    const several = new RegExp(`[${RTL}]+(?: +[${RTL}]+)*`, 'g');
    return text.split('\n').map(line => (line.match(rtl) || []).join('').length > count(line, /[A-Za-zÀ-ɏ]/g)
      ? line.replace(rtl, turn)
      : line.replace(several, run => run.split(/ +/).map(turn).reverse().join(' '))).join('\n'); // inside other text the words are in reverse too
  }

  /** Without empty lines and repeated long ones. */
  function tidy(text) {
    const seen = new Set();
    return text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => {
      if (!l) return false;
      if (l.length < 30) return true; // short values may repeat for good reason, as in tables
      if (seen.has(l)) return false;
      seen.add(l);
      return true;
    }).join('\n');
  }
  /** The parts of a long text that hold the most of these words, rare words first, in the order of the page. */
  function passages(full, find, max) {
    const PART = 600, parts = [];
    for (let i = 0; i < full.length; i += PART) parts.push({ at: i, text: full.slice(i, i + PART), low: full.slice(Math.max(0, i - 40), i + PART + 40).toLowerCase(), score: 0 });
    const words = new Set(find.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(w => w.length > 2 || /\d/.test(w)));
    for (const w of words) {
      const hits = parts.filter(p => p.low.includes(w));
      for (const p of hits) p.score += Math.log(1 + parts.length / hits.length);
    }
    return parts.filter(p => p.score).sort((a, b) => b.score - a.score || a.at - b.at).slice(0, Math.max(1, Math.floor(max / (PART + 30))))
      .sort((a, b) => a.at - b.at).map(p => `[From character ${p.at}]\n${p.text}`).join('\n\n');
  }
  const answer = (full, max, start, find, pdf = false, title = document.title, url = location.href) => ({
    title: title || decodeURIComponent(new URL(url).pathname.split('/').pop()), url, pdf, start, total: full.length,
    ...(find ? { found: passages(full, find, max) } : { text: full.slice(start, start + max) })
  });

  globalThis.__strata = {
    pdfText, answer,
    /** The page's or PDF's text. `start` continues a long one, `find` gives the parts with those words. */
    text(max, start = 0, find = '', from = 1) {
      if (isPdf) return (pdf ||= pdfText(() => document)).then(t => answer(t, max, start, find, true), e => { pdf = null; return { error: e.message }; });
      const main = document.querySelector('main, [role=main], article');
      const focus = main?.innerText || '';
      const root = focus.length > 600 ? main : document.body;
      next = Math.max(next, from);
      const out = answer(root ? mark(tidy(root.innerText), root) : '', max, start, find), links = {};
      for (const [, ref] of (out.found ?? out.text).matchAll(/\[(e\d+)\]/g)) {
        const el = refs.get(ref)?.deref();
        if (el && linkOf(el)) { links[ref] = el.href; seen.add(ref); }
      }
      return { ...out, links, next };
    },
    /** Links, buttons and fields, those in the main part of the page first. `fresh` gives only the ones not listed before. */
    elements(max, find, fresh, from = 1) {
      if (isPdf) return { title: document.title, url: location.href, pdf: true };
      const query = (find || '').toLowerCase();
      const lines = [], links = {};
      next = Math.max(next, from);
      let more = 0;
      const main = document.querySelector('main, [role=main]');
      const all = [...walk(document)].filter(el => el.matches(SELECTOR));
      if (main) all.sort((a, b) => main.contains(b) - main.contains(a));
      for (const el of all) {
        if ((fresh && seen.has(known(el))) || !visible(el)) continue;
        const d = describe(el);
        if (!d.label && d.kind === 'link') continue;
        if (query && !`${d.kind} ${d.label}`.toLowerCase().includes(query)) continue;
        if (lines.length >= max) { more++; continue; }
        const ref = refFor(el);
        seen.add(ref);
        if (linkOf(el)) links[ref] = el.href;
        let extra = '';
        if (d.secret) extra = ' (private: the person fills this in)';
        else if (el.type === 'checkbox' || el.type === 'radio') extra = el.checked ? ' (checked)' : ' (not checked)';
        else if (el.tagName === 'SELECT') extra = ` = "${clean(el.selectedOptions[0]?.text, 60)}" options: ${[...el.options].slice(0, 25).map(o => clean(o.text, 40)).join(' | ')}`;
        else if (editable(el)) extra = ` = "${clean(el.isContentEditable ? el.innerText : el.value, 80)}"`;
        if (el.disabled) extra += ' (disabled)';
        lines.push(`${ref} ${d.kind} "${d.label}"${extra}`);
      }
      return { title: document.title, url: location.href, lines, more, links, next, scroll: `${Math.round(scrollY)} of ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}` };
    },
    inspect(ref) {
      const el = find(ref);
      return el ? { ...describe(el), site: site(), url: location.href } : null;
    },
    click(ref, expect) {
      const { el, error } = checked(ref, expect);
      if (error) return { error };
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 };
      el.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
      el.dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 }));
      el.focus?.();
      el.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerType: 'mouse', isPrimary: true }));
      el.dispatchEvent(new MouseEvent('mouseup', at));
      el.click();
      return { ok: true };
    },
    type(ref, text, submit, expect) {
      const { el, error } = checked(ref, expect);
      if (error) return { error };
      if (!editable(el)) return { error: 'That element does not take text.' };
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      setValue(el, text);
      if (submit) {
        const key = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true };
        const go = el.dispatchEvent(new KeyboardEvent('keydown', key));
        el.dispatchEvent(new KeyboardEvent('keyup', key));
        if (go && el.form) el.form.requestSubmit();
      }
      return { ok: true };
    },
    select(ref, option, expect) {
      const { el, error } = checked(ref, expect);
      if (error) return { error };
      if (el.tagName !== 'SELECT') return { error: 'That element is not a dropdown list. Click it instead.' };
      const want = option.trim().toLowerCase();
      const hit = [...el.options].find(o => o.text.trim().toLowerCase() === want || o.value.toLowerCase() === want);
      if (!hit) return { error: `No option "${option}".` };
      el.value = hit.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    },
    scroll(direction) {
      if (isPdf) return { error: 'A PDF cannot be scrolled from here. Use read_page with start or find.' };
      const step = innerHeight * 0.85;
      if (direction === 'top') scrollTo({ top: 0, behavior: 'instant' });
      else if (direction === 'bottom') scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      else scrollBy({ top: direction === 'up' ? -step : step, behavior: 'instant' });
      return { ok: true, end: innerHeight + scrollY >= document.documentElement.scrollHeight - 2 };
    },
    /** How many elements the model has not been told about. */
    unseen() {
      let n = 0;
      for (const el of walk(document)) if (el.matches(SELECTOR) && !seen.has(known(el)) && visible(el)) n++;
      return n;
    }
  };
})();
