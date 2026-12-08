// Demo-mode sample world. Every schleper here is fictional. None of this is written
// to the Google Sheet; it only appears when config.API_URL is empty.
import { catalogRows, slug } from './catalog.js';
import { cityByName } from './cities.js';
import { defaultLangFor } from './locales.js';

// handle, name, home, bio, bags [brand|model], schleps [from, to, title, start, end]
const PEOPLE = [
  ['mossy_zip', 'Inez Okafor', 'Lagos', 'One bag, three continents.', ['Osprey|Farpoint 40', 'Fjällräven|Kånken'],
    [['Lagos', 'London', 'Aunties, then Brick Lane', '2026-03-02', '2026-03-16'], ['Lagos', 'Cape Town', 'Table Mountain in the wind', '2026-06-10', '2026-06-19'], ['London', 'Reykjavík', 'Side quest north', '2026-03-09', '2026-03-12']]],
  ['strapwise', 'Kenji Arai', 'Tokyo', 'Tanker loyalist since 2009.', ['Porter-Yoshida & Co.|Tanker 2Way Briefcase', 'Porter-Yoshida & Co.|Tanker Daypack', 'Rimowa|Classic Cabin'],
    [['Tokyo', 'Taipei', 'Night markets', '2026-02-11', '2026-02-15'], ['Tokyo', 'San Francisco', 'Work, then the coast', '2026-05-03', '2026-05-12'], ['Tokyo', 'Sapporo', 'Snow and soup curry', '2026-01-20', '2026-01-24']]],
  ['duffel_dana', 'Dana Whitfield', 'Denver', 'If it does not fit in the Black Hole it stays home.', ['Patagonia|Black Hole Duffel 55L', 'Hyperlite Mountain Gear|Southwest 40'],
    [['Denver', 'Anchorage', 'Float plane week', '2026-07-04', '2026-07-13'], ['Denver', 'Cusco', 'Salkantay', '2026-04-18', '2026-04-30'], ['Denver', 'Queenstown', 'Winter in July', '2026-08-01', '2026-08-15']]],
  ['carryon_cleo', 'Cléo Marchand', 'Paris', 'Cabin size only. Always.', ['Rimowa|Essential Cabin', 'Longchamp|Le Pliage Original L'],
    [['Paris', 'Marrakesh', 'Riad hopping', '2026-04-03', '2026-04-08'], ['Paris', 'Tokyo', 'Two weeks, one roller', '2026-10-05', '2026-10-19'], ['Paris', 'Lisbon', 'Long weekend', '2026-05-21', '2026-05-24']]],
  ['ultralight_uli', 'Uli Brandt', 'Munich', 'Base weight is a lifestyle.', ['ULA Equipment|Dragonfly', 'Hyperlite Mountain Gear|Southwest 40'],
    [['Munich', 'Kathmandu', 'Annapurna circuit', '2026-10-10', '2026-11-02'], ['Munich', 'Tromsø', 'Midnight sun ridge walks', '2026-06-20', '2026-06-28']]],
  ['zip_tie_zara', 'Zara Qureshi', 'Lahore', 'Messenger bags and monsoon trains.', ['Chrome Industries|Citizen Messenger', 'Osprey|Farpoint 40'],
    [['Lahore', 'Istanbul', 'Ferries all day', '2026-03-22', '2026-03-29'], ['Lahore', 'Colombo', 'Hill country by rail', '2026-08-12', '2026-08-22']]],
  ['tumbleweed_tom', 'Tomás Rivas', 'Buenos Aires', 'Southbound whenever possible.', ['The North Face|Base Camp Duffel M', 'Cotopaxi|Allpa 35L'],
    [['Buenos Aires', 'Ushuaia', 'End of the road', '2026-01-08', '2026-01-17'], ['Buenos Aires', 'Mexico City', 'Tacos al pastor census', '2026-09-01', '2026-09-10'], ['Buenos Aires', 'Madrid', 'Family', '2026-12-01', '2026-12-20']]],
  ['harbour_hana', 'Hana Lindqvist', 'Stockholm', 'Kånken since school. No regrets.', ['Fjällräven|Kånken', 'Peak Design|Travel Backpack 45L'],
    [['Stockholm', 'Tallinn', 'Overnight ferry', '2026-02-27', '2026-03-01'], ['Stockholm', 'Singapore', 'Hawker centres', '2026-11-03', '2026-11-12']]],
  ['roll_top_rui', 'Rui Tanaka-Lima', 'São Paulo', 'Photographer. Too many lenses.', ['Peak Design|Travel Backpack 45L', 'Peak Design|Everyday Backpack 20L'],
    [['São Paulo', 'Lisbon', 'Light and tiles', '2026-05-05', '2026-05-18'], ['São Paulo', 'La Paz', 'Altitude portraits', '2026-07-22', '2026-07-30'], ['São Paulo', 'Nairobi', 'Assignment', '2026-09-14', '2026-09-27']]],
  ['gr1_gus', 'Gus Petrakis', 'Melbourne', 'Rucks before coffee.', ['GORUCK|GR1 26L', 'GORUCK|GR2 40L'],
    [['Melbourne', 'Hobart', 'Overland Track', '2026-02-02', '2026-02-10'], ['Melbourne', 'Denpasar', 'Surf and scooters', '2026-06-01', '2026-06-11'], ['Melbourne', 'Athens', 'Yiayia summer', '2026-07-15', '2026-08-05']]],
  ['canvas_cam', 'Cam Delacroix', 'Montréal', 'Waxed, patched, repaired.', ['Filson|Medium Rugged Twill Duffle', 'L.L.Bean|Boat and Tote'],
    [['Montréal', 'Reykjavík', 'Ring road', '2026-09-03', '2026-09-13'], ['Montréal', 'New Orleans', 'Jazz Fest', '2026-04-24', '2026-04-29']]],
  ['aer_amara', 'Amara Nwosu', 'Nairobi', 'Product designer. Cable pouch enthusiast.', ['Aer|Travel Pack 3', 'Bellroy|Transit Backpack 28L'],
    [['Nairobi', 'Zanzibar', 'Dhow days', '2026-03-13', '2026-03-18'], ['Nairobi', 'Dubai', 'Conference', '2026-10-20', '2026-10-24'], ['Nairobi', 'Seoul', 'Design week', '2026-11-18', '2026-11-27']]],
  ['onebag_ollie', 'Ollie Park', 'Seoul', 'Seven kilos or bust.', ['Tom Bihn|Synik 30', 'Aer|Travel Pack 3'],
    [['Seoul', 'Kyoto', 'Temples in the rain', '2026-04-06', '2026-04-11'], ['Seoul', 'Vancouver', 'Mountains and ramen', '2026-08-20', '2026-08-30']]],
  ['tote_tess', 'Tess Halloran', 'San Francisco', 'Boat and Tote, farmers market to SFO.', ['L.L.Bean|Boat and Tote', 'Away|The Carry-On', 'Topo Designs|Global Travel Bag 40L'],
    [['San Francisco', 'Oaxaca', 'Mole and mezcal', '2026-02-14', '2026-02-21'], ['San Francisco', 'Honolulu', 'Shave ice research', '2026-06-25', '2026-07-01'], ['San Francisco', 'Kyoto', 'Autumn leaves', '2026-11-10', '2026-11-20']]],
];

