// Starter catalog. Crowdsourced from here on: schlepers add brands, models and style tags.
// [brand, model, category, style tags]
export const CATALOG = [
  ['Patagonia', 'Black Hole Duffel 55L', 'duffel', 'outdoor,weatherproof'],
  ['Patagonia', 'Black Hole MLC 45L', 'travel pack', 'outdoor,one-bag'],
  ['Osprey', 'Farpoint 40', 'travel pack', 'one-bag,outdoor'],
  ['Osprey', 'Fairview 40', 'travel pack', 'one-bag,outdoor'],
  ['Osprey', 'Daylite Plus', 'daypack', 'outdoor,minimalist'],
  ['Peak Design', 'Travel Backpack 45L', 'travel pack', 'one-bag,camera,techwear'],
  ['Peak Design', 'Everyday Backpack 20L', 'daypack', 'camera,techwear'],
  ['Tom Bihn', 'Synik 30', 'backpack', 'one-bag,made-in-usa'],
  ['Tom Bihn', 'Aeronaut 45', 'duffel', 'one-bag,made-in-usa'],
  ['Aer', 'Travel Pack 3', 'travel pack', 'one-bag,techwear,urban'],
  ['GORUCK', 'GR1 26L', 'backpack', 'rugged,made-in-usa,one-bag'],
  ['GORUCK', 'GR2 40L', 'travel pack', 'rugged,made-in-usa,one-bag'],
  ['Cotopaxi', 'Allpa 35L', 'travel pack', 'one-bag,colorful,outdoor'],
  ['Evergoods', 'Civic Travel Bag 35L', 'travel pack', 'one-bag,techwear'],
  ['Rimowa', 'Classic Cabin', 'roller', 'aluminum,heritage,luxury'],
  ['Rimowa', 'Essential Cabin', 'roller', 'polycarbonate,luxury'],
  ['Away', 'The Carry-On', 'roller', 'polycarbonate,minimalist'],
  ['Away', 'The Bigger Carry-On', 'roller', 'polycarbonate,minimalist'],
  ['Briggs & Riley', 'Baseline Essential Carry-On', 'roller', 'ballistic-nylon,business'],
  ['Tumi', '19 Degree Aluminum Carry-On', 'roller', 'aluminum,luxury,business'],
  ['Filson', 'Medium Rugged Twill Duffle', 'duffel', 'heritage,canvas,rugged'],
  ['Fjällräven', 'Kånken', 'daypack', 'heritage,colorful,minimalist'],
  ['The North Face', 'Base Camp Duffel M', 'duffel', 'outdoor,weatherproof,rugged'],
  ['Bellroy', 'Transit Backpack 28L', 'travel pack', 'minimalist,urban'],
  ['Topo Designs', 'Global Travel Bag 40L', 'travel pack', 'colorful,outdoor,one-bag'],
  ['Porter-Yoshida & Co.', 'Tanker 2Way Briefcase', 'briefcase', 'heritage,nylon,business'],
  ['Porter-Yoshida & Co.', 'Tanker Daypack', 'daypack', 'heritage,nylon,urban'],
  ['L.L.Bean', 'Boat and Tote', 'tote', 'heritage,canvas'],
  ['Eagle Creek', 'Cargo Hauler Duffel 60L', 'duffel', 'outdoor,packable'],
  ['Timbuk2', 'Classic Messenger', 'messenger', 'urban,cycling'],
  ['Chrome Industries', 'Citizen Messenger', 'messenger', 'urban,cycling,weatherproof'],
  ['Mission Workshop', 'The Rhake', 'backpack', 'techwear,urban,weatherproof'],
  ['Samsonite', 'Freeform Carry-On Spinner', 'roller', 'polycarbonate'],
  ['Monos', 'Carry-On', 'roller', 'polycarbonate,minimalist'],
  ['Eastpak', 'Tranverz S', 'roller', 'soft-shell,urban'],
  ['Eastpak', "Padded Pak'r", 'daypack', 'heritage,urban'],
  ['Herschel', 'Novel Duffle', 'duffel', 'urban,heritage'],
  ['Able Carry', 'Max Backpack', 'backpack', 'techwear,one-bag'],
  ['Minaal', 'Carry-On 3.0', 'travel pack', 'one-bag,minimalist'],
  ['ULA Equipment', 'Dragonfly', 'backpack', 'ultralight,one-bag'],
  ['Hyperlite Mountain Gear', 'Southwest 40', 'backpack', 'ultralight,dyneema,outdoor'],
  ['Gregory', 'Baltoro 65', 'backpack', 'outdoor,trekking'],
  ['Longchamp', 'Le Pliage Original L', 'tote', 'packable,heritage'],
];

export const CATEGORIES = ['backpack', 'travel pack', 'daypack', 'duffel', 'roller', 'tote', 'messenger', 'briefcase', 'sling', 'other'];

export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Build brand + model rows with stable ids (same ids are seeded into the Google Sheet).
export function catalogRows() {
  const brands = [], models = [], seen = new Map();
  for (const [b, m, category, style_tags] of CATALOG) {
    if (!seen.has(b)) { seen.set(b, 'br_' + slug(b)); brands.push({ id: seen.get(b), name: b, created_by: 'seed', created_at: '2026-12-08' }); }
    models.push({ id: 'md_' + slug(b) + '_' + slug(m), brand_id: seen.get(b), name: m, category, style_tags, created_by: 'seed', created_at: '2026-12-08' });
  }
  return { brands, models };
}
