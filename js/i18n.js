// Translation for Schleping.Net, through the Apps Script backend (Google Translate).
//
// t('English text')  App text. Missing translations are collected, fetched in one batch,
//                    cached in the browser, then onTranslated() fires so the UI re-renders.
// contentFor(...)    Other schlepers' posts. Same batching; the server looks the text up by id.
import { translateUi, translateContent, LOCAL, CAN_GO_LIVE } from './api.js';
import { htmlLang } from './data/locales.js';

let lang = 'en', table = {}, tried = new Set(), pending = new Set(), timer = null, listener = () => {};
let offline = !CAN_GO_LIVE; // demo mode still translates; only a missing backend URL turns it off
const store = (l) => 'schlep.ui.' + l;
const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();

export const getLang = () => lang;
export const translationOn = () => !offline;
export const onTranslated = (fn) => { listener = fn; };
// Busy signal for the loader: true while interface text for the chosen language is on its way.
let busyFn = () => {}, inflight = 0;
export const onTranslating = (fn) => { busyFn = fn; };
const busy = (d) => { inflight = Math.max(0, inflight + d); busyFn(inflight > 0); };

export function setUiLang(l) {
  if (l === lang && Object.keys(table).length) return;
  lang = l; tried = new Set(); pending.clear(); cPending.clear(); cTried = new Set();
  try { table = JSON.parse(localStorage.getItem(store(l)) || '{}'); } catch (e) { table = {}; }
  document.documentElement.lang = htmlLang(l);
}

export function t(s, vars) {
  let out = s;
  if (lang !== 'en') {
    const tr = table[s];
    // Use a translation only if it kept every {placeholder}; otherwise fall back to English.
    if (typeof tr === 'string' && tr && holes(tr) === holes(s)) out = tr;
    else if (tr === undefined && !tried.has(s) && !offline) { pending.add(s); if (!timer) timer = setTimeout(flush, 50); }
  }
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : out;
}
export const plural = (n, one, many) => (n === 1 ? t(one, { n }) : t(many, { n }));

async function flush() {
  timer = null;
  const l = lang, want = [...pending].filter((s) => !tried.has(s));
  pending.clear();
  if (!want.length) return;
  want.forEach((s) => tried.add(s));
  let got = false;
  busy(1);
  try {
    for (let i = 0; i < want.length; i += 150) {
      let res = null;
      try { res = await translateUi(l, want.slice(i, i + 150)); } catch (e) { res = null; }
      if (res === null) { offline = true; break; }
      if (l !== lang) return;
      Object.assign(table, res); got = true;
    }
  } finally { busy(-1); }
  if (!got) return;
  try { localStorage.setItem(store(l), JSON.stringify(table)); } catch (e) { /* storage full or blocked */ }
  listener();
}

/* ---------- other schlepers' posts ---------- */
const content = new Map();
const cPending = new Map();
let cTried = new Set(), cTimer = null;

/** item = {type, id, field}. Returns {text, same} once known, else null (and queues it). */
export function contentFor(item, text) {
  const k = `${lang}|${item.type}:${item.id}:${item.field}|${text}`;
  if (content.has(k)) return content.get(k);
  if (!offline && !cTried.has(k)) { cPending.set(k, item); if (!cTimer) cTimer = setTimeout(cFlush, 80); }
  return null;
}
async function cFlush() {
  cTimer = null;
  const l = lang, entries = [...cPending];
  cPending.clear();
  entries.forEach(([k]) => cTried.add(k));
  let got = false;
  for (let i = 0; i < entries.length; i += 40) {
    const chunk = entries.slice(i, i + 40);
    let res = null;
    try {
      if (LOCAL) {
        // Demo posts live only in this browser, so send their text rather than an id.
        const texts = chunk.map(([k]) => k.slice(k.indexOf('|', k.indexOf('|') + 1) + 1).replace(/\s*\n\s*/g, ' ').slice(0, 300));
        const tr = await translateUi(l, texts);
        res = tr === null ? null : texts.map((x) => (tr[x] ? { text: tr[x], same: tr[x].trim() === x.trim() } : null));
      } else res = await translateContent(l, chunk.map(([, it]) => it));
    } catch (e) { res = null; }
    if (res === null) { offline = true; break; }
    if (l !== lang) return;
    res.forEach((r, j) => { if (r && typeof r.text === 'string') { content.set(chunk[j][0], { text: r.text, same: !!r.same }); got = true; } });
  }
  if (got) listener();
}
