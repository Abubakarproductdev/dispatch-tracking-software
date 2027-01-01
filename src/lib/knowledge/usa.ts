/**
 * What a US dispatcher knows about places: freight balance, slow cities, tight streets, theft, tolls, taxes and hills.
 * Every number comes from a source below, read on 1 January 2027. These are usual patterns, never today's market.
 * Live road facts (tolls of this route, ice, closures, limits) come from the route, not from here.
 */
export interface Source { name: string; date: string; href: string }
export const SOURCES = {
  faf: { name: 'FHWA Freight Analysis Framework, by LoadHoller', date: '2023 data', href: 'https://loadholler.com/rates/best-and-worst-freight-markets' },
  atri: { name: 'ATRI Top 100 Truck Bottlenecks', date: 'Feb 2026', href: 'https://truckingresearch.org/2026/02/top-100-truck-bottlenecks-2026/' },
  theft: { name: 'USDOT cargo theft report', date: 'Dec 2026', href: 'https://www.transportation.gov/sites/dot.gov/files/2026-12/DOT%20Report--Trend%20Analysis%20and%20Strategies%20to%20Counter%20Cargo%20Theft%20in%20the%20United%20States.pdf' },
  produce: { name: 'Truckstop produce season by state', date: 'Sep 2026', href: 'https://truckstop.com/blog/produce-season-by-state/' },
  dat: { name: 'DAT weekly van and reefer reports', date: 'week to Dec 18, 2026', href: 'https://dat.com/blog/dry-van-report-the-tariff-pull-forward-is-over-and-the-west-coast-feels-it-first' },
  billings: { name: 'DAT backhaul study, by datatruck', date: 'read Jan 2027', href: 'https://datatruck.io/blog/backhaul-in-trucking' },
  nycSize: { name: 'NYC DOT truck size rules', date: 'read Jan 2027', href: 'https://www.nyc.gov/html/dot/html/motorist/sizewt.shtml' },
  longIsland: { name: 'Long Island truck routes, HTS Logistics', date: 'Dec 2026', href: 'https://htslogisticsny.com/blog/long-island-truck-routes' },
  lowBridges: { name: 'Low bridge guide, Astel', date: '2026', href: 'https://astelcorp.com/low-clearance-bridges-truck-drivers' },
  struck: { name: 'List of bridges known for strikes', date: 'read Jan 2027', href: 'https://en.wikipedia.org/wiki/List_of_bridges_known_for_strikes' },
  njRoads: { name: 'NJ truck-prohibited routes, RMS', date: 'Feb 2026', href: 'https://rmstruckers.com/states/trucking-insurance-new-jersey/prohibited-routes' },
  tolls: { name: 'Astel 5-axle toll prices', date: 'Oct 2026', href: 'https://astelcorp.com/truck-tolls-cost' },
  tolls27: { name: 'Xan Systems toll news', date: 'Jan 2027', href: 'https://xansystems.com/illinois-pennsylvania-truck-tolls-january-2027' },
  tollRoads: { name: 'Truck toll roads by state', date: 'read Jan 2027', href: 'https://toolsvaulthub.com/state-truck-tolls' },
  mileTax: { name: 'State truck mile taxes at 80,000 lbs', date: 'Nov 2026', href: 'https://punjabitruckerapp.com/blog/weight-distance-taxes' },
  parking: { name: 'Overdrive truck parking by state', date: 'read Jan 2027', href: 'https://www.overdriveonline.com/truck-parking-state-by-state/' },
  hills: { name: 'Overdrive killer hills', date: 'read Jan 2027', href: 'https://www.overdriveonline.com/killer-hills/' },
  cdot: { name: 'Colorado DOT', date: 'Aug 2023', href: 'https://www.codot.gov/news/2023/august/cdot-warns-truckers-beware-of-us160-wolf-creek-pass' },
  caltrans: { name: 'Caltrans chain rules', date: 'read Dec 2026', href: 'https://dot.ca.gov/travel/winter-driving-tips/chain-requirements' },
  ncdot: { name: 'NCDOT I-40 update', date: 'Sep 2026', href: 'https://www.ncdot.gov/news/press-releases/Pages/2026/2026-09-02-i-40-reconstruction-update.aspx' },
  chains: { name: 'State chain rules', date: 'checked Dec 2026', href: '' },
  carb: { name: 'California Air Resources Board', date: 'read Jan 2027', href: 'https://ww2.arb.ca.gov/our-work/programs/inspection-and-maintenance-program/vehicle-owner-information' },
} satisfies Record<string, Source>;
export type SourceId = keyof typeof SOURCES;

