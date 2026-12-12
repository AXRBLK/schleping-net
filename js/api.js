// Data layer. One interface, two backends:
//   remote: Google Apps Script web app in front of the "Schleping.Net Database" sheet
//   local:  in-browser sample world, used only when there's no backend URL or it can't be reached
// Two modes on top of the remote backend, flipped with the Live/Demo switch:
//   Live: real schlepers only.   Demo (default): real schlepers plus the sample world.
// Both answer call(action, payload) with a full "world" snapshot, which keeps the
// client simple at MVP scale. Mirror any rule change here in backend/Code.gs.
import { demoWorld } from './data/seed.js';
import { slug } from './data/catalog.js';

const CFG = window.SCHLEP_CONFIG || {};
// Demo mode: no backend configured, or switched on with ?demo=1 / the Live-Demo switch.
export const DEMO_SWITCH_KEY = 'schleping.demo.on';
const DEMO_KEY = DEMO_SWITCH_KEY;
function demoWanted() {
  const q = new URLSearchParams(location.search).get('demo');
  if (q === '1' || q === '0') { try { localStorage.setItem(DEMO_KEY, q); } catch (e) { /* ignore */ } return q === '1'; }
  try { return localStorage.getItem(DEMO_KEY) !== '0'; } catch (e) { return true; } // Demo unless switched to Live
}
export const CAN_GO_LIVE = !!CFG.API_URL;
export let DEMO = !CAN_GO_LIVE || demoWanted();
// LOCAL: running on the in-browser sample world (no backend URL, or it couldn't be reached this visit).
export let LOCAL = !CAN_GO_LIVE;
export let DEMO_FALLBACK = false;
export function fallbackToDemo() { DEMO = true; LOCAL = true; DEMO_FALLBACK = true; }
export function setDemoMode(on) {
  try { localStorage.setItem(DEMO_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
  const u = new URL(location.href); u.searchParams.delete('demo');
  location.replace(u.toString());
}

// Mirrors the Settings and Levels tabs of the config sheet; the live backend sends the real values.
export const DEFAULT_POINTS = { pin_verified: 100, pin_unverified: 10, new_country: 250, repair_with_photo: 150, repair_no_photo: 0,
  schlep_logged: 25, bag_added: 15, upvote_received: 5, per_100_km: 1, outpost_added: 20, outpost_note: 5 };
export const DEFAULT_CONFIG = { demo_mode: true, show_demo_switch: true, translation: true, place_search: true, leaderboard: true, repairs: true, product_photos: true,
  cutout_model: 'isnet', cutout_bg_match: 22, cutout_edge: 40, scheme: 'tron', tagline: 'The whole world of schlepping', announcement: '', points: DEFAULT_POINTS,
  levels: [{ name: 'Day Tripper', min: 0 }, { name: 'Weekender', min: 250 }, { name: 'Wanderer', min: 750 }, { name: 'Voyager', min: 2000 }, { name: 'Nomad', min: 5000 }, { name: 'Globetrotter', min: 12000 }, { name: 'Legend of the Trunk', min: 30000 }] };
export const world = { schlepers: [], brands: [], models: [], bags: [], schleps: [], moments: [], follows: [], repairs: [], outposts: [], outpostnotes: [], scores: {}, myVotes: {}, me: null, config: DEFAULT_CONFIG };
let idToken = null;
export const setToken = (t) => { idToken = t; };
export const hasToken = () => !!idToken;

function adopt(w) {
  const num = (v) => (v === '' || v == null ? null : Number(v));
  w.schlepers.forEach((s) => { s.home_lat = num(s.home_lat); s.home_lng = num(s.home_lng); });
  w.schleps.forEach((s) => { ['origin_lat', 'origin_lng', 'dest_lat', 'dest_lng'].forEach((k) => (s[k] = num(s[k]))); });
  w.moments.forEach((m) => { m.lat = num(m.lat); m.lng = num(m.lng); });
  w.repairs = w.repairs || [];
  w.config = { ...DEFAULT_CONFIG, ...(w.config || {}) };
  w.config.points = { ...DEFAULT_POINTS, ...((w.config && w.config.points) || {}) };
  Object.assign(world, w);
  return world;
}

export async function call(action, payload = {}) {
  const res = LOCAL ? demoCall(action, payload) : await remoteCall(action, payload);
  if (!res.ok) throw new Error(res.error || 'Something went wrong');
  return adopt(res.world);
}

// Translation calls answer with their own payload, not a world snapshot.
// Both return null in demo mode, which has no Google backend to translate with.
// UI text goes to Google Translate even in demo mode: it's stateless and touches no data.
export async function translateUi(lang, strings) {
  if (!CAN_GO_LIVE) return null;
  const r = await remoteCall('translateUi', { lang, strings });
  if (!r.ok) throw new Error(r.error);
  return r.translations || {};
}
export async function translateContent(lang, items) {
  if (LOCAL) return null;
  const r = await remoteCall('translateContent', { lang, items });
  if (!r.ok) throw new Error(r.error);
  return r.results || [];
}

// Product photo options for a brand + model (live backend only; null in demo mode).
export async function findBagPhotos(brand, model) {
  if (LOCAL) return null;
  const r = await remoteCall('findBagPhotos', { brand, model });
  if (!r.ok) throw new Error(r.error);
  return r.photos || [];
}

async function remoteCall(action, payload) {
  // text/plain keeps this a "simple" CORS request, which Apps Script web apps require.
  const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, payload, idToken, samples: DEMO }), redirect: 'follow' });
  if (!r.ok) throw new Error('Backend returned HTTP ' + r.status);
  return r.json();
}

