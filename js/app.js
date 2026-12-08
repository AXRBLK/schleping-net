/* global d3, google */
import { world, call, DEMO, setToken, hasToken, demoSignIn, demoSignOut, resetDemo } from './api.js';
import { createGlobe, zoomForScale } from './globe.js';
import { createMap } from './map.js';
import { prepareBagPhoto } from './cutout.js';
import { searchCities } from './data/cities.js';
import { CATEGORIES } from './data/catalog.js';

const CFG = window.SCHLEP_CONFIG || {};
const ENTER_FLAT = 5.6, EXIT_FLAT = 5.0;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeImg = (u) => (/^https:\/\//.test(u || '') || /^data:image\/(png|jpeg|webp);base64,/.test(u || '') ? u : '');

const state = { sel: null, hot: null, cityList: null, filter: null, tab: 'schleps', flat: false, theme: 'night', signedIn: false };
let globe, mapApi = null;

/* ---------------- lookups ---------------- */
const by = (arr) => { const m = new Map(); arr.forEach((x) => m.set(x.id, x)); return m; };
let S, M, B, G; // schlepers, models, brands, bags by id
function index() { S = by(world.schlepers); M = by(world.models); B = by(world.brands); G = by(world.bags); }
const me = () => (world.me ? S.get(world.me) : null);
const bagsOf = (sid) => world.bags.filter((b) => b.schleper_id === sid);
const schlepsOf = (sid) => world.schleps.filter((s) => s.schleper_id === sid).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
const bagName = (bag) => { const m = M.get(bag.model_id); return m ? `${(B.get(m.brand_id) || {}).name || ''} ${m.name}`.trim() : 'Unknown bag'; };
const tagsOfModel = (m) => (m && m.style_tags ? m.style_tags.split(',').filter(Boolean) : []);
const score = (type, id) => world.scores[type + ':' + id] || 0;
const myVote = (type, id) => world.myVotes[type + ':' + id] || 0;
const follows = (a, b) => world.follows.some((f) => f.follower_id === a && f.followee_id === b);
const followers = (sid) => world.follows.filter((f) => f.followee_id === sid).length;
const km = (s) => d3.geoDistance([s.origin_lng, s.origin_lat], [s.dest_lng, s.dest_lat]) * 6371;
const fmtKm = (n) => Math.round(n).toLocaleString('en-US');
const fmtDates = (s) => [s.start_date, s.end_date].filter(Boolean).join(' to ');

function styleOf(sid) {
  const models = new Set(), brands = new Set(), tags = new Set();
  for (const b of bagsOf(sid)) { const m = M.get(b.model_id); if (!m) continue; models.add(m.id); brands.add(m.brand_id); tagsOfModel(m).forEach((t) => tags.add(t)); }
  return { models, brands, tags };
}
// Similarity: same exact model counts 3, same brand 1, each shared style tag 1.
function kindred(sid) {
  const mine = styleOf(sid), out = [];
  for (const o of world.schlepers) {
    if (o.id === sid) continue;
    const st = styleOf(o.id), why = []; let pts = 0;
    for (const id of st.models) if (mine.models.has(id)) { pts += 3; why.push({ t: 'model', v: id, label: 'Bag twin: ' + M.get(id).name }); }
    for (const id of st.brands) if (mine.brands.has(id)) { pts += 1; why.push({ t: 'brand', v: id, label: B.get(id).name }); }
    for (const t of st.tags) if (mine.tags.has(t)) { pts += 1; why.push({ t: 'tag', v: t, label: '#' + t }); }
    if (pts) out.push({ s: o, pts, why });
  }
  return out.sort((a, b) => b.pts - a.pts).slice(0, 6);
}
function matches(sid, f) {
  if (!f) return true;
  const st = styleOf(sid);
  return f.t === 'model' ? st.models.has(f.v) : f.t === 'brand' ? st.brands.has(f.v) : st.tags.has(f.v);
}
const filterLabel = (f) => (f.t === 'model' ? bagName({ model_id: f.v }) : f.t === 'brand' ? (B.get(f.v) || {}).name : '#' + f.v);

/* ---------------- wireframe bag glyphs (placeholder when a bag has no photo) ---------------- */
const GLYPH = {
  backpack: '<path d="M16 22c0-8 4-12 8-12s8 4 8 12v16a3 3 0 0 1-3 3H19a3 3 0 0 1-3-3z"/><path d="M20 10V8a4 4 0 0 1 8 0v2M19 28h10v8H19zM16 24h16"/>',
  duffel: '<rect x="6" y="18" width="36" height="20" rx="8"/><path d="M16 18c0-8 16-8 16 0M6 28h36M14 18v20M34 18v20"/>',
  roller: '<rect x="14" y="12" width="20" height="28" rx="2"/><path d="M20 12V5h8v7M19 18v16M24 18v16M29 18v16"/><circle cx="18" cy="43" r="2"/><circle cx="30" cy="43" r="2"/>',
  tote: '<path d="M10 20h28l-3 22H13z"/><path d="M17 20c0-12 14-12 14 0M10 26h28"/>',
  messenger: '<rect x="8" y="18" width="32" height="22" rx="3"/><path d="M8 26h32M4 40 14 8h20l10 32M22 30h4"/>',
};
const glyphFor = (cat) => GLYPH[{ 'travel pack': 'backpack', daypack: 'backpack', briefcase: 'messenger', sling: 'messenger', other: 'tote' }[cat] || cat] || GLYPH.tote;
function bagPic(bag) {
  const u = safeImg(bag.image_url), m = M.get(bag.model_id);
  return u ? `<img src="${esc(u)}" alt="${esc(bagName(bag))}" loading="lazy" referrerpolicy="no-referrer">`
    : `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true">${glyphFor(m ? m.category : '')}</svg>`;
}
const avatar = (s) => { const u = safeImg(s.avatar_url); return `<div class="avatar">${u ? `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer">` : esc((s.handle || '?')[0].toUpperCase())}</div>`; };
function voteHtml(type, id, rowDir) {
  const v = myVote(type, id);
  return `<div class="vote"><button class="up ${v === 1 ? 'on' : ''}" data-act="vote" data-type="${type}" data-id="${esc(id)}" data-v="1" aria-label="Upvote" aria-pressed="${v === 1}">▲</button><span>${score(type, id)}</span><button class="down ${v === -1 ? 'on' : ''}" data-act="vote" data-type="${type}" data-id="${esc(id)}" data-v="-1" aria-label="Downvote" aria-pressed="${v === -1}">▼</button></div>`;
}
const chip = (t, v, label, active) => `<button class="chip ${active ? 'active' : ''}" data-act="filter" data-t="${t}" data-v="${esc(v)}" title="Show schlepers who carry this">${esc(label)}</button>`;
function modelChips(m) {
  if (!m) return '';
  const b = B.get(m.brand_id);
  return `<div class="chips">${b ? chip('brand', b.id, b.name) : ''}${tagsOfModel(m).map((t) => chip('tag', t, '#' + t)).join('')}</div>`;
}

/* ---------------- globe / map layers ---------------- */
function layers() {
  const points = [], arcs = [], sel = state.sel && S.get(state.sel);
  const groups = new Map();
  for (const s of world.schlepers) {
    if (s.home_lat == null) continue;
    const key = s.home_lat.toFixed(1) + ',' + s.home_lng.toFixed(1);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  for (const [key, list] of groups) {
    const hasSel = sel && list.includes(sel), hit = list.filter((s) => matches(s.id, state.filter));
    const city = list[0].home_city.split(',')[0];
    points.push({ id: 'home:' + key, kind: 'home', lat: list[0].home_lat, lng: list[0].home_lng, r: 3.5 + 1.6 * Math.sqrt(list.length - 1), members: list.map((s) => s.id),
      label: hasSel ? `@${sel.handle} · ${city}` : list.length > 1 ? `${city} · ${list.length} schlepers` : `@${list[0].handle} · ${city}`,
      selected: hasSel, showLabel: hasSel || (!!state.filter && hit.length > 0), dim: sel ? !hasSel : state.filter ? !hit.length : false });
  }
  if (sel) {
    const seen = new Set();
    for (const s of schlepsOf(sel.id)) {
      const hot = state.hot === s.id;
      arcs.push({ from: [s.origin_lng, s.origin_lat], to: [s.dest_lng, s.dest_lat], strong: true, hot });
      for (const [city, lat, lng] of [[s.dest_city, s.dest_lat, s.dest_lng], [s.origin_city, s.origin_lat, s.origin_lng]]) {
        const k = lat.toFixed(1) + ',' + lng.toFixed(1);
        if (seen.has(k) || (Math.abs(lat - sel.home_lat) < 0.15 && Math.abs(lng - sel.home_lng) < 0.15)) continue;
        seen.add(k);
        points.push({ id: 'dest:' + s.id + k, kind: 'dest', lat, lng, r: 3.5, label: city.split(',')[0], pick: true, schlep: s.id, showLabel: hot });
      }
    }
    if (state.hot) for (const m of world.moments) if (m.schlep_id === state.hot && m.lat != null) points.push({ id: 'pin:' + m.id, kind: 'pin', lat: m.lat, lng: m.lng, label: m.title || m.place, showLabel: true, pick: true, schlep: state.hot });
  } else {
    for (const s of world.schleps) if (matches(s.schleper_id, state.filter)) arcs.push({ from: [s.origin_lng, s.origin_lat], to: [s.dest_lng, s.dest_lat] });
  }
  return { points, arcs };
}

/* ---------------- rendering ---------------- */
function render() {
  index();
  const { points, arcs } = layers();
  globe.setData(points, arcs);
  if (mapApi) mapApi.setData(points, arcs);
  renderTop(); renderFeed(); renderDrawer(); renderStats();
}

function renderTop() {
  const m = me(), a = [];
  a.push(`<button class="only-mobile" data-act="toggle-feed">Top</button>`);
  if (m) a.push(`<button data-act="add-schlep">+ Log schlep</button><button data-act="add-bag">+ Add bag</button><button class="primary" data-act="my-trunk">My trunk</button><button class="ghost" data-act="sign-out" title="Sign out">⏻</button>`);
  else if (state.signedIn) a.push(`<button class="primary" data-act="edit-profile">Set your home base</button><button class="ghost" data-act="sign-out" title="Sign out">⏻</button>`);
  else a.push(`<button class="primary" data-act="sign-in">${DEMO ? 'Try it as a schleper' : 'Sign in'}</button>`);
  a.push(`<button data-act="theme" title="Switch between light and dark mode" aria-label="Switch to ${state.theme === 'night' ? 'light' : 'dark'} mode">${state.theme === 'night' ? '☀ Light' : '☾ Dark'}</button>`);
  $('#actions').innerHTML = a.join('');
  $('#filter-chip').innerHTML = state.filter ? `<button class="chip active" data-act="clear-filter" title="Clear filter">${esc(filterLabel(state.filter))} ✕</button>` : '';
  const banner = $('#demo-banner');
  banner.hidden = !DEMO;
  if (DEMO) banner.innerHTML = `Demo mode: sample schlepers are fictional and changes stay in this browser.<button data-act="reset-demo">Reset</button>`;
}

function renderStats() {
  const total = world.schleps.reduce((n, s) => n + km(s), 0);
  $('#stats').innerHTML = `<b>${world.schlepers.length}</b> schlepers · <b>${world.bags.length}</b> bags · <b>${world.schleps.length}</b> schleps · <b>${fmtKm(total)}</b> km schlepped`;
  $('#view-label').textContent = state.flat ? 'FLAT · GOOGLE MAPS' : 'GLOBE';
}

function renderFeed() {
  const tabs = [['schleps', 'Top schleps'], ['bags', 'Top bags'], ['people', 'Schlepers']];
  let h = `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${state.tab === k}" class="${state.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>`;
  const ok = (sid) => matches(sid, state.filter);
  if (state.tab === 'schleps') {
    const list = world.schleps.filter((s) => ok(s.schleper_id)).sort((a, b) => score('schlep', b.id) - score('schlep', a.id)).slice(0, 60);
    h += list.map((s) => { const p = S.get(s.schleper_id) || {}; return `<div class="row click ${state.hot === s.id ? 'hot' : ''}" data-act="open-schlep" data-id="${esc(s.id)}">${voteHtml('schlep', s.id)}<div class="body"><div class="title">${esc(s.title)}</div><div class="dim">${esc(s.origin_city.split(',')[0])} → ${esc(s.dest_city.split(',')[0])}</div><div class="mono">@${esc(p.handle)} · ${fmtKm(km(s))} km</div></div></div>`; }).join('') || `<div class="empty">No schleps logged yet. Be the first.</div>`;
  } else if (state.tab === 'bags') {
    const list = world.bags.filter((b) => ok(b.schleper_id)).sort((a, b) => score('bag', b.id) - score('bag', a.id)).slice(0, 60);
    h += list.map((b) => { const p = S.get(b.schleper_id) || {}, m = M.get(b.model_id); return `<div class="row">${voteHtml('bag', b.id)}<div class="thumb">${bagPic(b)}</div><div class="body"><div class="title">${esc(bagName(b))}</div><button class="ghost small mono" data-act="open-schleper" data-id="${esc(p.id)}">@${esc(p.handle)} · ${esc((p.home_city || '').split(',')[0])}</button>${modelChips(m)}</div></div>`; }).join('') || `<div class="empty">No bags in any trunk yet.</div>`;
  } else {
    const list = world.schlepers.filter((s) => ok(s.id)).sort((a, b) => followers(b.id) - followers(a.id));
    h += list.map((s) => `<div class="row click ${state.sel === s.id ? 'hot' : ''}" data-act="open-schleper" data-id="${esc(s.id)}">${avatar(s)}<div class="body"><div class="title">${esc(s.display_name)}</div><div class="mono">@${esc(s.handle)} · ${esc(s.home_city.split(',')[0])}</div><div class="dim">${bagsOf(s.id).length} bags · ${schlepsOf(s.id).length} schleps · ${followers(s.id)} followers</div></div></div>`).join('') || `<div class="empty">No schlepers match.</div>`;
  }
  $('#feed').innerHTML = h;
}

function followBtn(s) {
  const m = me();
  if (m && m.id === s.id) return '';
  const on = m && follows(m.id, s.id);
  return `<button class="small ${on ? 'on' : ''}" data-act="follow" data-id="${esc(s.id)}" aria-pressed="${!!on}">${on ? 'Following' : 'Follow'}</button>`;
}

function renderDrawer() {
  const el = $('#drawer');
  if (state.cityList && !state.sel) {
    const list = state.cityList.map((id) => S.get(id)).filter(Boolean);
    el.hidden = false;
    el.innerHTML = `<div class="profile-head"><button class="ghost close" data-act="close-drawer" aria-label="Close">✕</button><div class="mono">Home base</div><h2>${esc(list[0] ? list[0].home_city : '')}</h2><div class="dim">${list.length} schlepers call this home</div></div>` +
      list.map((s) => `<div class="row click" data-act="open-schleper" data-id="${esc(s.id)}">${avatar(s)}<div class="body"><div class="title">${esc(s.display_name)}</div><div class="mono">@${esc(s.handle)}</div><div class="dim">${esc(s.bio)}</div></div></div>`).join('');
    return;
  }
  const s = state.sel && S.get(state.sel);
  if (!s) { el.hidden = true; el.innerHTML = ''; return; }
  const mine = world.me === s.id, bags = bagsOf(s.id), schleps = schlepsOf(s.id), total = schleps.reduce((n, x) => n + km(x), 0);
  let h = `<div class="profile-head"><button class="ghost close" data-act="close-drawer" aria-label="Close profile">✕</button>${avatar(s)}<h2>${esc(s.display_name)}</h2><div class="mono">@${esc(s.handle)} · home base ${esc(s.home_city)}</div>${s.bio ? `<p>${esc(s.bio)}</p>` : ''}
    <div class="statline"><div><b>${bags.length}</b><span class="mono">bags</span></div><div><b>${schleps.length}</b><span class="mono">schleps</span></div><div><b>${fmtKm(total)}</b><span class="mono">km</span></div><div><b>${followers(s.id)}</b><span class="mono">followers</span></div></div>
    <div style="margin-top:10px;display:flex;gap:8px">${followBtn(s)}${mine ? `<button class="small" data-act="edit-profile">Edit profile</button>` : ''}<button class="small" data-act="fly-home" data-id="${esc(s.id)}">Zoom to home</button></div></div>`;

  h += `<div class="section"><h3><span>Trunk</span>${mine ? `<button class="small" data-act="add-bag">+ Add bag</button>` : ''}</h3>`;
  h += bags.length ? `<div class="trunk">${bags.map((b) => {
    const m = M.get(b.model_id), twins = world.bags.filter((x) => x.model_id === b.model_id && x.schleper_id !== s.id).length;
    return `<div class="bag"><div class="pic">${bagPic(b)}</div><div><div class="title">${esc(bagName(b))}</div>${b.nickname ? `<div class="dim">“${esc(b.nickname)}”</div>` : ''}<div class="mono">${esc(m ? m.category : '')}</div></div>${modelChips(m)}
      ${b.notes ? `<div class="dim">${esc(b.notes)}</div>` : ''}
      <div class="foot">${voteHtml('bag', b.id)}${twins ? `<button class="chip" data-act="filter" data-t="model" data-v="${esc(b.model_id)}">${twins} bag twin${twins > 1 ? 's' : ''}</button>` : ''}</div>
      ${mine ? `<div class="foot"><button class="small" data-act="tag-model" data-id="${esc(b.model_id)}">+ tag</button><button class="small" data-act="delete-bag" data-id="${esc(b.id)}">Remove</button></div>` : ''}</div>`;
  }).join('')}</div>` : `<div class="dim">${mine ? 'Your trunk is empty. Add the bag you travel with most.' : 'Nothing in this trunk yet.'}</div>`;
  h += `</div>`;

  h += `<div class="section"><h3><span>Schleps</span>${mine ? `<button class="small" data-act="add-schlep">+ Log schlep</button>` : ''}</h3>`;
  h += schleps.length ? schleps.map((x) => {
    const hot = state.hot === x.id, carried = (x.bag_ids || '').split(',').map((id) => G.get(id)).filter(Boolean);
    let d = '';
    if (hot) {
      const ms = world.moments.filter((m) => m.schlep_id === x.id).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      d = `${x.notes ? `<p>${esc(x.notes)}</p>` : ''}${carried.length ? `<div class="chips" style="margin:6px 0">${carried.map((b) => `<span class="chip">${esc(bagName(b))}</span>`).join('')}</div>` : ''}
        ${ms.length ? `<ul class="moments">${ms.map((m) => `<li><div class="mono">${esc(m.kind)}${m.date ? ' · ' + esc(m.date) : ''}${m.place ? ' · ' + esc(m.place) : ''}</div>${m.title ? `<b>${esc(m.title)}</b>` : ''}${m.note ? `<div>${esc(m.note)}</div>` : ''}${safeImg(m.image_url) ? `<img src="${esc(safeImg(m.image_url))}" alt="${esc(m.title || 'Schlep photo')}" loading="lazy" referrerpolicy="no-referrer">` : ''}</li>`).join('')}</ul>` : ''}
        ${mine ? `<div style="display:flex;gap:6px;margin-top:6px"><button class="small" data-act="add-moment" data-id="${esc(x.id)}">+ Note, pic, pin or date</button><button class="small" data-act="delete-schlep" data-id="${esc(x.id)}">Delete</button></div>` : ''}`;
    }
    return `<div class="schlep ${hot ? 'hot' : ''}" data-act="hot-schlep" data-id="${esc(x.id)}">${voteHtml('schlep', x.id)}<div class="body" style="flex:1;min-width:0"><div class="title">${esc(x.title)}</div><div class="dim">${esc(x.origin_city.split(',')[0])} → ${esc(x.dest_city.split(',')[0])} · ${fmtKm(km(x))} km</div><div class="mono">${esc(fmtDates(x))}</div>${d}</div></div>`;
  }).join('') : `<div class="dim">${mine ? 'No schleps yet. Log one and watch the line draw.' : 'No schleps logged yet.'}</div>`;
  h += `</div>`;

  const kin = kindred(s.id);
  if (kin.length) h += `<div class="section"><h3><span>Kindred schlepers</span></h3>${kin.map(({ s: o, why }) => `<div class="row" style="padding:8px 0">${avatar(o)}<div class="body"><button class="ghost" style="padding:0;font-weight:500" data-act="open-schleper" data-id="${esc(o.id)}">${esc(o.display_name)}</button><div class="mono">@${esc(o.handle)} · ${esc(o.home_city.split(',')[0])}</div><div class="chips" style="margin-top:4px">${why.slice(0, 4).map((w) => chip(w.t, w.v, w.label)).join('')}</div></div>${followBtn(o)}</div>`).join('')}</div>`;
  el.hidden = false; el.innerHTML = h;
}

/* ---------------- navigation ---------------- */
function leaveFlat(center, zoom) {
  if (!state.flat) return;
  state.flat = false; $('#stage').classList.remove('flat'); mapApi.hide();
  globe.setView(center, Math.min(zoom, EXIT_FLAT - 0.1)); globe.pause(false); renderStats();
}
function enterFlat(center, zoom) {
  if (state.flat || !mapApi) return;
  state.flat = true; mapApi.show(center, zoom); $('#stage').classList.add('flat'); globe.pause(true); renderStats();
}
function select(sid, hot = null) {
  index();
  const s = S.get(sid); if (!s) return;
  if (state.sel !== sid) $('#drawer').scrollTop = 0;
  state.sel = sid; state.hot = hot; state.cityList = null;
  if (state.flat) leaveFlat([s.home_lng, s.home_lat], EXIT_FLAT - 0.1);
  render();
  const pts = [[s.home_lng, s.home_lat]];
  const list = hot ? world.schleps.filter((x) => x.id === hot) : schlepsOf(sid);
  list.forEach((x) => pts.push([x.dest_lng, x.dest_lat], [x.origin_lng, x.origin_lat]));
  globe.fit(pts);
}
function goWorld() { state.sel = state.hot = state.cityList = null; if (state.flat) leaveFlat(globe.center(), 3); render(); globe.home(); }

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200); }
async function act(action, payload, okMsg) {
  try { await call(action, payload); state.signedIn = !!world.signedIn; render(); if (okMsg) toast(okMsg); return true; }
  catch (e) { toast(e.message); if (/sign in/i.test(e.message)) { setToken(null); state.signedIn = false; renderTop(); } return false; }
}
function needMe() {
  if (me()) return true;
  if (state.signedIn) openProfileForm(); else signIn();
  return false;
}

/* ---------------- auth ---------------- */
async function signIn() {
  if (DEMO) { demoSignIn(); await act('world'); if (!me()) openProfileForm(); return; }
  if (!CFG.GOOGLE_CLIENT_ID) return toast('Sign-in is not configured yet (missing GOOGLE_CLIENT_ID).');
  if (!window.google || !google.accounts) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => rej(new Error('Could not load Google Sign-In')); document.head.appendChild(s); }).catch((e) => toast(e.message));
  if (!window.google || !google.accounts) return;
  const dlg = $('#modal');
  dlg.innerHTML = `<form method="dialog"><h2>Sign in to Schleping.Net</h2><p class="note">Google tells us who you are. Your email is never shown to other schlepers.</p><div id="gsi"></div><div class="btns"><button value="cancel">Cancel</button></div></form>`;
  google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: async (r) => {
    setToken(r.credential); try { sessionStorage.setItem('schlep.t', r.credential); } catch (e) { /* ignore */ }
    dlg.close(); if (await act('world')) { if (!me()) openProfileForm(); else toast('Welcome back, @' + me().handle); }
  } });
  google.accounts.id.renderButton($('#gsi'), { theme: state.theme === 'paper' ? 'outline' : 'filled_black', size: 'large', shape: 'rectangular' });
  dlg.showModal();
}
async function signOut() {
  if (DEMO) demoSignOut(); else { setToken(null); try { sessionStorage.removeItem('schlep.t'); } catch (e) { /* ignore */ } if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); }
  state.signedIn = false; await act('world', {}, 'Signed out');
}