/** Million truck tons [out, in] of each state in 2023, without moves inside the state. */
export const FREIGHT: Record<string, [number, number]> = {
  ME: [14.7, 8.8], RI: [10.8, 7.2], SD: [24.8, 17.7], IA: [80.4, 59], OR: [34.7, 27.4], KS: [48.8, 39], WV: [24.3, 19.7], TN: [86.1, 71.4], AR: [38.5, 32.2], CT: [27.4, 22.8], TX: [169.2, 140.8], AL: [58.4, 49.7],
  VT: [8.5, 7.2], WY: [11.9, 10.1], NJ: [90.9, 78.5], OK: [46.8, 40.7], PA: [142.3, 127.2], MA: [44.5, 41], IL: [137.9, 127.9], CA: [99.6, 93.2], LA: [39.7, 37.6], MT: [15.4, 14.9], SC: [49.3, 48], IN: [107.8, 105.2],
  WI: [75.8, 75.4], MI: [85, 85.4], KY: [59.9, 60.5], ID: [19.1, 19.4], OH: [118.9, 121.8], CO: [26.6, 28.7], MO: [60.6, 65.3], GA: [90.5, 99.9], MD: [48.2, 53], MS: [33, 37.4], NC: [73.8, 84.9], VA: [60.9, 69.8],
  MN: [70.9, 82], AZ: [21.7, 26.3], DE: [12.5, 15], NE: [34.5, 44.5], ND: [21.9, 27.9], WA: [32.3, 41.4], UT: [18.6, 24.8], NY: [83.9, 115.7], FL: [41, 70], NM: [8.2, 13.8], NV: [12.4, 21.7], NH: [12.3, 21.8], DC: [1.8, 3.7],
};

/** First and last month (1 to 12) of the produce season. */
export const PRODUCE: Record<string, [number, number]> = {
  AZ: [2, 5], TX: [3, 6], CA: [4, 10], SC: [4, 7], GA: [5, 8], NC: [5, 9], NJ: [6, 9], OR: [6, 10], WA: [7, 10], MI: [7, 9], CO: [7, 9], MN: [7, 9], ID: [8, 10], FL: [11, 4],
};

/** Average spot pay out of a region in one week, without fuel. Only regions whose name says which state it is. Not used once it is a month old. */
export const WEEK_RATES = {
  ended: '2026-12-18',
  dry_van: { us: 2.55, CA: 3.06, FL: 1.56, NC: 2.27, SC: 2.27 } as Record<string, number>,
  reefer: { us: 2.9, CA: 3.06, FL: 1.68 } as Record<string, number>,
};