const MOMENTS = {
  'Annapurna circuit': [['pin', 'Thorong La', 'Crossed the pass at 5,416 m before sunrise.', '2026-10-24', 28.79, 83.94], ['note', 'Gear note', 'Dragonfly carried 6.8 kg all in. Would not change a thing.', '2026-10-30']],
  'End of the road': [['pin', 'Laguna Esmeralda', 'Mud to the knees. Worth it.', '2026-01-12', -54.72, -68.12]],
  'Two weeks, one roller': [['date', 'Wheel repair', 'Rimowa client care in Ginza swapped a wheel in twenty minutes.', '2026-10-11'], ['pin', 'Naoshima', 'Day trip with only the Pliage.', '2026-10-15', 34.46, 133.99]],
  'Float plane week': [['note', 'Weight limit', 'Pilot weighed every bag. The Black Hole made it with 200 g to spare.', '2026-07-05']],
};

// Sample outposts. Fictional names in real cities, nudged off the city centre.
const OUTPOSTS = [
  ['Ginza Case Clinic', 'repair', 'Tokyo', 0.012, 0.06, 'carryon_cleo', 'Wheel swapped while I waited.'],
  ['Kuramae Canvas Works', 'shop', 'Tokyo', 0.03, 0.1, 'strapwise', 'Small-batch totes, sewn upstairs.'],
  ['Shinjuku Bag Drop', 'storage', 'Tokyo', 0.01, 0.0, 'strapwise', 'Coin lockers fill up by 10. This place never does.'],
  ['Marais Maroquinerie', 'repair', 'Paris', 0.008, 0.01, 'carryon_cleo', 'Re-stitched a Pliage handle overnight.'],
  ['Canal Saint-Martin Outfitters', 'shop', 'Paris', 0.02, 0.015, 'carryon_cleo', 'Good rolltops, better coffee next door.'],
  ['Lapa Luggage Lockers', 'storage', 'Lisbon', -0.005, -0.01, 'carryon_cleo', 'Cheap, staffed, open late.'],
  ['Mission Mending Co.', 'repair', 'San Francisco', -0.015, 0.0, 'duffel_dana', 'Zips, straps, buckles. Fair prices.'],
  ['Hayes Valley Supply', 'shop', 'San Francisco', 0.0, -0.01, 'duffel_dana', 'Packs you can try with weight in them.'],
  ['Palermo Mochilas', 'shop', 'Buenos Aires', -0.01, -0.02, 'tumbleweed_tom', 'Leather daypacks made on site.'],
  ['Södermalm Sömnad', 'repair', 'Stockholm', -0.01, 0.01, 'harbour_hana', 'Fixed a torn duffel base in an afternoon.'],
];