/* ---------------- forms ---------------- */
function openForm(html, onSubmit) {
  const dlg = $('#modal');
  dlg.innerHTML = `<form novalidate>${html}<div class="err" role="alert"></div><div class="btns"><button type="button" data-act="close-modal">Cancel</button><button class="primary" type="submit">Save</button></div></form>`;
  const form = $('form', dlg), err = $('.err', dlg);
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try { const msg = await onSubmit(form); if (msg) { err.textContent = msg; } else dlg.close(); }
    catch (ex) { err.textContent = ex.message; }
    btn.disabled = false;
  });
  dlg.showModal();
  return form;
}
// City / place picker: built-in gazetteer first, Google geocoder when configured.
function cityPicker(host, initial) {
  host.classList.add('picker');
  host.innerHTML = `<input type="text" autocomplete="off" placeholder="Start typing a city" value="${esc(initial ? initial.label : '')}"><div class="pop" hidden></div><div class="picked"></div>`;
  const input = $('input', host), pop = $('.pop', host), picked = $('.picked', host);
  let value = initial || null;
  const set = (c) => { value = c; input.value = c.label; pop.hidden = true; picked.textContent = `✓ ${c.lat.toFixed(2)}, ${c.lng.toFixed(2)}`; };
  if (initial) set(initial);
  const show = (items, q) => {
    pop.innerHTML = items.map((c, i) => `<button type="button" data-i="${i}"><span>${esc(c.label)}</span></button>`).join('') + (mapApi && q ? `<button type="button" data-geo="1"><span>Search Google for “${esc(q)}”</span></button>` : '') || `<div class="empty">No match in the built-in list${mapApi ? '' : '. More places unlock when Google Maps is configured'}.</div>`;
    pop.hidden = false;
    pop.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.geo) { try { show(await mapApi.geocode(q), ''); } catch (ex) { pop.innerHTML = `<div class="empty">${esc(ex.message)}</div>`; } return; }
      set(items[+b.dataset.i]);
    };
  };
  input.addEventListener('input', () => { value = null; picked.textContent = ''; const q = input.value.trim(); if (!q) { pop.hidden = true; return; } show(searchCities(q), q); });
  return { get value() { return value; } };
}