export interface Spot { name: string; state: string; lat: number; lon: number; within: number }
/** Cities with a top-100 truck bottleneck: the worst spot, its truck speed in rush hour and outside it, and how many spots are in the top 100. */
export const SLOW: (Spot & { rank: number; spots: number; rush: number; calm: number; worst: string })[] = ([
  ['Chicago', 'IL', 41.85, -87.85, 30, 1, 6, 33.1, 42.5, 'I-294 at I-290/I-88'], ['New York City and Fort Lee', 'NJ', 40.8, -73.95, 20, 2, 4, 22.1, 30.7, 'I-95 at SR 4'], ['Atlanta', 'GA', 33.75, -84.39, 32, 3, 9, 25.9, 38.9, 'I-285 at I-85'],
  ['Houston', 'TX', 29.76, -95.37, 28, 4, 8, 20.2, 33.6, 'I-45 at I-69'], ['Nashville', 'TN', 36.16, -86.78, 22, 7, 4, 26.8, 41.6, 'I-24/I-40 at I-440'], ['Cincinnati', 'OH', 39.1, -84.51, 18, 9, 2, 35.5, 45.4, 'I-71 at I-75'],
  ['Dallas-Fort Worth', 'TX', 32.78, -97, 32, 11, 3, 24.9, 37.4, 'I-45 at I-30'], ['Los Angeles and Ontario', 'CA', 34, -117.95, 42, 12, 6, 33.5, 42.6, 'I-10 at I-15'], ['Hartford', 'CT', 41.77, -72.67, 14, 14, 1, 34.9, 45.1, 'I-84 at I-91'],
  ['Indianapolis', 'IN', 39.77, -86.16, 18, 17, 3, 33.5, 47.9, 'I-65 at I-70'], ['Washington, DC', 'DC', 38.9, -77.05, 20, 18, 5, 26.9, 35.1, 'I-495'], ['Baton Rouge', 'LA', 30.45, -91.17, 14, 20, 1, 28.5, 37.3, 'I-10 at I-110'],
  ['Denver', 'CO', 39.78, -104.97, 20, 21, 4, 31.1, 42.9, 'I-70 at I-25'], ['Portland', 'OR', 45.52, -122.68, 18, 27, 3, 28.1, 36.9, 'I-5 at I-84'], ['Stamford and Norwalk', 'CT', 41.07, -73.48, 10, 29, 2, 28.7, 37.4, 'I-95'],
  ['Chattanooga', 'TN', 35.03, -85.25, 14, 30, 2, 46.9, 51.1, 'I-75 at I-24'], ['Charlotte', 'NC', 35.25, -80.85, 22, 31, 3, 26.9, 41.1, 'I-77'], ['St. Louis', 'MO', 38.62, -90.18, 16, 33, 1, 38.8, 44.4, 'I-64/I-55 at I-44'],
  ['Baltimore', 'MD', 39.3, -76.63, 15, 35, 3, 37.6, 41.4, 'I-695 at I-70'], ['Greenville', 'SC', 34.83, -82.32, 14, 36, 1, 36.1, 53.1, 'I-85 at I-385'], ['Knoxville', 'TN', 35.93, -84.03, 16, 37, 2, 35.9, 52.6, 'I-40/I-75 at I-140'],
  ['Detroit', 'MI', 42.36, -83.07, 18, 40, 1, 36.7, 46.3, 'I-94 at I-75'], ['Philadelphia', 'PA', 39.96, -75.2, 18, 41, 5, 23.3, 30.7, 'I-76 at I-676'], ['Seattle', 'WA', 47.5, -122.25, 24, 47, 5, 36.4, 48.1, 'SR 18 at I-5'],
  ['Providence', 'RI', 41.82, -71.41, 10, 48, 1, 29.7, 40.7, 'I-95 at I-195'], ['Austin', 'TX', 30.27, -97.73, 16, 51, 1, 21.7, 35, 'I-35'], ['Minneapolis', 'MN', 44.95, -93.27, 18, 59, 2, 37.6, 48.2, 'I-35W at I-494'],
  ['Boston', 'MA', 42.36, -71.15, 18, 66, 2, 35, 46.1, 'I-95 at I-90'], ['Oakland', 'CA', 37.75, -122.2, 18, 72, 1, 33.2, 43.7, 'I-880 at I-238'], ['Las Vegas', 'NV', 36.17, -115.14, 14, 80, 1, 40.9, 51.9, 'I-15 at I-515'],
  ['Milwaukee', 'WI', 43.04, -87.92, 14, 81, 1, 32.5, 47.2, 'I-94/I-794 at I-43'], ['Tampa', 'FL', 27.97, -82.45, 16, 82, 1, 26.2, 42.7, 'I-4 at I-275'], ['Phoenix', 'AZ', 33.45, -112.08, 20, 84, 1, 37.8, 49.8, 'I-17 at I-10'],
  ['Charleston', 'SC', 32.87, -79.99, 14, 86, 1, 30.1, 44, 'I-26 at I-526'], ['Piscataway', 'NJ', 40.55, -74.46, 9, 88, 1, 37.2, 51.3, 'I-287'], ['Sacramento', 'CA', 38.58, -121.5, 14, 89, 1, 39.2, 50.8, 'I-80 at I-5'], ['New Haven', 'CT', 41.3, -72.92, 10, 93, 1, 38.3, 48.4, 'I-95 at I-91'],
] as [string, string, number, number, number, number, number, number, number, string][]).map(([name, state, lat, lon, within, rank, spots, rush, calm, worst]) => ({ name, state, lat, lon, within, rank, spots, rush, calm, worst }));

