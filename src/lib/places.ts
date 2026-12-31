/** States, regions and big freight cities, and whether a place is one the driver means. Pure. */

export const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'Washington DC', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii',
  ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};
const REGIONS: Record<string, string> = {
  midwest: 'IL IN IA KS MI MN MO NE ND OH SD WI', southeast: 'AL AR FL GA KY LA MS NC SC TN VA WV', south: 'AL AR FL GA KY LA MS NC OK SC TN TX VA WV', northeast: 'CT DE DC ME MD MA NH NJ NY PA RI VT',
  'east coast': 'CT DE DC FL GA ME MD MA NH NJ NY NC PA RI SC VA', 'west coast': 'CA OR WA', west: 'AZ CA CO ID MT NV NM OR UT WA WY', southwest: 'AZ NM OK TX', northwest: 'ID OR WA',
};

export interface Place { city: string; state: string }

const clean = (s: string) => s.trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
/** "TX", "tx" or "Texas" → "TX". Empty = not a US state. */
export const codeOf = (text: string): string => {
  const t = clean(text);
  if (t.length === 2 && STATES[t.toUpperCase()]) return t.toUpperCase();
  return Object.keys(STATES).find((c) => STATES[c].toLowerCase() === t) ?? '';
};

/** "Dallas, TX", "Dallas TX 75201", "Texas" or "100 Dock Rd, Dallas, TX" → city and state. What is not there stays empty. */
export function readPlace(text: string): Place {
  const t = text.trim().replace(/[,\s]+\d{5}(-\d{4})?$/, '').replace(/,?\s*(usa|united states)$/i, '');
  if (codeOf(t)) return { city: '', state: codeOf(t) };
  const parts = t.split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1 && codeOf(parts[parts.length - 1])) return { city: parts[parts.length - 2], state: codeOf(parts[parts.length - 1]) };
  const m = t.match(/^(.*\S)\s+([A-Za-z]{2})$/);
  return m && codeOf(m[2]) ? { city: m[1].replace(/,$/, ''), state: codeOf(m[2]) } : { city: parts[parts.length - 1] ?? '', state: '' };
}

export const placeText = (p: Place): string => [p.city.trim(), p.state.trim().toUpperCase()].filter(Boolean).join(', ');

/** Does "TX", "Texas", "Dallas, TX", "Midwest" or "anywhere" cover this place? null = cannot tell. */
export function covers(wish: string, place: Place): boolean | null {
  const w = clean(wish).replace(/^the /, '');
  if (!w) return null;
  if (w === 'anywhere' || w === 'any' || w === 'all states') return true;
  const state = codeOf(place.state) || place.state.trim().toUpperCase();
  if (REGIONS[w]) return state ? REGIONS[w].split(' ').includes(state) : null;
  const read = readPlace(wish);
  if (!read.city) return state ? read.state === state : null;
  if (read.state && state && read.state !== state) return false;
  if (!place.city.trim()) return null;
  return clean(read.city) === clean(place.city);
}

/** Is any of these places meant? */
export function coversAny(wishes: string[], place: Place): string | null | false {
  let unsure = false;
  for (const w of wishes) {
    const yes = covers(w, place);
    if (yes) return w;
    if (yes === null) unsure = true;
  }
  return unsure ? null : false;
}