/* ---------------- demo backend ---------------- */
const LS = 'schleping.demo.v3'; // bump when the sample world changes
let db = null, demoMe = null;
function loadDemo() {
  db = demoWorld();
  try {
    const saved = JSON.parse(localStorage.getItem(LS) || 'null');
    if (saved && saved.db) { db = saved.db; demoMe = saved.me; }
  } catch (e) { /* storage unavailable: stay in memory */ }
}
function saveDemo() { try { localStorage.setItem(LS, JSON.stringify({ db, me: demoMe })); } catch (e) { /* ignore */ } }
export function resetDemo() { try { localStorage.removeItem(LS); } catch (e) { /* ignore */ } db = null; demoMe = null; }
export function demoSignIn() { if (!db) loadDemo(); demoMe = demoMe || 's_you'; saveDemo(); }
export function demoSignOut() { demoMe = null; saveDemo(); }

const LANG_RE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 10);
const today = () => new Date().toISOString().slice(0, 10);
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
// Mirrors stops_() in backend/Code.gs: arrival dates in order; optional return leg.
export function routeStops(p) {
  const d = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
  const okPt = (x) => x && x.lat !== '' && x.lat != null && isFinite(x.lat) && isFinite(x.lng);
  const list = Array.isArray(p.stops) && p.stops.length ? p.stops : [{ label: p.dest_city, lat: p.dest_lat, lng: p.dest_lng }];
  if (list.length > 12) return { error: 'A schlep can have up to 12 stops' };
  const start = d(p.start_date), end = d(p.end_date), out = [];
  for (let i = 0; i < list.length; i++) {
    const x = list[i] || {};
    if (!str(x.label, 80) || !okPt(x)) return { error: i ? 'Pick a city for every stop, or remove the empty one' : 'Pick a destination' };
    out.push({ label: str(x.label, 80), lat: Math.round(x.lat * 1e4) / 1e4, lng: Math.round(x.lng * 1e4) / 1e4, start: d(x.start) || (i ? '' : start), end: '' });
  }
  out.forEach((x, i) => { x.end = i < out.length - 1 ? out[i + 1].start : end; });
  const dates = [start, ...out.map((x) => x.start), end].filter(Boolean);
  for (let i = 1; i < dates.length; i++) if (dates[i] < dates[i - 1]) return { error: 'Dates need to run in order' };
  const r = p.return;
  if (r && (r.label || r.lat !== undefined)) {
    if (!str(r.label, 80) || !okPt(r)) return { error: 'Pick where the trip ends, or clear it for a one-way trip' };
    out.push({ label: str(r.label, 80), lat: Math.round(r.lat * 1e4) / 1e4, lng: Math.round(r.lng * 1e4) / 1e4, start: end, end, return: true });
  }
  return { stops: out };
}