/** Narrow or low places, and size rules. `only` = said for a full-size semi, or for every smaller truck. */
export const TIGHT: (Spot & { text: string; source: SourceId; bad?: true; only?: 'semi' | 'small' })[] = [
  { name: 'New York City', state: 'NY', lat: 40.7, lon: -73.93, within: 14, source: 'nycSize', bad: true, only: 'semi', text: 'New York City: trucks with trailer at most 55 ft long and 13 ft 6 in high on city streets. A 53 ft trailer may only cross the city on parts of I-95, I-695, I-295 and I-495' },
  { name: 'New York City', state: 'NY', lat: 40.7, lon: -73.93, within: 14, source: 'nycSize', only: 'small', text: 'New York City: stay on the truck routes. Single trucks may be at most 35 ft long. Parkways are closed to trucks' },
  { name: 'Long Island', state: 'NY', lat: 40.8, lon: -73.2, within: 36, source: 'longIsland', text: 'Long Island: all parkways are closed to trucks and have very low bridges. I-495 is the truck road' },
  { name: 'Lower Hudson Valley', state: 'NY', lat: 41.1, lon: -73.8, within: 24, source: 'lowBridges', text: 'New York parkways are closed to trucks. New York counted 310 bridge hits in 2025' },
  { name: 'North New Jersey', state: 'NJ', lat: 40.75, lon: -74.15, within: 28, source: 'njRoads', text: 'Garden State Parkway north of Exit 105 and Palisades Parkway are closed to trucks' },
  { name: 'Chicago', state: 'IL', lat: 41.87, lon: -87.68, within: 14, source: 'lowBridges', text: 'Chicago: many low railroad bridges, and most residential streets and Lake Shore Drive are closed to trucks. Stay on the truck routes' },
  { name: 'Boston', state: 'MA', lat: 42.35, lon: -71.07, within: 9, source: 'lowBridges', text: 'Boston: Storrow Drive is closed to trucks and its bridges are very low' },
  { name: 'Kansas City', state: 'MO', lat: 39.11, lon: -94.55, within: 9, source: 'struck', text: 'Kansas City: the railroad bridge on Independence Avenue is only 12 ft high' },
  { name: 'Syracuse', state: 'NY', lat: 43.06, lon: -76.17, within: 9, source: 'struck', text: 'Syracuse: the railroad bridge on Onondaga Lake Parkway is only 10 ft 9 in high' },
  { name: 'Davenport', state: 'IA', lat: 41.52, lon: -90.58, within: 7, source: 'struck', text: 'Davenport: a railroad bridge downtown is only 11 ft 8 in high' },
];

/** ATRI theft index in the USDOT report (New Jersey = 1), the top of each state's range. States not here are at 0.2 or less. */
export const THEFT_STATES: Record<string, number> = { NJ: 1, IL: 1, FL: 0.7, CA: 0.6, AL: 0.6, GA: 0.5, AR: 0.5, NC: 0.5, SC: 0.5, TN: 0.5, NY: 0.4, PA: 0.4, CO: 0.3, NV: 0.3, OR: 0.3, TX: 0.3, WA: 0.3 };
export const THEFT: (Spot & { why: string })[] = ([
  ['Los Angeles area', 'CA', 34, -117.8, 60, 'Los Angeles and San Bernardino counties see thefts almost daily in busy months'], ['Kern County', 'CA', 35.37, -119.02, 40, 'theft is moving here from the ports'], ['Stockton area', 'CA', 37.95, -121.29, 28, 'thefts are 6 times those of 2018'],
  ['Dallas-Fort Worth', 'TX', 32.78, -97, 40, 'a main target of organized theft'], ['Houston', 'TX', 29.76, -95.37, 35, 'metals, auto parts and machines are targets'], ['Chicago', 'IL', 41.85, -87.85, 40, 'one of the highest theft counts in the country, near rail yards and warehouses'],
  ['Northwest Indiana', 'IN', 41.5, -87.3, 28, 'thefts rose 30% in 2025'], ['North New Jersey and New York', 'NJ', 40.7, -74.15, 32, 'thefts in New Jersey rose 50% in 2025'], ['I-78 and I-81 in Pennsylvania', 'PA', 40.5, -76.1, 55, 'big warehouse area, thefts in the state rose 24% in 2025'],
  ['Atlanta', 'GA', 33.75, -84.39, 40, 'on the theft path from Savannah'], ['Savannah', 'GA', 32.08, -81.09, 25, 'on the theft path to Atlanta'], ['Seattle I-5', 'WA', 47.45, -122.3, 35, 'a growing theft corridor'],
] as [string, string, number, number, number, string][]).map(([name, state, lat, lon, within, why]) => ({ name, state, lat, lon, within, why }));

