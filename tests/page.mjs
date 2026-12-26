// Just enough of a page for the tests that draw a block without a browser.
export const all = (n, out = []) => { if (n?.nodeType === 1) { out.push(n); n.children.forEach((c) => all(c, out)); } return out; };
export const node = (tag) => {
  const classes = new Set();
  const n = {
    nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, children: [], attrs: {}, listeners: {}, parentElement: null, textContent: '', value: '',
    style: { setProperty(k, v) { this[k] = v; } },
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
      toggle: (c, on) => ((on ?? !classes.has(c)) ? classes.add(c) : classes.delete(c)),
    },
    get className() { return [...classes].join(' '); },
    set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute: (k) => n.attrs[k] ?? null, removeAttribute(k) { delete n.attrs[k]; },
    addEventListener(t, fn) { (n.listeners[t] ||= []).push(fn); },
    fire(t) { for (const fn of n.listeners[t] || []) fn({ type: t }); },
    append(...kids) { for (const k of kids) { k.parentElement = n; n.children.push(k); } },
    replaceChildren(...kids) { n.children = []; n.append(...kids); },
    closest(sel) { for (let at = n; at; at = at.parentElement) if (at.classList.contains(sel.slice(1))) return at; return null; },
    querySelector: (sel) => all(n).find((x) => x !== n && x.classList.contains(sel.slice(1))) || null,
    querySelectorAll: (sel) => all(n).filter((x) => x !== n && x.classList.contains(sel.slice(1))),
    focus() { document.activeElement = n; }, click() { n.fire('click'); }, remove() { if (n.parentElement) n.parentElement.children = n.parentElement.children.filter((k) => k !== n); n.parentElement = null; },
    isConnected: true,
  };
  if (tag === 'template') n.content = { firstElementChild: null };
  Object.defineProperty(n, 'innerHTML', { set() { if (n.content) n.content.firstElementChild = node('svg'); } });
  return n;
};
export const root = node('div');
export const onWindow = {};
globalThis.window = globalThis;
globalThis.document = { createElement: node, createTextNode: (t) => ({ nodeType: 3, textContent: t }), getElementById: (id) => (id === 'anupress-root' ? root : null), body: node('body') };
globalThis.addEventListener = (t, fn) => { (onWindow[t] ||= []).push(fn); };
globalThis.removeEventListener = (t, fn) => { onWindow[t] = (onWindow[t] || []).filter((f) => f !== fn); };
export const fire = (t) => { for (const fn of [...(onWindow[t] || [])]) fn({ type: t }); };