// Mirrors places_() in backend/Code.gs.
export function cleanPlaces(v) {
  let list = [];
  try { list = typeof v === 'string' ? JSON.parse(v || '[]') : v || []; } catch (e) { list = []; }
  if (!Array.isArray(list)) return '[]';
  const seen = new Set(), out = [];
  for (const x of list) {
    const label = str(x && x.label, 60);
    if (!label || seen.has(label.toLowerCase()) || out.length >= 40) continue;
    seen.add(label.toLowerCase());
    const o = { label, cc: /^[A-Z]{2}$/.test((x && x.cc) || '') ? x.cc : '' };
    if (x.lat !== '' && x.lat != null && isFinite(x.lat) && isFinite(x.lng)) { o.lat = Math.round(x.lat * 1e4) / 1e4; o.lng = Math.round(x.lng * 1e4) / 1e4; }
    out.push(o);
  }
  return JSON.stringify(out);
}
export const cleanTags = (v) => [...new Set(String(v || '').split(/[,;]/).map((t) => slug(t)).filter(Boolean))].slice(0, 8).join(',');

export const isPrivate = (x) => !!x && (x.private === true || /^(true|1|yes)$/i.test(String(x.private || '')));
function snapshot() {
  const scores = {}, myVotes = {};
  for (const v of db.votes) {
    const k = v.target_type + ':' + v.target_id;
    scores[k] = (scores[k] || 0) + Number(v.value);
    if (demoMe && v.schleper_id === demoMe) myVotes[k] = Number(v.value);
  }
  db.repairs = db.repairs || [];
  if (!db.outposts) { const fresh = demoWorld(); db.outposts = fresh.outposts; db.votes.push(...fresh.votes.filter((v) => v.target_type === 'outpost')); }
  if (!db.outpostnotes) { const fresh = demoWorld(); db.outpostnotes = fresh.outpostnotes; db.votes.push(...fresh.votes.filter((v) => v.target_type === 'note')); db.outposts.forEach((o) => { const f = fresh.outposts.find((x) => x.id === o.id); if (f && !o.phone) { o.phone = f.phone; o.website = f.website; } }); }
  const { votes, ...pub } = db;
  const me = demoMe && db.schlepers.some((s) => s.id === demoMe) ? demoMe : null;
  const out = JSON.parse(JSON.stringify({ ...pub, scores, myVotes, me, signedIn: !!demoMe }));
  // Same rule as the backend: private schleps and bags are seen only by their owner.
  const hid = new Set();
  out.bags = out.bags.filter((b) => { const h = isPrivate(b) && b.schleper_id !== me; if (h) hid.add('bag:' + b.id); return !h; });
  out.schleps = out.schleps.filter((x) => { const h = isPrivate(x) && x.schleper_id !== me; if (h) hid.add('schlep:' + x.id); return !h; });
  out.moments = out.moments.filter((m) => !hid.has('schlep:' + m.schlep_id));
  out.repairs = out.repairs.filter((r) => !hid.has('bag:' + r.bag_id));
  for (const k of hid) { delete out.scores[k]; delete out.myVotes[k]; }
  return out;
}