/** Toll roads by state, for before the route is worked out. Example prices are for 5 axles with a toll tag. */
export const TOLL_ROADS: Record<string, { roads: string; price?: string; source?: SourceId }> = {
  PA: { roads: 'Pennsylvania Turnpike', price: '$249.81 across the state with a tag, $500.26 without', source: 'tolls' }, NJ: { roads: 'New Jersey Turnpike', price: '$62.51 from the Pennsylvania Turnpike to the north end', source: 'tolls' },
  NY: { roads: 'NY Thruway and the New York City bridges', price: '$100.85 to $128.35 for the George Washington Bridge into New York', source: 'tolls' }, OH: { roads: 'Ohio Turnpike', price: '$60.75 westbound across the state with a tag', source: 'tolls27' },
  IN: { roads: 'Indiana Toll Road', price: '$91.37 across the state', source: 'tolls' }, IL: { roads: 'Illinois Tollway and Chicago Skyway', price: 'truck tolls on the Tollway rose about 30% on January 1, 2027', source: 'tolls27' },
  FL: { roads: "Florida's Turnpike and the Orlando and Miami toll roads" }, TX: { roads: 'SH 130 and the toll roads of Dallas and Houston' }, OK: { roads: 'Turner, Will Rogers and other turnpikes' }, KS: { roads: 'Kansas Turnpike' }, WV: { roads: 'West Virginia Turnpike (I-77)' },
  MA: { roads: 'Massachusetts Turnpike (I-90)' }, MD: { roads: 'the I-95 and Baltimore tunnels' }, DE: { roads: 'I-95 and Route 1' }, ME: { roads: 'Maine Turnpike' }, NH: { roads: 'New Hampshire turnpikes' }, VA: { roads: 'Dulles Greenway and some tunnels' }, CO: { roads: 'E-470 around Denver' },
  CA: { roads: 'the Bay Area bridges' }, NC: { roads: 'Triangle Expressway (NC 540)' }, KY: { roads: 'the Louisville river bridges' }, WA: { roads: 'SR 520 and the Tacoma Narrows bridge' }, MI: { roads: 'the border bridges and the Mackinac Bridge' }, LA: { roads: 'LA-1' },
};

/** Dollars a mile at 80,000 lbs, on top of fuel tax. */
export const MILE_TAX: Record<string, number> = { OR: 0.2512, CT: 0.1, NM: 0.0591, NY: 0.0546, KY: 0.0285 };