export function demoWorld() {
  const { brands, models } = catalogRows();
  const t = { schlepers: [], brands, models, bags: [], schleps: [], moments: [], votes: [], follows: [], outposts: [] };
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  PEOPLE.forEach(([handle, name, home, bio, bags, schleps], i) => {
    const c = cityByName(home), sid = 's_' + handle;
    t.schlepers.push({ id: sid, handle, display_name: name, avatar_url: '', bio, home_city: c.label, home_lat: c.lat, home_lng: c.lng, home_cc: c.cc, lang: defaultLangFor(c.cc), created_at: '2026-01-0' + (1 + (i % 9)) });
    const bagIds = bags.map((bm, j) => {
      const [b, m] = bm.split('|'), id = `bag_${handle}_${j}`;
      const been = [c, ...schleps.map((x) => cityByName(x[1]))].filter((x, k, a) => x && a.indexOf(x) === k).slice(0, 4);
      t.bags.push({ id, schleper_id: sid, model_id: 'md_' + slug(b) + '_' + slug(m), nickname: '', notes: '', image_url: '', created_at: '2026-01-10',
        places: JSON.stringify(been.map((x) => ({ label: x.label, cc: x.cc, lat: x.lat, lng: x.lng }))) });
      return id;
    });
    schleps.forEach(([from, to, title, start, end], j) => {
      const a = cityByName(from), b = cityByName(to), id = `sch_${handle}_${j}`;
      t.schleps.push({ id, schleper_id: sid, title, origin_city: a.label, origin_lat: a.lat, origin_lng: a.lng, dest_city: b.label, dest_lat: b.lat, dest_lng: b.lng, start_date: start, end_date: end, bag_ids: bagIds[j % bagIds.length], notes: '', created_at: start });
      (MOMENTS[title] || []).forEach(([kind, mt, note, date, lat, lng], k) =>
        t.moments.push({ id: `mo_${handle}_${j}_${k}`, schlep_id: id, kind, title: mt, note, date, place: lat != null ? mt : '', lat: lat ?? '', lng: lng ?? '', image_url: '', created_at: date }));
    });
  });
  // Deterministic sample votes and follows between the fictional schlepers.
  const ids = t.schlepers.map((s) => s.id);
  const cast = (type, id) => ids.forEach((voter) => { const r = rand(); if (r > 0.45) t.votes.push({ id: 'v' + t.votes.length, schleper_id: voter, target_type: type, target_id: id, value: r > 0.55 ? 1 : -1, created_at: '2026-11-01' }); });
  t.bags.forEach((b) => cast('bag', b.id));
  t.schleps.forEach((s) => cast('schlep', s.id));
  OUTPOSTS.forEach(([name, kind, cityName, dLat, dLng, handle, note], i) => {
    const c = cityByName(cityName); if (!c) return;
    const owner = t.schlepers.find((x) => x.handle === handle) || t.schlepers[i % t.schlepers.length];
    t.outposts.push({ id: 'op_demo_' + i, schleper_id: owner.id, name, kind, address: '', city: c.label, cc: c.cc, lat: +(c.lat + dLat).toFixed(5), lng: +(c.lng + dLng).toFixed(5), note, created_at: '2026-11-0' + (1 + (i % 9)) });
    cast('outpost', 'op_demo_' + i);
  });
  ids.forEach((a) => ids.forEach((b) => { if (a !== b && rand() > 0.78) t.follows.push({ id: 'f' + t.follows.length, follower_id: a, followee_id: b, created_at: '2026-11-01' }); }));
  return t;
}