function openProfileForm() {
  const m = me() || {};
  const form = openForm(`<h2>${me() ? 'Edit profile' : 'Welcome, schleper'}</h2>
    <p class="note">Every schleper has a home base. It is shown at city level only, never an address.</p>
    <div class="two"><label>Handle<input name="handle" required maxlength="20" pattern="[a-zA-Z0-9_]{3,20}" value="${esc(m.handle || '')}" placeholder="one_bag_wonder"></label>
    <label>Display name<input name="display_name" maxlength="40" value="${esc(m.display_name || '')}"></label></div>
    <label>Home base<div id="home-pick"></div></label>
    <label>Bio<textarea name="bio" maxlength="200" placeholder="What do you carry, and why?">${esc(m.bio || '')}</textarea></label>`,
  async (f) => {
    const home = pick.value; if (!home) return 'Pick your home base from the list';
    const ok = await call('saveProfile', { handle: f.handle.value, display_name: f.display_name.value, bio: f.bio.value, home_city: home.label, home_lat: home.lat, home_lng: home.lng }).then(() => true);
    if (ok) { state.signedIn = true; select(world.me); toast('Home base set. Now add a bag to your trunk.'); }
  });
  const pick = cityPicker($('#home-pick', form), m.home_city ? { label: m.home_city, lat: m.home_lat, lng: m.home_lng } : null);
}