/** Places that are hard on a truck. `winter` = also a place for ice and chains. */
export const HARD_ROADS: (Spot & { road: string; text: string; source: SourceId; winter?: true })[] = ([
  ['Eisenhower Tunnel and Straight Creek', 'CO', 39.68, -105.93, 'I-70', 'about 7% down on both sides of the tunnel', 'hills', true], ['Vail Pass', 'CO', 39.53, -106.22, 'I-70', 'long steep grades', 'hills', true], ['Wolf Creek Pass', 'CO', 37.48, -106.8, 'US 160', '7% for 8 miles with sharp curves', 'cdot', true],
  ['Monarch Pass', 'CO', 38.5, -106.33, 'US 50', '7% for 9 miles', 'hills', true], ['Red Mountain Pass', 'CO', 37.9, -107.71, 'US 550', 'steep, narrow and winding', 'hills', true], ['Donner Summit', 'CA', 39.32, -120.33, 'I-80', 'chains are often needed in winter', 'caltrans', true],
  ['Tehachapi', 'CA', 35.13, -118.45, 'CA-58', 'long grade', 'hills', true], ['Snoqualmie Pass', 'WA', 47.42, -121.41, 'I-90', 'mountain pass', 'hills', true], ['Cabbage Hill', 'OR', 45.6, -118.6, 'I-84', 'steep with tight curves', 'hills', true],
  ['Three Sisters', 'WY', 41.27, -110.75, 'I-80', 'three steep hills in a row', 'hills', true], ['Sherman Hill', 'WY', 41.14, -105.4, 'I-80', 'high and open, hard in winter', 'hills', true], ['Parleys Canyon', 'UT', 40.75, -111.68, 'I-80', 'steep down to Salt Lake City', 'hills', true], ['Soldier Summit', 'UT', 39.93, -111.08, 'US 6', 'mountain road', 'hills', true],
  ['Fancy Gap', 'VA', 36.66, -80.7, 'I-77', '7% for 7 miles', 'hills', true], ['Monteagle', 'TN', 35.24, -85.83, 'I-24', '6% down', 'hills', true], ['Black Mountain', 'NC', 35.62, -82.27, 'I-40', '4 to 5% down', 'hills', true],
  ['Pigeon River Gorge', 'NC', 35.75, -83.05, 'I-40', 'only one lane each way at 35 mph until about the end of 2029', 'ncdot'],
] as [string, string, number, number, string, string, SourceId, true?][]).map(([name, state, lat, lon, road, text, source, winter]) => ({ name, state, lat, lon, within: 12, road, text, source, ...(winter ? { winter } : {}) }));

/** More towns with their place, so the facts also work before the map was asked. */
export const TOWNS: [string, string, number, number][] = [
  ['New York', 'NY', 40.75, -73.98], ['New York City', 'NY', 40.75, -73.98], ['Manhattan', 'NY', 40.78, -73.97], ['Brooklyn', 'NY', 40.65, -73.95], ['Queens', 'NY', 40.73, -73.82], ['Bronx', 'NY', 40.84, -73.87], ['The Bronx', 'NY', 40.84, -73.87], ['Staten Island', 'NY', 40.58, -74.15],
  ['Newark', 'NJ', 40.74, -74.17], ['Jersey City', 'NJ', 40.72, -74.05], ['Edison', 'NJ', 40.52, -74.41], ['Philadelphia', 'PA', 39.95, -75.17], ['Washington', 'DC', 38.9, -77.04], ['Hartford', 'CT', 41.77, -72.67], ['New Haven', 'CT', 41.31, -72.93], ['Stamford', 'CT', 41.05, -73.54], ['Providence', 'RI', 41.82, -71.41],
  ['Albany', 'NY', 42.65, -73.76], ['Syracuse', 'NY', 43.05, -76.15], ['Rochester', 'NY', 43.16, -77.61], ['Tampa', 'FL', 27.95, -82.46], ['Orlando', 'FL', 28.54, -81.38], ['Knoxville', 'TN', 35.96, -83.92], ['Chattanooga', 'TN', 35.05, -85.31], ['Raleigh', 'NC', 35.78, -78.64], ['Columbia', 'SC', 34, -81.03],
  ['Baton Rouge', 'LA', 30.45, -91.19], ['Austin', 'TX', 30.27, -97.74], ['Arlington', 'TX', 32.74, -97.11], ['Gary', 'IN', 41.59, -87.35], ['Toledo', 'OH', 41.65, -83.54], ['St. Paul', 'MN', 44.95, -93.09], ['Madison', 'WI', 43.07, -89.4], ['Davenport', 'IA', 41.52, -90.58], ['Aurora', 'CO', 39.73, -104.83],
  ['Sacramento', 'CA', 38.58, -121.49], ['Oakland', 'CA', 37.8, -122.27], ['San Francisco', 'CA', 37.77, -122.42], ['San Diego', 'CA', 32.72, -117.16], ['Bakersfield', 'CA', 35.37, -119.02], ['Long Beach', 'CA', 33.77, -118.19], ['San Bernardino', 'CA', 34.11, -117.29], ['Riverside', 'CA', 33.95, -117.4], ['Tacoma', 'WA', 47.25, -122.44],
];

/** Where a free parking place is hard to find at night. */
export const FEW_PARKING = ['CT', 'DE', 'MD', 'MA', 'NH', 'NJ', 'NY', 'PA', 'RI', 'VA'];
