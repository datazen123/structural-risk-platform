// Kit files inlined as base64 (single-file artifact build): no network at all,
// and no fetch() of a data: URL (an artifact CSP may block that too).
import city from '../assets/kit-city.glb?b64';
import grove from '../assets/kit-grove.glb?b64';
import kitJson from '../assets/kit.json';
const DATA = { city, grove };
export const kitMeta = kitJson;
export async function kitBuffer(skin) {
  const s = atob(DATA[skin]);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}
