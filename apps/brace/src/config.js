// The one place the product name lives. "Brace" is a working name: it collides
// with the CDC's BRACE climate-health framework and an existing "Learn to
// Brace" app, so expect a rename. Change NAME/TITLE here; index.html <title>,
// manifest.webmanifest and the single-file bundle are stamped from these by
// scripts/brand-brace.mjs (run by test.sh, which fails if they drift).
export const NAME = 'Brace';
export const TITLE = 'Brace: Before the Quake';
export const SHORT = 'Brace';
/** Release version (SemVer); see apps/brace/RELEASES.md. */
export const VERSION = '0.3.0';

/** Label schema for the five spot-able feature classes, in telemetry class-id
 *  order. Names follow the GEM Building Taxonomy's style (attribute:value);
 *  `p154` notes whether FEMA P-154 rapid visual screening lists the feature.
 *  Codes marked ~ are our nearest GEM analogue, not an official GEM value. */
export const CLASSES = [
  { id: 0, key: 'roof_mass', gem: '~ROOF:heavy_equipment', p154: false,
    note: 'Heavy rooftop mass (tanks, AC plant). Not a P-154 item; weaker evidence, low weight.' },
  { id: 1, key: 'vertical_irregularity.added_storey', gem: 'IRVP:CHV', p154: true,
    note: 'Informal added storey / setback: vertical irregularity.' },
  { id: 2, key: 'vertical_irregularity.soft_storey', gem: 'IRVP:SOS', p154: true,
    note: 'Open ground floor (shopfront, pilotis): soft/weak storey.' },
  { id: 3, key: 'falling_hazard.parapet_signage', gem: '~NSTR:parapet', p154: true,
    note: 'Heavy parapet or signage: falling hazard.' },
  { id: 4, key: 'pounding.adjacent_height_difference', gem: 'BP1|BP2+height_diff', p154: true,
    note: 'Adjoining buildings of very different height: pounding.' }
];
