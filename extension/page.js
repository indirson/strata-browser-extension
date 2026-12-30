// Runs inside the web page, isolated from the page's own scripts.
(() => {
  if (globalThis.__strata) return;
  const refs = new Map();
  const ids = new WeakMap();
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

  globalThis.__strata = {
    /** The page's text without empty lines and repeated long ones. `start` continues a long page. */
    text(max, start = 0) {
      const main = document.querySelector('main, [role=main], article');
      const focus = main?.innerText || '';
      const seen = new Set();
      const full = (focus.length > 600 ? focus : document.body?.innerText || '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => {
        if (!l) return false;
        if (l.length < 30) return true; // short values may repeat for good reason, as in tables
        if (seen.has(l)) return false;
        seen.add(l);
        return true;
      }).join('\n');
      return { title: document.title, url: location.href, text: full.slice(start, start + max), start, total: full.length };
    },
    elements(max, find) {
      const query = (find || '').toLowerCase();
      const lines = [];
      let more = 0;
      for (const el of walk(document)) {
        if (!el.matches(SELECTOR) || !visible(el)) continue;
        const d = describe(el);
        if (!d.label && d.kind === 'link') continue;
        if (query && !`${d.kind} ${d.label}`.toLowerCase().includes(query)) continue;
        if (lines.length >= max) { more++; continue; }
        let ref = ids.get(el);
        if (!ref) { ref = `e${next++}`; ids.set(el, ref); refs.set(ref, new WeakRef(el)); }
        let extra = '';
        if (d.secret) extra = ' (private: the person fills this in)';
        else if (el.type === 'checkbox' || el.type === 'radio') extra = el.checked ? ' (checked)' : ' (not checked)';
        else if (el.tagName === 'SELECT') extra = ` = "${clean(el.selectedOptions[0]?.text, 60)}" options: ${[...el.options].slice(0, 25).map(o => clean(o.text, 40)).join(' | ')}`;
        else if (editable(el)) extra = ` = "${clean(el.isContentEditable ? el.innerText : el.value, 80)}"`;
        if (el.disabled) extra += ' (disabled)';
        lines.push(`${ref} ${d.kind} "${d.label}"${extra}`);
      }
      return { title: document.title, url: location.href, lines, more, scroll: `${Math.round(scrollY)} of ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}` };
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
      const step = innerHeight * 0.85;
      if (direction === 'top') scrollTo({ top: 0, behavior: 'instant' });
      else if (direction === 'bottom') scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      else scrollBy({ top: direction === 'up' ? -step : step, behavior: 'instant' });
      return { ok: true };
    }
  };
})();
