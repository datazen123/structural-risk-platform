// Skins: everything the player sees and reads, nothing the game computes.
//
// A skin is a plain object. The sim, scoring, telemetry and replay never read
// it; swapping skins mid-game changes no number. Rubble Run could adopt the
// same interface: palette (ui + world), shape hints (roof), and a word
// dictionary. See apps/brace/README.md "Skin interface".
//
// Contract:
//   id, name                    stable id (stored), display name
//   font                        CSS font-family stack (system fonts only: no fetch)
//   ui     {--css-var: colour}  applied to :root
//   world  {...}                canvas colours (see keys below); glow: bool
//   roof(b) -> null | {color}   optional pitched/cap roof per building
//   wall(b) -> colour           facade colour per building
//   words  {...}                every noun the player reads

const pick = (arr, i) => arr[i % arr.length];

export const CITY = {
  id: 'city', name: 'City',
  font: 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif',
  ui: { '--bg': '#e9e6df', '--panel': '#fbfaf7', '--panel2': '#f1eee8', '--ink': '#1d232b', '--ink2': '#4b5563',
    '--ink3': '#7b8491', '--line': '#d8d3ca', '--accent': '#c2410c', '--accent-ink': '#ffffff',
    '--good': '#2f7d5b', '--bad': '#b42318', '--warn': '#b7791f', '--chip': '#ffffff', '--radius': '10px' },
  world: { sky: '#e9e6df', ground: '#cfcac0', street: '#b9b4aa', streetWide: '#aea99f', kerb: '#e4e0d8',
    block: '#dedad2', park: '#a9c79a', school: '#c9c3a4', tree: '#7fa874', water: '#5b9bd5',
    blocked: '#b42318', void: '#3a3f47', col: '#8b8f96', added: '#e7c9a3', tank: '#6f8fae', sign: '#c9a227',
    hospital: '#f4f1ec', cross: '#c62828', rubble: '#8d8579', braced: '#2f7d5b', edge: 'rgba(30,35,43,.22)',
    heat: ['#a7cfb0', '#f2cf7a', '#e8794f'], glow: false, node: '#1d232b', label: '#1d232b' },
  wall: (b) => b.use === 'hospital' ? '#f4f1ec' : pick(['#e6e1d8', '#d9d2c5', '#cfc8bd', '#e2d6c6', '#c8ccd0', '#d6c2ae'], b.id * 7 + b.blk),
  roof: () => null,
  words: {
    tagline: 'Spot the risks. Score the block. Plan the escape.',
    feature: ['Roof mass', 'Added storey', 'Soft storey', 'Parapet / sign', 'Pounding'],
    featureHint: ['Tanks or AC plant on the roof', 'A lighter, newer floor on top', 'Open ground floor on thin columns',
      'Heavy parapet or big sign at the top', 'Attached to a much taller or shorter neighbour'],
    coach: ['Find tanks and machinery sitting on roofs', 'Find a lighter, newer floor built on top', 'Find open ground floors on thin columns',
      'Find heavy parapets and big signs along the roof edge', 'Find a short building jammed against a much taller one'],
    building: 'building', residents: 'residents', hazard: { quake: 'earthquake', flood: 'flood' },
    hoods: ['West', 'Central', 'East'], space: { park: 'Park', school: 'School field' },
    patient: { icu: 'ICU', surgery: 'Surgery', dialysis: 'Dialysis', general: 'General ward' },
    truck: { water: 'Water truck', food: 'Food truck', power: 'Generator' },
    dest: ['Harbour Hospital', 'Hill Medical Centre', 'Park shelter'], origin: 'District Hospital',
    brace: 'Brace', braced: 'Braced', stage: ['Spot', 'Score', 'Route', 'Triage']
  }
};