function openBagForm() {
  if (!needMe()) return;
  let photo = null;
  const form = openForm(`<h2>Add a bag to your trunk</h2>
    <div class="two"><label>Brand<input name="brand" list="dl-brands" required maxlength="60" autocomplete="off" placeholder="Osprey"></label>
    <label>Model<input name="model" list="dl-models" required maxlength="80" autocomplete="off" placeholder="Farpoint 40"></label></div>
    <datalist id="dl-brands">${world.brands.map((b) => `<option value="${esc(b.name)}">`).join('')}</datalist><datalist id="dl-models"></datalist>
    <div id="known" class="note"></div>
    <div id="newmodel" class="two" hidden><label>Category<select name="category">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
    <label>Style tags<input name="tags" maxlength="120" placeholder="ultralight, heritage"></label></div>
    <label>Nickname (optional)<input name="nickname" maxlength="40" placeholder="Old Faithful"></label>
    <label>Photo<input name="photo" type="file" accept="image/*"></label>
    <div class="checks"><label><input type="checkbox" name="cut" checked> Cut out the background automatically</label></div>
    <div class="preview"><span class="note" id="photo-status">No photo yet. A plain backdrop gives the cleanest cutout.</span></div>
    <label>Notes (optional)<textarea name="notes" maxlength="300" placeholder="Zippers, repairs, what it has survived"></textarea></label>`,
  async (f) => {
    if (!f.brand.value.trim() || !f.model.value.trim()) return 'Brand and model are required';
    if (busy) return 'Still preparing the photo';
    await call('addBag', { brand_name: f.brand.value, model_name: f.model.value, category: f.category.value, style_tags: f.tags.value, nickname: f.nickname.value, notes: f.notes.value, image_data: photo || '' });
    select(world.me); toast('Bag saved to your trunk');
  });
  let busy = false;
  const known = $('#known', form), nm = $('#newmodel', form), find = () => {
    const b = world.brands.find((x) => x.name.toLowerCase() === form.brand.value.trim().toLowerCase());
    $('#dl-models', form).innerHTML = world.models.filter((m) => !b || m.brand_id === b.id).map((m) => `<option value="${esc(m.name)}">`).join('');
    const m = b && world.models.find((x) => x.brand_id === b.id && x.name.toLowerCase() === form.model.value.trim().toLowerCase());
    const typed = form.brand.value.trim() && form.model.value.trim();
    nm.hidden = !!m || !typed;
    known.textContent = m ? `In the catalog: ${m.category}${m.style_tags ? ' · ' + tagsOfModel(m).map((t) => '#' + t).join(' ') : ''}` : typed ? 'New to the catalog. You are adding it for every schleper.' : '';
  };
  form.brand.addEventListener('input', find); form.model.addEventListener('input', find); find();
  const prep = async () => {
    const file = form.photo.files[0], box = $('.preview', form); if (!file) return;
    busy = true; box.innerHTML = `<span class="note" id="photo-status">Reading photo</span>`;
    try {
      const r = await prepareBagPhoto(file, { cutout: form.cut.checked, onStatus: (s) => { const el = $('#photo-status', form); if (el) el.textContent = s; } });
      photo = r.dataUrl;
      box.innerHTML = `<img src="${r.dataUrl}" alt="Bag photo preview">${r.error ? `<span class="note">Cutout was not available (${esc(r.error)}). Using the original photo.</span>` : ''}`;
    } catch (e) { photo = null; box.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
    busy = false;
  };
  form.photo.addEventListener('change', prep); form.cut.addEventListener('change', prep);
}

function openSchlepForm() {
  if (!needMe()) return;
  const m = me(), bags = bagsOf(m.id);
  const form = openForm(`<h2>Log a schlep</h2>
    <label>Title<input name="title" maxlength="80" placeholder="Two weeks, one bag"></label>
    <div class="two"><label>From<div id="from-pick"></div></label><label>To<div id="to-pick"></div></label></div>
    <div class="two"><label>Start<input type="date" name="start"></label><label>End<input type="date" name="end"></label></div>
    ${bags.length ? `<label>Bags carried</label><div class="checks">${bags.map((b) => `<label><input type="checkbox" name="bag" value="${esc(b.id)}"> ${esc(bagName(b))}</label>`).join('')}</div>` : `<p class="note">Add a bag to your trunk first if you want to tag what you carried.</p>`}
    <label>Notes<textarea name="notes" maxlength="500"></textarea></label>`,
  async (f) => {
    const a = from.value, b = to.value;
    if (!a || !b) return 'Pick both cities from the list';
    if (f.start.value && f.end.value && f.end.value < f.start.value) return 'End date is before the start date';
    const before = new Set(world.schleps.map((s) => s.id));
    await call('addSchlep', { title: f.title.value, origin_city: a.label, origin_lat: a.lat, origin_lng: a.lng, dest_city: b.label, dest_lat: b.lat, dest_lng: b.lng, start_date: f.start.value, end_date: f.end.value, bag_ids: [...f.querySelectorAll('[name=bag]:checked')].map((x) => x.value).join(','), notes: f.notes.value });
    const made = world.schleps.find((s) => !before.has(s.id));
    select(world.me, made ? made.id : null); toast('Schlep logged');
  });
  const from = cityPicker($('#from-pick', form), { label: m.home_city, lat: m.home_lat, lng: m.home_lng }), to = cityPicker($('#to-pick', form), null);
}

function openMomentForm(schlepId) {
  let photo = null;
  const form = openForm(`<h2>Add to this schlep</h2>
    <label>Type<select name="kind"><option value="note">Note</option><option value="pic">Picture</option><option value="pin">Pin on the map</option><option value="date">Significant date</option></select></label>
    <label>Title<input name="title" maxlength="80"></label>
    <label>Date<input type="date" name="date"></label>
    <label id="place-row" hidden>Place<div id="place-pick"></div></label>
    <label id="pic-row" hidden>Picture<input type="file" name="photo" accept="image/*"></label>
    <label>Note<textarea name="note" maxlength="500"></textarea></label>`,
  async (f) => {
    const kind = f.kind.value, p = place.value;
    if (kind === 'pin' && !p) return 'Pick a place for the pin';
    if (kind === 'pic' && !photo) return 'Choose a picture';
    if (kind === 'date' && !f.date.value) return 'Pick the date';
    if (!f.title.value.trim() && !f.note.value.trim() && kind !== 'pic') return 'Add a title or a note';
    await call('addMoment', { schlep_id: schlepId, kind, title: f.title.value, note: f.note.value, date: f.date.value, place: p && kind === 'pin' ? p.label : '', lat: p && kind === 'pin' ? p.lat : '', lng: p && kind === 'pin' ? p.lng : '', image_data: kind === 'pic' ? photo : '' });
    render(); toast('Added');
  });
  const place = cityPicker($('#place-pick', form), null);
  const sync = () => { $('#place-row', form).hidden = form.kind.value !== 'pin'; $('#pic-row', form).hidden = form.kind.value !== 'pic'; };
  form.kind.addEventListener('change', sync); sync();
  form.photo.addEventListener('change', async () => { try { photo = (await prepareBagPhoto(form.photo.files[0], { cutout: false })).dataUrl; } catch (e) { photo = null; $('.err', form).textContent = e.message; } });
}

/* ---------------- search ---------------- */
function runSearch(q) {
  const pop = $('#q-results'); q = q.trim().toLowerCase();
  if (!q) { pop.hidden = true; return; }
  const out = [];
  world.schlepers.filter((s) => (s.handle + ' ' + s.display_name).toLowerCase().includes(q)).slice(0, 4).forEach((s) => out.push([`@${s.handle}`, 'schleper', `data-act="open-schleper" data-id="${esc(s.id)}"`]));
  world.brands.filter((b) => b.name.toLowerCase().includes(q)).slice(0, 3).forEach((b) => out.push([b.name, 'brand', `data-act="filter" data-t="brand" data-v="${esc(b.id)}"`]));
  world.models.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 4).forEach((m) => out.push([bagName({ model_id: m.id }), 'bag', `data-act="filter" data-t="model" data-v="${esc(m.id)}"`]));
  [...new Set(world.models.flatMap(tagsOfModel))].filter((t) => t.includes(q.replace('#', ''))).slice(0, 3).forEach((t) => out.push(['#' + t, 'style tag', `data-act="filter" data-t="tag" data-v="${esc(t)}"`]));
  searchCities(q, 3).forEach((c) => out.push([c.label, 'city', `data-act="fly-city" data-lat="${c.lat}" data-lng="${c.lng}"`]));
  pop.innerHTML = out.map(([l, k, attrs]) => `<button ${attrs}><span>${esc(l)}</span><span class="mono">${k}</span></button>`).join('') || `<div class="empty">Nothing found</div>`;
  pop.hidden = false;
}