export const OUTPOST_KINDS = ['shop', 'repair', 'storage'];
export const BAG_COLORS = ['black', 'grey', 'white', 'navy', 'blue', 'green', 'olive', 'tan', 'brown', 'red', 'orange', 'yellow', 'pink', 'purple', 'multi'];
export const MATERIALS = ['nylon', 'ballistic nylon', 'cordura', 'x-pac', 'dyneema', 'polyester', 'canvas', 'waxed canvas', 'leather', 'polycarbonate', 'aluminum', 'other'];
function bagDetails(p) {
  const cap = Math.round(Number(p.capacity_l));
  return { color: BAG_COLORS.includes(p.color) ? p.color : '', material: MATERIALS.includes(p.material) ? p.material : '', capacity_l: cap >= 1 && cap <= 200 ? cap : '' };
}
export const PIN_CATEGORIES = ['restaurant', 'cafe', 'fun', 'store'];
const cleanPhone = (v) => { v = str(v, 40); return /^[+0-9 ().-]{5,40}$/.test(v) ? v : ''; };
const cleanSite = (v) => { v = str(v, 200); return /^https?:\/\/[^\s<>"]+$/i.test(v) ? v : ''; };
// Same rule as the backend: notes may not carry links.
export const LINKISH = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|app|dev|me|ly|gg|xyz|info|biz|shop|store|link|site)\b)/i;
function demoOutpost(p) {
  const name = str(p.name, 80);
  if (!name) return { error: 'Give the outpost a name' };
  if (!OUTPOST_KINDS.includes(p.kind)) return { error: 'Pick what kind of outpost it is' };
  if (p.lat === '' || p.lat == null || !isFinite(p.lat) || !isFinite(p.lng)) return { error: 'Find the outpost on the map first' };
  const lat = Math.round(p.lat * 1e5) / 1e5, lng = Math.round(p.lng * 1e5) / 1e5;
  if (db.outposts.some((o) => o.name.toLowerCase() === name.toLowerCase() && Math.abs(o.lat - lat) < 0.0015 && Math.abs(o.lng - lng) < 0.0015)) return { error: 'That outpost is already saved. Upvote it instead.' };
  db.outposts.push({ id: uid('op'), schleper_id: demoMe, name, kind: p.kind, address: str(p.address, 160), city: str(p.city, 80), cc: /^[A-Z]{2}$/.test(p.cc || '') ? p.cc : '', lat, lng, note: str(p.note, 300), created_at: today(), phone: cleanPhone(p.phone), website: cleanSite(p.website) });
  return {};
}
function demoCall(action, p) {
  if (!db) loadDemo();
  const fail = (error) => ({ ok: false, error });
  if (action !== 'world') {
    if (!demoMe) return fail('Sign in first');
    const meRow = db.schlepers.find((s) => s.id === demoMe);
    if (!meRow && action !== 'saveProfile') return fail('Set your home base first');
  }
  switch (action) {
    case 'world': break;
    case 'saveProfile': {
      const handle = str(p.handle, 20).toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(handle)) return fail('Handle must be 3 to 20 letters, numbers or underscores');
      if (db.schlepers.some((s) => s.handle === handle && s.id !== demoMe)) return fail('That handle is taken');
      if (!str(p.home_city, 80) || !isFinite(p.home_lat) || !isFinite(p.home_lng) || p.home_lat === '' || p.home_lat == null) return fail('Pick a home base');
      let row = db.schlepers.find((s) => s.id === demoMe);
      if (!row) { row = { id: demoMe, avatar_url: '', created_at: today() }; db.schlepers.push(row); }
      Object.assign(row, { handle, display_name: str(p.display_name, 40) || handle, bio: str(p.bio, 200), home_city: str(p.home_city, 80), home_lat: Number(p.home_lat), home_lng: Number(p.home_lng),
        lang: LANG_RE.test(p.lang || '') ? p.lang : (row.lang || 'en'), home_cc: /^[A-Z]{2}$/.test(p.home_cc || '') ? p.home_cc : '', scheme: ['tron', 'flight', 'canopy'].includes(p.scheme) ? p.scheme : (row.scheme || '') });
      break;
    }
    case 'setLang': {
      if (!LANG_RE.test(p.lang || '')) return fail('Unknown language');
      db.schlepers.find((s) => s.id === demoMe).lang = p.lang;
      break;
    }
    case 'addBag': {
      const bn = str(p.brand_name, 60), mn = str(p.model_name, 80);
      if (!bn || !mn) return fail('Brand and model are required');
      let brand = db.brands.find((b) => b.name.toLowerCase() === bn.toLowerCase());
      if (!brand) { brand = { id: uid('br'), name: bn, created_by: demoMe, created_at: today() }; db.brands.push(brand); }
      let model = db.models.find((m) => m.brand_id === brand.id && m.name.toLowerCase() === mn.toLowerCase());
      const dm = bagDetails(p);
      if (!model) { model = { id: uid('md'), brand_id: brand.id, name: mn, category: str(p.category, 30) || 'other', style_tags: cleanTags(p.style_tags), created_by: demoMe, created_at: today(), material: dm.material, capacity_l: dm.capacity_l }; db.models.push(model); }
      else {
        if (cleanTags(p.style_tags)) model.style_tags = cleanTags([model.style_tags, p.style_tags].join(','));
        if (!model.material && dm.material) model.material = dm.material;
        if (!model.capacity_l && dm.capacity_l) model.capacity_l = dm.capacity_l;
      }
      db.bags.push({ id: uid('bag'), schleper_id: demoMe, model_id: model.id, nickname: str(p.nickname, 40), notes: str(p.notes, 300), image_url: p.image_data || '', created_at: today(), places: cleanPlaces(p.places), private: p.private ? 'TRUE' : '', ...dm });
      break;
    }
    case 'updateBag': {
      const bag = db.bags.find((b) => b.id === p.id && b.schleper_id === demoMe);
      if (!bag) return fail('You can only edit bags in your own trunk');
      bag.nickname = str(p.nickname, 40); bag.places = cleanPlaces(p.places);
      if ('private' in p) bag.private = p.private ? 'TRUE' : '';
      if ('color' in p || 'material' in p || 'capacity_l' in p) Object.assign(bag, bagDetails(p));
      break;
    }
    case 'deleteBag': db.bags = db.bags.filter((b) => !(b.id === p.id && b.schleper_id === demoMe)); db.repairs = (db.repairs || []).filter((r) => r.bag_id !== p.id); break;
    case 'tagModel': {
      const m = db.models.find((x) => x.id === p.model_id);
      if (!m) return fail('Unknown model');
      m.style_tags = cleanTags([m.style_tags, p.tag].join(','));
      break;
    }
    case 'addSchlep': case 'updateSchlep': {
      const num = (v) => v !== '' && v != null && isFinite(v);
      const old = action === 'updateSchlep' ? db.schleps.find((x) => x.id === p.id && x.schleper_id === demoMe) : null;
      if (action === 'updateSchlep' && !old) return fail('You can only edit your own schleps');
      if (!num(p.origin_lat) || !num(p.origin_lng) || !str(p.origin_city, 80)) return fail('Pick where the schlep starts');
      const route = routeStops(p);
      if (route.error) return fail(route.error);
      const dests = route.stops.filter((x) => !x.return), last = dests[dests.length - 1];
      const mine = new Set(db.bags.filter((b) => b.schleper_id === demoMe).map((b) => b.id));
      const schId = old ? old.id : uid('sch');
      const at = old ? db.schleps.indexOf(old) : -1;
      db.schleps.push({ id: schId, schleper_id: demoMe, title: str(p.title, 80) || `${p.origin_city} to ${last.label}`, origin_city: str(p.origin_city, 80), origin_lat: Number(p.origin_lat), origin_lng: Number(p.origin_lng),
        dest_city: last.label, dest_lat: last.lat, dest_lng: last.lng, start_date: str(p.start_date, 10), end_date: str(p.end_date, 10), bag_ids: String(p.bag_ids || '').split(',').filter((id) => mine.has(id)).join(','), notes: str(p.notes, 500), created_at: old ? old.created_at : today(),
        stops: route.stops.length > 1 ? JSON.stringify(route.stops) : '', private: p.private ? 'TRUE' : '' });
      if (old) db.schleps.splice(at, 1, db.schleps.pop()); // an edit keeps its place
      if (old) {
        const keep = new Map((Array.isArray(p.pins) ? p.pins : []).filter((x) => x && x.id).map((x) => [x.id, x]));
        db.moments = db.moments.filter((m) => !(m.schlep_id === schId && m.kind === 'pin' && !keep.has(m.id)));
        db.moments.forEach((m) => { const x = keep.get(m.id); if (!x || m.schlep_id !== schId || !isFinite(x.lat) || x.lat === '') return;
          if (PIN_CATEGORIES.includes(x.category)) m.category = x.category;
          m.title = str(x.name || x.place, 80); m.place = str(x.place, 80); m.note = str(x.note, 500); m.lat = Number(x.lat); m.lng = Number(x.lng); });
      }
      (Array.isArray(p.pins) ? p.pins : []).filter((x) => x && !x.id).slice(0, 12).forEach((x) => {
        if (!x || !isFinite(x.lat) || !isFinite(x.lng) || x.lat === '' || !PIN_CATEGORIES.includes(x.category)) return;
        db.moments.push({ id: uid('mo'), schlep_id: schId, kind: 'pin', category: x.category, title: str(x.name || x.place, 80), note: str(x.note, 500), date: str(x.date, 10), place: str(x.place, 80), lat: Number(x.lat), lng: Number(x.lng), image_url: '', created_at: today(), proof: '', proof_cc: '', pin_cc: /^[A-Z]{2}$/.test(x.cc || '') ? x.cc : '' });
        if (x.category === 'store') demoOutpost({ name: x.name || x.place, kind: 'shop', city: x.city, cc: x.cc, lat: x.lat, lng: x.lng, note: x.note });
      });
      break;
    }
    case 'addOutpost': { const r = demoOutpost(p); if (r.error) return fail(r.error); break; }
    case 'deleteOutpost': db.outposts = db.outposts.filter((o) => !(o.id === p.id && o.schleper_id === demoMe)); db.votes = db.votes.filter((v) => !(v.target_type === 'outpost' && v.target_id === p.id)); db.outpostnotes = (db.outpostnotes || []).filter((n) => n.outpost_id !== p.id); break;
    case 'setPrivate': {
      const list = p.kind === 'bag' ? db.bags : p.kind === 'schlep' ? db.schleps : null;
      if (!list) return fail('Unknown item');
      const row = list.find((x) => x.id === p.id && x.schleper_id === demoMe);
      if (!row) return fail(`You can only change your own ${p.kind}s`);
      row.private = p.private ? 'TRUE' : '';
      break;
    }
    case 'deleteSchlep': {
      const s = db.schleps.find((x) => x.id === p.id && x.schleper_id === demoMe);
      if (s) { db.schleps = db.schleps.filter((x) => x !== s); db.moments = db.moments.filter((m) => m.schlep_id !== s.id); }
      break;
    }
    case 'addMoment': {
      const s = db.schleps.find((x) => x.id === p.schlep_id && x.schleper_id === demoMe);
      if (!s) return fail('You can only add to your own schleps');
      if (!['note', 'pic', 'pin', 'date'].includes(p.kind)) return fail('Unknown moment type');
      const hasPt = p.lat !== '' && p.lat != null && isFinite(p.lat) && isFinite(p.lng);
      if (p.kind === 'pin' && !hasPt) return fail('A pin needs a place');
      // Demo mode has no Google backend, so the browser supplies both country codes.
      let proof = '', proof_cc = '', pin_cc = '';
      if (p.kind === 'pin') {
        const pr = p.proof || {};
        pin_cc = /^[A-Z]{2}$/.test(p.pin_cc || '') ? p.pin_cc : '';
        if ((pr.source === 'gps' || pr.source === 'photo') && /^[A-Z]{2}$/.test(pr.cc || '')) { proof = pr.source; proof_cc = pr.cc; }
      }
      db.moments.push({ id: uid('mo'), schlep_id: s.id, kind: p.kind, title: str(p.title, 80), note: str(p.note, 500), date: str(p.date, 10), place: str(p.place, 80), lat: hasPt ? Number(p.lat) : '', lng: hasPt ? Number(p.lng) : '', image_url: p.image_data || '', created_at: today(), proof, proof_cc, pin_cc, category: p.kind === 'pin' && PIN_CATEGORIES.includes(p.category) ? p.category : '' });
      if (p.kind === 'pin' && p.category === 'store') demoOutpost({ name: p.title || p.place, kind: 'shop', city: p.place, cc: pin_cc, lat: p.lat, lng: p.lng, note: p.note });
      break;
    }
    case 'addRepair': {
      const bag = db.bags.find((b) => b.id === p.bag_id && b.schleper_id === demoMe);
      if (!bag) return fail('You can only log repairs on bags in your own trunk');
      if (!str(p.title, 80) && !str(p.story, 1000)) return fail('Add a title or tell the story');
      const parts = (Array.isArray(p.parts) ? p.parts : String(p.parts || '').split(/[,;]/)).map((x) => str(x, 40)).filter(Boolean).slice(0, 10).join(', ');
      db.repairs = db.repairs || [];
      db.repairs.push({ id: uid('rp'), bag_id: bag.id, schleper_id: demoMe, date: str(p.date, 10), title: str(p.title, 80), story: str(p.story, 1000), method: str(p.method, 40), parts,
        image_url: p.image_data || '', created_at: today() });
      break;
    }
    case 'deleteRepair': db.repairs = (db.repairs || []).filter((r) => !(r.id === p.id && r.schleper_id === demoMe)); break;
    case 'addOutpostNote': {
      const body = str(p.body, 600);
      if (!body) return fail('Write something first');
      if (LINKISH.test(body)) return fail('Links aren’t allowed in notes');
      if (!db.outposts.some((o) => o.id === p.outpost_id)) return fail('That outpost no longer exists');
      db.outpostnotes = db.outpostnotes || [];
      if (db.outpostnotes.filter((n) => n.outpost_id === p.outpost_id && n.schleper_id === demoMe).length >= 3) return fail('Up to 3 notes per outpost');
      db.outpostnotes.push({ id: uid('on'), outpost_id: p.outpost_id, schleper_id: demoMe, body, created_at: new Date().toISOString() });
      break;
    }
    case 'deleteOutpostNote': {
      db.outpostnotes = (db.outpostnotes || []).filter((n) => !(n.id === p.id && n.schleper_id === demoMe));
      db.votes = db.votes.filter((v) => !(v.target_type === 'note' && v.target_id === p.id));
      break;
    }
    case 'vote': {
      if (!['bag', 'schlep', 'outpost', 'note'].includes(p.target_type) || ![1, -1].includes(p.value) || (p.target_type === 'note' && p.value !== 1)) return fail('Bad vote');
      if (p.target_type === 'note' && (db.outpostnotes || []).some((n) => n.id === p.target_id && n.schleper_id === demoMe)) return fail('You can’t heart your own note');
      const i = db.votes.findIndex((v) => v.schleper_id === demoMe && v.target_type === p.target_type && v.target_id === p.target_id);
      const prev = i >= 0 ? Number(db.votes[i].value) : 0;
      if (i >= 0) db.votes.splice(i, 1);
      if (prev !== p.value) db.votes.push({ id: uid('v'), schleper_id: demoMe, target_type: p.target_type, target_id: p.target_id, value: p.value, created_at: today() });
      break;
    }
    case 'follow': {
      if (p.followee_id === demoMe) return fail('You cannot follow yourself');
      const i = db.follows.findIndex((f) => f.follower_id === demoMe && f.followee_id === p.followee_id);
      if (i >= 0) db.follows.splice(i, 1); else db.follows.push({ id: uid('f'), follower_id: demoMe, followee_id: p.followee_id, created_at: today() });
      break;
    }
    default: return fail('Unknown action');
  }
  if (action !== 'world') saveDemo();
  return { ok: true, world: snapshot() };
}