export const GROVE = {
  id: 'grove', name: 'Grove',
  font: 'ui-rounded,"SF Pro Rounded","Nunito","Varela Round","Trebuchet MS",system-ui,sans-serif',
  ui: { '--bg': '#dfeccc', '--panel': '#fffaf0', '--panel2': '#f6eedb', '--ink': '#3a2a1c', '--ink2': '#6b5440',
    '--ink3': '#957c63', '--line': '#e5d6b8', '--accent': '#6a3fb5', '--accent-ink': '#ffffff',
    '--good': '#2e8b57', '--bad': '#c2412d', '--warn': '#b7791f', '--chip': '#ffffff', '--radius': '16px' },
  world: { sky: '#dfeccc', ground: '#c6dea6', street: '#e6d3a3', streetWide: '#ead9ac', kerb: '#b7d391',
    block: '#b4d38f', park: '#93c47d', school: '#a8cf8a', tree: '#4f9a5a', water: '#5fb3e6',
    blocked: '#c2412d', void: '#5a3b26', col: '#7a4f31', added: '#f3d9a6', tank: '#e0a526', sign: '#b0306a',
    hospital: '#fff3df', cross: '#c2412d', rubble: '#9a7b5f', braced: '#2e8b57', edge: 'rgba(58,42,28,.25)',
    heat: ['#bfe3a1', '#ffd166', '#ff7b6b'], glow: true, node: '#3a2a1c', label: '#3a2a1c' },
  wall: (b) => b.use === 'hospital' ? '#fff3df' : pick(['#b98556', '#a8744a', '#c79a6b', '#9b6a43', '#d1b48c'], b.id * 5 + b.blk),
  // tree-houses get leafy caps, every third hut is a mushroom
  roof: (b) => ({ color: b.use === 'hospital' ? '#f2a7a0' : (b.id % 3 === 0 ? '#d9483b' : pick(['#5aa05f', '#6fb26a', '#4c8f57'], b.id)),
    dots: b.use !== 'hospital' && b.id % 3 === 0 }),
  words: {
    tagline: 'Find the wobbly bits. Brace the village. Herd everyone to safety.',
    feature: ['Honey pot', 'Wobbly loft', 'Stilt floor', 'Heavy banner', 'Bumping huts'],
    featureHint: ['A heavy pot perched on the roof', 'A lighter loft stacked on top', 'Open floor on thin stilts',
      'A heavy banner at the top edge', 'A hut squeezed against a much taller one'],
    coach: ['Find heavy honey pots perched on roofs', 'Find a light loft stacked on top', 'Find huts standing on thin stilts',
      'Find heavy banners along the top edge', 'Find a small hut squeezed against a tall one'],
    building: 'hut', residents: 'villagers', hazard: { quake: 'Great Rumble', flood: 'Great Flood' },
    hoods: ['Fernside', 'Mossmiddle', 'Sunreach'], space: { park: 'Meadow', school: 'Green' },
    patient: { icu: 'Fragile lambs', surgery: 'Hurt rams', dialysis: 'Thirsty ewes', general: 'Woolly flock' },
    truck: { water: 'Water cart', food: 'Hay cart', power: 'Lantern cart' },
    dest: ['Harbour Healers', 'Hilltop Healers', 'Meadow fold'], origin: 'Village Healers',
    brace: 'Brace', braced: 'Braced', stage: ['Spot', 'Score', 'Route', 'Herd']
  }
};

export const SKINS = [CITY, GROVE];
export const skinById = (id) => SKINS.find((s) => s.id === id) || CITY;

/** Feature class colours, shared by both skins so a label means one colour. */
export const CLS_COLOR = ['#2b6cb0', '#7c4dcc', '#d9480f', '#b7791f', '#c2185b'];

/** 24px line icons per feature class (stroke = currentColor). */
export const CLS_ICON = [
  '<rect x="3.5" y="13" width="17" height="8"/><rect x="12.5" y="5.5" width="6" height="7.5" rx="1.5"/><path d="M5.5 13v-2.5h4V13"/>',
  '<rect x="3.5" y="11" width="17" height="10"/><rect x="6.5" y="4" width="10" height="7" stroke-dasharray="2.2 1.6"/>',
  '<rect x="3.5" y="3.5" width="17" height="9"/><path d="M5 12.5V21M12 12.5V21M19 12.5V21"/>',
  '<rect x="4.5" y="10" width="15" height="11"/><rect x="3" y="4" width="18" height="6" rx="1"/>',
  '<rect x="2.5" y="4" width="8" height="17"/><rect x="10.5" y="13" width="10" height="8"/><path d="M13 7.5h6M17 5.5l2 2-2 2"/>'
];
export const icon = (k, size = 22) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${CLS_ICON[k]}</svg>`;