/* ---------------- events ---------------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!e.target.closest('.search')) $('#q-results').hidden = true;
  if (!el) return;
  const d = el.dataset;
  if (el.closest('#q-results')) { $('#q-results').hidden = true; $('#q').value = ''; }
  switch (d.act) {
    case 'world': goWorld(); break;
    case 'tab': state.tab = d.tab; renderFeed(); break;
    case 'toggle-feed': document.body.classList.toggle('feed-open'); break;
    case 'theme': setTheme(state.theme === 'night' ? 'paper' : 'night'); break;
    case 'sign-in': signIn(); break;
    case 'sign-out': signOut(); break;
    case 'reset-demo': resetDemo(); state.sel = state.hot = null; state.signedIn = false; await act('world', {}, 'Demo reset'); break;
    case 'my-trunk': select(world.me); break;
    case 'edit-profile': openProfileForm(); break;
    case 'add-bag': openBagForm(); break;
    case 'add-schlep': openSchlepForm(); break;
    case 'add-moment': e.stopPropagation(); openMomentForm(d.id); break;
    case 'close-modal': $('#modal').close(); break;
    case 'close-drawer': state.sel = state.hot = state.cityList = null; render(); break;
    case 'open-schleper': document.body.classList.remove('feed-open'); select(d.id); break;
    case 'open-schlep': { const s = world.schleps.find((x) => x.id === d.id); document.body.classList.remove('feed-open'); if (s) select(s.schleper_id, s.id); break; }
    case 'hot-schlep': select(state.sel, state.hot === d.id ? null : d.id); break;
    case 'fly-home': { const s = S.get(d.id); globe.flyTo([s.home_lng, s.home_lat], globe.baseScale * 2 ** (ENTER_FLAT + 1.4 - zoomForScale(globe.baseScale, s.home_lat)), 1500); break; }
    case 'fly-city': globe.flyTo([+d.lng, +d.lat], globe.baseScale * 6, 1500); break;
    case 'filter': state.filter = state.filter && state.filter.t === d.t && state.filter.v === d.v ? null : { t: d.t, v: d.v }; state.sel = state.hot = null; if (state.flat) leaveFlat(globe.center(), 3); render(); if (state.filter) { const pts = world.schlepers.filter((s) => matches(s.id, state.filter)).map((s) => [s.home_lng, s.home_lat]); globe.fit(pts); toast(`${pts.length} schleper${pts.length === 1 ? '' : 's'} carry ${filterLabel(state.filter)}`); } break;
    case 'clear-filter': state.filter = null; render(); break;
    case 'vote': e.stopPropagation(); if (needMe()) act('vote', { target_type: d.type, target_id: d.id, value: +d.v }); break;
    case 'follow': e.stopPropagation(); if (needMe()) act('follow', { followee_id: d.id }); break;
    case 'delete-bag': if (confirm('Remove this bag from your trunk?')) act('deleteBag', { id: d.id }, 'Bag removed'); break;
    case 'delete-schlep': e.stopPropagation(); if (confirm('Delete this schlep and everything attached to it?')) { state.hot = null; act('deleteSchlep', { id: d.id }, 'Schlep deleted'); } break;
    case 'tag-model': { const t = prompt('Add a style tag for everyone who carries this model (for example: ultralight, heritage, techwear)'); if (t && t.trim()) act('tagModel', { model_id: d.id, tag: t }, 'Tag added'); break; }
    case 'zoom-in': state.flat ? mapApi.zoomBy(1) : globe.zoomBy(1.8); break;
    case 'zoom-out': state.flat ? mapApi.zoomBy(-1) : globe.zoomBy(1 / 1.8); break;
  }
});
$('#q').addEventListener('input', (e) => runSearch(e.target.value));
$('#q').addEventListener('focus', (e) => runSearch(e.target.value));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').open) { $('#q-results').hidden = true; if (state.sel || state.cityList) { state.sel = state.hot = state.cityList = null; render(); } } });

function onPick(p) {
  if (!p) return;
  if (p.kind === 'home') {
    if (p.members.length === 1) select(p.members[0]);
    else { state.sel = state.hot = null; state.cityList = p.members; render(); }
  } else if (p.schlep) select(state.sel, p.schlep);
}

function setTheme(t) {
  state.theme = t; document.documentElement.dataset.theme = t;
  try { localStorage.setItem('schlep.theme', t); } catch (e) { /* ignore */ }
  globe.setTheme(); renderTop();
  if (mapApi) { mapApi.setTheme(t, getComputedStyle(document.documentElement).getPropertyValue('--neon').trim()); const l = layers(); mapApi.setData(l.points, l.arcs); }
}