export interface Hub extends Place { lat: number; lon: number }
/** Big US freight cities: places to look at next. Only the towns and where they are, no rates. */
export const HUBS: Hub[] = ([
  ['Atlanta', 'GA', 33.75, -84.39], ['Savannah', 'GA', 32.08, -81.09], ['Charlotte', 'NC', 35.23, -80.84], ['Greensboro', 'NC', 36.07, -79.79], ['Greenville', 'SC', 34.85, -82.39], ['Charleston', 'SC', 32.78, -79.93],
  ['Jacksonville', 'FL', 30.33, -81.66], ['Lakeland', 'FL', 28.04, -81.95], ['Miami', 'FL', 25.76, -80.19], ['Birmingham', 'AL', 33.52, -86.8], ['Mobile', 'AL', 30.69, -88.04], ['Nashville', 'TN', 36.16, -86.78], ['Memphis', 'TN', 35.15, -90.05],
  ['Louisville', 'KY', 38.25, -85.76], ['Richmond', 'VA', 37.54, -77.44], ['Norfolk', 'VA', 36.85, -76.29], ['Baltimore', 'MD', 39.29, -76.61], ['Harrisburg', 'PA', 40.27, -76.88], ['Allentown', 'PA', 40.6, -75.47], ['Pittsburgh', 'PA', 40.44, -80],
  ['Elizabeth', 'NJ', 40.66, -74.21], ['Buffalo', 'NY', 42.89, -78.88], ['Boston', 'MA', 42.36, -71.06], ['Columbus', 'OH', 39.96, -83], ['Cleveland', 'OH', 41.5, -81.69], ['Cincinnati', 'OH', 39.1, -84.51], ['Indianapolis', 'IN', 39.77, -86.16],
  ['Chicago', 'IL', 41.88, -87.63], ['Joliet', 'IL', 41.53, -88.08], ['Detroit', 'MI', 42.33, -83.05], ['Grand Rapids', 'MI', 42.96, -85.67], ['Milwaukee', 'WI', 43.04, -87.91], ['Green Bay', 'WI', 44.52, -88.02], ['Minneapolis', 'MN', 44.98, -93.27],
  ['Des Moines', 'IA', 41.59, -93.62], ['Omaha', 'NE', 41.26, -95.93], ['Kansas City', 'MO', 39.1, -94.58], ['St. Louis', 'MO', 38.63, -90.2], ['Springfield', 'MO', 37.21, -93.29], ['Little Rock', 'AR', 34.75, -92.29], ['New Orleans', 'LA', 29.95, -90.07], ['Shreveport', 'LA', 32.53, -93.75],
  ['Dallas', 'TX', 32.78, -96.8], ['Fort Worth', 'TX', 32.76, -97.33], ['Houston', 'TX', 29.76, -95.37], ['San Antonio', 'TX', 29.42, -98.49], ['Laredo', 'TX', 27.51, -99.51], ['McAllen', 'TX', 26.2, -98.23], ['El Paso', 'TX', 31.76, -106.49], ['Lubbock', 'TX', 33.58, -101.86],
  ['Oklahoma City', 'OK', 35.47, -97.52], ['Tulsa', 'OK', 36.15, -95.99], ['Wichita', 'KS', 37.69, -97.34], ['Denver', 'CO', 39.74, -104.99], ['Albuquerque', 'NM', 35.08, -106.65], ['Phoenix', 'AZ', 33.45, -112.07], ['Tucson', 'AZ', 32.22, -110.97],
  ['Salt Lake City', 'UT', 40.76, -111.89], ['Las Vegas', 'NV', 36.17, -115.14], ['Reno', 'NV', 39.53, -119.81], ['Boise', 'ID', 43.62, -116.2], ['Los Angeles', 'CA', 34.05, -118.24], ['Ontario', 'CA', 34.06, -117.65], ['Fresno', 'CA', 36.74, -119.79], ['Stockton', 'CA', 37.96, -121.29],
  ['Portland', 'OR', 45.52, -122.68], ['Medford', 'OR', 42.33, -122.88], ['Seattle', 'WA', 47.61, -122.33], ['Spokane', 'WA', 47.66, -117.43], ['Billings', 'MT', 45.78, -108.5], ['Fargo', 'ND', 46.88, -96.79], ['Sioux Falls', 'SD', 43.55, -96.73],
] as [string, string, number, number][]).map(([city, state, lat, lon]) => ({ city, state, lat, lon }));

const RAD = Math.PI / 180;
/** Straight-line miles. The road is always longer. */
export function straightMiles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 7917.6 * Math.asin(Math.sqrt(h));
}

/** Freight cities near a point, nearest first. The town itself is left out. */
export const nearbyHubs = (at: { lat: number; lon: number }, within = 300, max = 6): (Hub & { miles: number })[] =>
  HUBS.map((h) => ({ ...h, miles: Math.round(straightMiles(at, h)) })).filter((h) => h.miles > 25 && h.miles <= within).sort((a, b) => a.miles - b.miles).slice(0, max);
