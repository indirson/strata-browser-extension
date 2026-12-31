// Small Markdown renderer. It builds DOM nodes and never uses innerHTML, so a reply cannot inject code.
// Images are shown as plain text: loading one could leak page content to another site.
function inline(parent, text) {
  const re = /(`+)([\s\S]+?)\1|\*\*([^*]+(?:\*(?!\*)[^*]+)*)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    parent.append(text.slice(last, m.index));
    let el;
    if (m[2] !== undefined) { el = document.createElement('code'); el.textContent = m[2]; }
    else if (m[3] !== undefined) { el = document.createElement('strong'); inline(el, m[3]); }
    else if (m[4] !== undefined) { el = document.createElement('em'); inline(el, m[4]); }
    else { el = document.createElement('a'); el.href = m[6]; el.title = m[6]; el.target = '_blank'; el.rel = 'noreferrer noopener'; el.dir = 'auto'; inline(el, m[5]); }
    parent.append(el);
    last = m.index + m[0].length;
  }
  parent.append(text.slice(last));
}
/**
 * Turn the refs of page links into their addresses: [Blue chair](e12). The addresses come from the page, not from the model.
 * A ref that was never given becomes plain text.
 */
export const linked = (text, links = {}) => text.split(/(```[\s\S]*?(?:```|$))/).map((part, i) => {
  if (i % 2) return part;
  const url = ref => Object.hasOwn(links, ref) && /^https?:\/\//.test(links[ref]) && links[ref].replace(/[()*`\s]/g, c => `%${c.charCodeAt(0).toString(16)}`);
  return part.replace(/\[((?:[^[\]\n]|\[[^[\]\n]*\])+)\]\([#<]?(e\d+)>?\)/g, (_, name, ref) => url(ref) ? `[${name.replace(/\[/g, '(').replace(/\]/g, ')')}](${url(ref)})` : name)
    .replace(/\[(e\d+)\](?!\()|\((e\d+)\)/g, (all, a, b) => url(a || b) ? `[(open)](${url(a || b)})` : all)
    .replace(/\[([^[\]\n]+)\]\(e?\d*$/, '$1'); // still being written
}).join('');
/** The links an answer uses. */
export const usedLinks = (text, links) => Object.fromEntries([...new Set(text.match(/\be\d+\b/g))].filter(ref => Object.hasOwn(links, ref)).map(ref => [ref, links[ref]]));
const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim());

export function render(target, source) {
  target.replaceChildren();
  const lines = source.replace(/\r/g, '').split('\n');
  const add = (tag, text) => { const el = document.createElement(tag); el.dir = 'auto'; if (text !== undefined) inline(el, text); target.append(el); return el; };
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    let m;
    if (!line.trim()) { i++; continue; }
    if ((m = line.match(/^\s*(```+|~~~+)(.*)$/))) {
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) code.push(lines[i]);
      i++;
      const box = add('div'); box.className = 'code'; box.dir = 'ltr';
      const copy = document.createElement('button');
      copy.textContent = 'Copy'; copy.type = 'button';
      copy.onclick = async () => { await navigator.clipboard.writeText(code.join('\n')); copy.textContent = 'Copied'; setTimeout(() => (copy.textContent = 'Copy'), 1500); };
      const pre = document.createElement('pre'); pre.textContent = code.join('\n');
      box.append(copy, pre);
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) { add(m[1].length < 3 ? 'h2' : 'h3', m[2]); i++; }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { add('hr'); i++; }
    else if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const stack = [];
      for (; i < lines.length; i++) {
        const li = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!li) { if (lines[i].trim() && /^\s{2,}/.test(lines[i])) { const p = stack.at(-1).list.lastChild; p.append(document.createElement('br')); inline(p, lines[i].trim()); continue; } break; }
        const depth = li[1].length, tag = /\d/.test(li[2]) ? 'ol' : 'ul';
        while (stack.length > 1 && depth < stack.at(-1).depth) stack.pop();
        if (!stack.length || depth > stack.at(-1).depth + 1) {
          const list = document.createElement(tag); list.dir = 'auto';
          if (tag === 'ol') list.start = parseInt(li[2]);
          (stack.at(-1)?.list.lastChild || target).append(list);
          stack.push({ list, depth });
        }
        const item = document.createElement('li'); inline(item, li[3]); stack.at(-1).list.append(item);
      }
    } else if (line.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || '')) {
      const wrap = add('div'); wrap.className = 'table';
      const table = document.createElement('table'); wrap.append(table);
      const row = (values, tag) => { const tr = table.insertRow(); for (const v of values) { const c = document.createElement(tag); inline(c, v); tr.append(c); } };
      row(cells(line), 'th');
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) row(cells(lines[i]), 'td');
    } else if (/^\s*>/.test(line)) {
      const quote = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ''));
      add('blockquote', quote.join('\n'));
    } else {
      const para = [line];
      for (i++; i < lines.length && lines[i].trim() && !/^\s*(```|~~~|#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/.test(lines[i]); i++) para.push(lines[i]);
      add('p', para.join('\n'));
    }
  }
}
