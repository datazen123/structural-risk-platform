// The art bible as data: palettes, scale ranges and setting rules per skin.
// The composer takes every colour it uses from here, and tools/worldlint checks
// every colour in the scene and in the kit against it. Change the look here,
// not in the renderer.

/** Scale sanity per real-world class: [min, max] of the named dimension (metres).
 *  Sources: research/R-brace-02-viral-ai3d-qa.md §4b rule 3, widened where a
 *  real typology needs it (a Japanese kei van is 3.4 m long). */
export const SCALE = {
  storey: { dim: 'h', min: 2.7, max: 4.2 },
  door: { dim: 'h', min: 1.9, max: 2.4 },
  window: { dim: 'h', min: 0.9, max: 2.2 },
  person: { dim: 'h', min: 1.5, max: 1.9 },
  villager: { dim: 'h', min: 1.5, max: 1.9 },
  car: { dim: 'len', min: 3.3, max: 5.2 },
  hand_cart: { dim: 'len', min: 2.0, max: 4.5 },
  truck: { dim: 'len', min: 5.0, max: 8.5 },
  ambulance: { dim: 'len', min: 4.8, max: 7.0 },
  supply_wagon: { dim: 'len', min: 3.5, max: 6.0 },
  tree: { dim: 'h', min: 4.0, max: 15.0 },
  street_lamp: { dim: 'h', min: 4.0, max: 9.0 },
  lantern_post: { dim: 'h', min: 2.2, max: 4.0 },
  utility_pole: { dim: 'h', min: 7.0, max: 12.0 },
  bench: { dim: 'len', min: 1.4, max: 2.2 },
  sheep: { dim: 'len', min: 0.9, max: 1.6 },
  bird: { dim: 'len', min: 0.2, max: 0.6 },
  roof_tank: { dim: 'h', min: 1.5, max: 3.5 },
  honey_pot: { dim: 'h', min: 1.5, max: 3.5 },
  football_goal: { dim: 'h', min: 2.3, max: 2.6 },
  hay_bale: { dim: 'h', min: 0.8, max: 1.6 }
};

/** Real-world classes that would break a skin's setting if they appeared in it. */
export const FORBIDDEN = {
  city: ['honey_pot', 'sheep', 'villager', 'mushroom_roof', 'thatch_roof', 'hand_cart', 'supply_wagon', 'banner',
    'lantern_post', 'healer_sign', 'flower_box', 'stilt', 'hay_bale'],
  grove: ['car', 'truck', 'ambulance', 'utility_pole', 'street_lamp', 'rooftop_sign', 'person', 'roof_tank',
    'hospital_sign', 'ac_unit', 'football_goal']
};

/** Palettes. `world` holds every colour the composer may use; `kit` is the
 *  material palette the asset scripts draw from. Lint tolerance: CIE76 dE <= 10. */
export const PALETTE = {
  city: {
    world: {
      ground: '#a9b89a', road: '#7c7f84', roadWide: '#74777c', marking: '#eeeae0', walk: '#d9d4ca', lot: '#cdc7bb',
      lawn: '#93b97c', field: '#86b06e', track: '#c98e6a', path: '#e3dccd', water: '#5b9bd5',
      slab: '#ece8df', roof: '#d6d1c8', roofs: ['#d6d1c8', '#a9bfa6', '#c4bdb2', '#aab6c0'], pilaster: '#b8b0a3', core: '#5b5f66', base: '#a9a093', added: '#e7c9a3', hospital: '#f4f1ec', hospRoof: '#d5d9dc',
      warehouse: '#c3c7cb', wires: '#3d444d',
      walls: ['#e6e1d8', '#d9cbb5', '#c7ccd2', '#e3d3bf', '#d2b9a0', '#bfc8c0'],
      heat: ['#a7cfb0', '#f2cf7a', '#e8794f'], braced: '#2f7d5b', blocked: '#b42318', sky: ['#9fc3e6', '#f7dcc0']
    },
    kit: ['#f1eee8', '#3d444d', '#4f6b80', '#b9b1a4', '#6b7178', '#bfb7a9', '#e9e7e1', '#8a9096', '#2a2d31',
      '#a7adb3', '#5d7486', '#6b4f3a', '#9aa1a8', '#2f3a46', '#b5523b', '#c9c2b6', '#b3a998', '#a39a8a',
      '#f2c14e', '#c2410c', '#2f3438', '#3f6f9e', '#4a4f55', '#f5f3ef', '#c62828', '#6f9e5a', '#7fae63',
      '#5b8a4c', '#8fb35d', '#9fbf66', '#ffe7a8', '#9b6a43', '#8b8378', '#6b6459', '#d9dde1', '#b8423a',
      '#fff4d6', '#2f6f9f', '#ecebe6', '#5b7fa6', '#c99a78', '#9a9184', '#857c70', '#7a5a44']
  },
  grove: {
    world: {
      ground: '#a9cf8a', road: '#d9c08f', roadWide: '#e0c995', marking: '#c9ad78', walk: '#c6dea6', lot: '#b4d38f',
      lawn: '#93c47d', field: '#a8cf8a', track: '#d9c08f', path: '#ead9ac', water: '#5fb3e6',
      slab: '#9b6a43', roof: '#c89f72', roofs: ['#c89f72', '#b98d5e', '#d2ad7e'], pilaster: '#7a4f31', core: '#5a3b26', base: '#a9a39a', added: '#f3d9a6', hospital: '#fff3df', hospRoof: '#f2a7a0',
      warehouse: '#b98556', wires: '#6e4a2f',
      walls: ['#d9b98c', '#c9a173', '#e0c49a', '#b98d5e', '#d6b48a'],
      heat: ['#bfe3a1', '#ffd166', '#ff7b6b'], braced: '#2e8b57', blocked: '#c2412d', sky: ['#a8d8f0', '#ffe2b8']
    },
    kit: ['#6e4a2f', '#c79a6b', '#ffd88a', '#5aa05f', '#6fb26a', '#4c8f57', '#fff3df', '#a9a39a', '#e3c48c',
      '#9b6a43', '#8a5a3a', '#b0306a', '#7a4f31', '#8f887d', '#e0a526', '#a8721a', '#d1b48c', '#4a3322',
      '#c2412d', '#d9483b', '#ffcf6b', '#6a3fb5', '#e2b48c', '#f4efe6', '#3a2a1c']
  }
};

/** Performance budget per scene (research §3: <=150 draw calls, <=300k tris). */
export const BUDGET = { drawCalls: 150, tris: 300000, instances: 20000 };

/** Grounding tolerance (m) and the allowed overhang of an upper storey over
 *  what supports it (m) - structural plausibility. */
export const TOL = { ground: 0.02, overhang: 0.5, labelReach: 0.8 };