/* ---------------- boot ---------------- */
async function boot() {
  // Light ("paper") or dark ("night"): saved choice first, then the system setting.
  let saved = null; try { saved = localStorage.getItem('schlep.theme'); } catch (e) { /* ignore */ }
  state.theme = saved || (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'paper' : 'night');
  document.documentElement.dataset.theme = state.theme;
  globe = createGlobe($('#globe'), {
    onPick, autoRotate: () => !state.sel && !state.filter && !state.cityList && !$('#modal').open,
    maxZoom: () => (mapApi ? ENTER_FLAT + 0.4 : 8),
    onZoom: (z, c) => { if (mapApi && !state.flat && z >= ENTER_FLAT) enterFlat(c, z); },
  });
  index(); renderTop();
  if (!DEMO) { try { const t = sessionStorage.getItem('schlep.t'); if (t) setToken(t); } catch (e) { /* ignore */ } }
  try { await call('world'); }
  catch (e) { if (hasToken()) { setToken(null); try { sessionStorage.removeItem('schlep.t'); await call('world'); } catch (e2) { toast(e2.message); } } else toast('Could not reach the Schleping.Net backend: ' + e.message); }
  state.signedIn = !!world.signedIn;
  render();
  if (CFG.MAPS_API_KEY) {
    createMap($('#gmap'), CFG.MAPS_API_KEY, { exitZoom: EXIT_FLAT, onPick: (p) => onPick(p), onExit: (c, z) => leaveFlat(c, z) })
      .then((m) => { mapApi = m; setTheme(state.theme); })
      .catch((e) => toast(e.message + '. Staying on the globe.'));
  }
  window.__schlep = { state, world, globe, select }; // handy in the console
}
boot();
