/**
 * Official road pages of each state, and the truck chain rules of the mountain states. Pure.
 * No service gives live chain rules for all states, so the app shows the rule and opens the state's own page.
 * Links and rules were checked on 29 December 2026.
 */
const ROAD_PAGES: Record<string, string> = {
  AL: 'https://algotraffic.com', AZ: 'https://www.az511.gov', AR: 'https://www.idrivearkansas.com', CA: 'https://quickmap.dot.ca.gov', CO: 'https://www.cotrip.org',
  CT: 'https://ctroads.org', DE: 'https://deldot.gov/map/', FL: 'https://fl511.com', GA: 'https://511ga.org', ID: 'https://511.idaho.gov', IL: 'https://www.gettingaroundillinois.com',
  IN: 'https://511in.org', IA: 'https://www.511ia.org', KS: 'https://www.kandrive.gov', KY: 'https://goky.ky.gov', LA: 'https://www.511la.org', ME: 'https://newengland511.org',
  MD: 'https://chart.maryland.gov', MA: 'https://mass511.com', MI: 'https://mdotjboss.state.mi.us/MiDrive/map', MN: 'https://511mn.org', MS: 'https://www.mdottraffic.com',
  MO: 'https://traveler.modot.org/map', MT: 'https://www.511mt.net', NE: 'https://511.nebraska.gov', NV: 'https://www.nvroads.com', NH: 'https://newengland511.org', NJ: 'https://511nj.org',
  NM: 'https://www.nmroads.com', NY: 'https://511ny.org', NC: 'https://www.drivenc.gov', ND: 'https://travel.dot.nd.gov', OH: 'https://www.ohgo.com', OK: 'https://oktraffic.org',
  OR: 'https://www.tripcheck.com', PA: 'https://www.511pa.com', RI: 'https://www.dot.ri.gov/travel/', SC: 'https://www.511sc.org', SD: 'https://www.sd511.org', TN: 'https://smartway.tn.gov',
  TX: 'https://drivetexas.org', UT: 'https://www.udottraffic.utah.gov', VT: 'https://newengland511.org', VA: 'https://511.vdot.virginia.gov', WA: 'https://wsdot.com/travel/real-time',
  WV: 'https://wv511.org', WI: 'https://511wi.gov', WY: 'https://www.wyoroad.info',
};

const CHAINS: Record<string, { rule: string; href: string }> = {
  CA: { rule: 'Chains on when the signs say so. Without chains on board, trucks can be sent back.', href: 'https://dot.ca.gov/travel/winter-driving-tips/chain-requirements' },
  CO: { rule: 'Trucks over 16,000 lbs must carry chains from Sept 1 to May 31 on the mountain roads: parts of I-70, CO-9 and US 40, 50, 160, 285 and 550.', href: 'https://www.codot.gov/news/2025/october/colorado-must-carry-law' },
  ID: { rule: 'Chains on when the signs say so, on Lookout Pass and Fourth of July Pass (I-90) and Lolo Pass (US-12).', href: 'https://legislature.idaho.gov/statutesrules/idstat/title49/t49ch9/sect49-948/' },
  MT: { rule: 'Oct 1 to Apr 30: trucks of 26,001 lbs or more with a trailer must carry chains where signs say they may be needed.', href: 'https://www.mdt.mt.gov/other/webdata/external/MCS/manuals/MT-Truckers-Handbook-Info.pdf' },
  NV: { rule: 'Chains on when the signs say so, for vehicles over 10,000 lbs, also on the trailer.', href: 'https://www.dot.nv.gov/safety/safe-winter-driving/traction-and-chain-requirement-descriptions' },
  OR: { rule: 'Carry chains and put them on when the signs say so, on every highway.', href: 'https://www.tripcheck.com/Pages/Chain-Law' },
  UT: { rule: 'Trucks of 12,000 lbs or more need chains or other traction devices on marked roads in winter weather.', href: 'https://connect.udot.utah.gov/business/motor-carriers/dot-safety-regulations/snow-tire-chain-requirements/' },
  WA: { rule: 'Trucks over 10,000 lbs must carry chains from Nov 1 to Apr 1 on the mountain passes, such as I-90 from North Bend to Ellensburg.', href: 'https://wsdot.wa.gov/travel/commercial-vehicles/route-commercial-vehicle-restrictions/chain-requirements-vehicles-over-10000-pounds' },
  WY: { rule: 'When the chain law is on, trucks need chains on at least two drive wheels.', href: 'https://www.dot.state.wy.us/home/travel/winter/chain_law.html' },
};

export const roadPages = (states: string[]) => states.flatMap((state) => (ROAD_PAGES[state] ? [{ state, href: ROAD_PAGES[state] }] : []));

/** September to May. In summer the list would only be noise. */
export function chainRules(states: string[], when: number) {
  const month = new Date(when).getUTCMonth();
  return month >= 5 && month <= 7 ? [] : states.flatMap((state) => (CHAINS[state] ? [{ state, ...CHAINS[state] }] : []));
}
