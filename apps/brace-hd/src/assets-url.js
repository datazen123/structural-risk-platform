// Kit files as URLs (PWA build): fetched once, then cached by the service worker.
import city from '../assets/kit-city.glb?url';
import grove from '../assets/kit-grove.glb?url';
import kitJson from '../assets/kit.json';
const URLS = { city, grove };
export const kitMeta = kitJson;
export async function kitBuffer(skin) { const r = await fetch(URLS[skin]); return r.arrayBuffer(); }
