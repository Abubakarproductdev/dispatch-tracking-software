import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOS, clockAt, lateMessage, planTrip } from '../hos';
import { decodeFlex, encodeFlex, milesToLine, splitLine } from '../routing/geo';
import { buildRouteUrl, readRoutes } from '../routing/here';
import { periodAt, windFromText } from '../routing/publicData';
import { alertCovers, estimateRisks } from '../routing/risk';
import { readEvents, readWinter } from '../routing/stateRoads';
import { buildTrip, cityState, tripRows } from '../routing/trip';
import type { FoundPlace, LatLon } from '@/types/route';

const UNKNOWN = { drive: null, duty: null, cycle: null };
const HOUR = 3_600_000;

test('hours: a short trip needs no break', () => {
  const p = planTrip(5 * 60, 0, UNKNOWN);
  assert.equal(p.arriveAt, 5 * HOUR);
  assert.equal(p.breaks + p.rests, 0);
  assert.equal(p.assumedFull, true);
});

test('hours: 30 minutes after 8 h of driving, 10 h off after 11 h', () => {
  assert.equal(planTrip(10 * 60, 0, UNKNOWN).arriveAt, 10.5 * HOUR);
  const p = planTrip(16 * 60, 0, UNKNOWN);
  assert.deepEqual([p.breaks, p.rests], [1, 1]);
  assert.equal(p.arriveAt, (16 + 0.5 + 10) * HOUR);
  assert.equal(clockAt(p, 12 * 60), (12 + 0.5 + 10) * HOUR);
});

test('hours: the plan never goes over any limit', () => {
  for (const left of [UNKNOWN, { drive: 3, duty: 4, cycle: 20 }, { drive: 11, duty: 2, cycle: 5 }, { drive: 0, duty: 0, cycle: 0 }]) {
    const p = planTrip(70 * 60, 0, left, [{ atDrive: 600, minutes: 120 }]);
    let drive = left.drive === null ? 0 : HOS.drive - left.drive * 60;
    let sinceBreak = 0;
    for (const part of p.parts) {
      const minutes = (part.end - part.start) / 60_000;
      if (part.kind === 'drive') {
        drive += minutes;
        sinceBreak += minutes;
        assert.ok(drive <= HOS.drive && sinceBreak <= HOS.breakAfter);
      } else {
        sinceBreak = 0;
        if (part.kind === 'rest' || part.kind === 'restart') drive = 0;
      }
    }
    assert.equal(p.parts.filter((x) => x.kind === 'drive').reduce((s, x) => s + x.toDrive - x.fromDrive, 0), 70 * 60);
  }
});

test('hours: being late means moving the appointment, never driving longer', () => {
  assert.equal(lateMessage(0, HOUR), null);
  assert.match(lateMessage(2 * HOUR, HOUR)!, /move the appointment/);
});

test('HERE line format: official example and round trip', () => {
  const points = decodeFlex('BGozinkDq77vZApLwCnfA7aQjL');
  assert.deepEqual(points[0], [52.54482, 13.367221]);
  assert.deepEqual(points[4], [52.544868, 13.365932]);
  const line: LatLon[] = [[32.77666, -96.79584], [33.5, -90], [33.749, -84.388]];
  assert.deepEqual(decodeFlex(encodeFlex(line)), line);
});

test('map maths', () => {
  const line: LatLon[] = [[33, -97], [33, -84]];
  assert.ok(Math.abs(milesToLine([33.1, -90], line) - 6.9) < 0.1);
  assert.ok(splitLine([[33, -97], [33, -93], [33, -88], [33, -84]], 280).length >= 2);
});

const SIZE = { heightIn: 162, widthIn: 102, lengthFt: 75, grossLbs: 80000, axles: 5 };

test('a truck route is always asked for a truck, with its size', () => {
  const url = new URL(buildRouteUrl([[32.7, -96.8], [33.7, -84.4]], SIZE, '', null, 'k'));
  assert.equal(url.searchParams.get('transportMode'), 'truck');
  assert.equal(url.searchParams.get('vehicle[height]'), '412');
  assert.equal(url.searchParams.get('vehicle[grossWeight]'), '36288');
  assert.throws(() => buildRouteUrl([[1, 1], [2, 2]], { ...SIZE, heightIn: null }, '', null, 'k'), /height/);
});

const LINE: LatLon[] = [[32.8, -96.8], [32.5, -93.7], [32.3, -90.2], [33.7, -84.4]];
const HERE = {
  routes: [
    {
      id: 'r1',
      sections: [
        {
          polyline: encodeFlex(LINE),
          summary: { duration: 43200, length: 1255000 },
          spans: [
            { offset: 0, stateCode: 'TX', duration: 10800, length: 300000 },
            { offset: 1, stateCode: 'LA', duration: 10800, length: 300000, notices: [0], routeNumbers: [{ value: 'I-20' }] },
            { offset: 2, stateCode: 'GA', duration: 21600, length: 655000 },
          ],
          notices: [{ title: 'Violated vehicle restriction', severity: 'critical', details: [{ maxHeight: 381 }] }],
          tolls: [
            {
              tollSystem: 'Test Turnpike',
              tollCollectionLocations: [{ name: 'Plaza 1', location: { lat: 32.5, lng: -93.7 } }],
              fares: [
                { id: 'a', convertedPrice: { currency: 'USD', value: 12.4 } },
                { id: 'b', convertedPrice: { currency: 'USD', value: 25.1 } },
              ],
            },
            { tollSystem: 'Test Turnpike', fares: [{ id: 'a', convertedPrice: { currency: 'USD', value: 12.4 } }] },
          ],
        },
      ],
    },
  ],
};

test('reads a HERE answer: miles, states, tolls once, restriction in feet', () => {
  const [r] = readRoutes(HERE);
  assert.equal(Math.round(r.miles), 780);
  assert.equal(r.driveMinutes, 720);
  assert.deepEqual(r.states.map((s) => s.state), ['TX', 'LA', 'GA']);
  assert.equal(r.tolls.length, 1);
  assert.deepEqual([r.tolls[0].low, r.tolls[0].high, r.tolls[0].driveMinute], [12.4, 25.1, 180]);
  assert.equal(r.notices[0].critical, true);
  assert.match(r.notices[0].text, /height limit 12 ft 6 in on I-20/);
});

const place = (lat: number, lon: number): FoundPlace => ({ label: 'x', lat, lon, precision: 'address' });

test('trip: route on the clock, with breaks, tolls and unknown weather', () => {
  const [route] = readRoutes(HERE);
  const trip = buildTrip({ labels: ['Pickup', 'Delivery'], places: [place(...LINE[0]), place(...LINE[3])], hasDeadhead: false, route, typedMiles: null, mph: 0, pickupAt: 0, departAt: 2 * HOUR, hours: UNKNOWN })!;
  assert.equal(trip.arriveAt, (2 + 12 + 0.5 + 10) * HOUR);
  const rows = tripRows(trip, route, [], []);
  assert.equal(rows[0].title, 'Pickup');
  assert.equal(rows[rows.length - 1].title, 'Delivery');
  assert.ok(rows.some((r) => r.kind === 'toll' && /\$12\.40 to \$25\.10/.test(r.lines[0])));
  assert.equal(rows.filter((r) => r.kind === 'rest').length, 2);
  assert.ok(rows.every((r) => r.kind !== 'area' || /not available/.test(r.lines[0])));
});

test('trip without a route: only from typed miles, otherwise nothing', () => {
  const input = { labels: ['Pickup', 'Delivery'], places: [place(...LINE[0]), place(...LINE[3])], hasDeadhead: false, route: null, mph: 50, pickupAt: 0, departAt: 0, hours: UNKNOWN };
  assert.equal(buildTrip({ ...input, typedMiles: null }), null);
  const trip = buildTrip({ ...input, typedMiles: 400 })!;
  assert.equal(trip.isRoute, false);
  assert.equal(trip.loadedMinutes, 480);
  assert.equal(trip.spots.length, 2);
  // Driving through a town is not a stop: no working time is added there.
  const three = { ...input, labels: ['Pickup', 'Jackson, MS', 'Delivery'], places: [place(...LINE[0]), place(...LINE[2]), place(...LINE[3])], typedMiles: 400 };
  assert.equal(buildTrip({ ...three, passing: ['Jackson, MS'] })!.arriveAt, 8 * HOUR);
  assert.equal(buildTrip(three)!.arriveAt, 10 * HOUR);
});

test('weather: forecast hour, wind text, risks stay "possible"', () => {
  const period = { startTime: '2026-12-14T08:00:00-06:00', endTime: '2026-12-14T09:00:00-06:00', temperature: 30, temperatureUnit: 'F', windSpeed: '10 to 15 mph', shortForecast: 'Light Rain' };
  assert.equal(periodAt([period], Date.parse('2026-12-14T14:30:00Z')), period);
  assert.equal(periodAt([period], Date.parse('2026-12-24T14:30:00Z')), null);
  assert.equal(windFromText('10 to 15 mph'), 15);
  const risks = estimateRisks({ startsAt: '', tempF: 30, windMph: 42, rainChance: 60, text: 'Light Rain' });
  assert.deepEqual(risks.map((r) => r.label), ['Possible black ice', 'Strong wind']);
  assert.match(risks[0].why, /not confirmed/);
  assert.deepEqual(estimateRisks({ startsAt: '', tempF: 60, windMph: 8, rainChance: 0, text: 'Sunny' }), []);
  assert.deepEqual(estimateRisks(null), []);
  assert.equal(alertCovers({ event: '', severity: '', headline: '', starts: '2026-12-14T00:00:00Z', ends: '2026-12-14T06:00:00Z' }, Date.parse('2026-12-14T12:00:00Z')), false);
});

test('state road reports: only near the route, clear roads left out', () => {
  const near = { ID: 1, RoadwayName: 'I-20', Description: 'Crash', Latitude: 33, Longitude: -90, EventType: 'accidentsAndIncidents' };
  const line: LatLon[] = [[33, -97], [33, -84]];
  assert.equal(readEvents([near, { ...near, ID: 2, Latitude: 35 }], 'Test 511', line, 1).length, 1);
  const road = { Id: 1, EncodedPolyline: ['_p~iF~ps|U'], RoadwayName: 'I-80', LocationDescription: 'A to B' }; // 38.5, -120.2
  const there: LatLon[] = [[38.5, -121], [38.5, -119]];
  assert.equal(readWinter([{ ...road, 'Overall Status': 'Dry' }], 'T', there, 1).length, 0);
  assert.match(readWinter([{ ...road, 'Overall Status': 'Icy patches' }], 'T', there, 1)[0].text, /Icy patches/);
});

test('"City, ST" is read, anything else is not guessed', () => {
  assert.deepEqual(cityState('Fort Worth, TX'), { city: 'Fort Worth', state: 'TX' });
  assert.deepEqual(cityState('Dallas TX 75201'), { city: 'Dallas', state: 'TX' });
  assert.equal(cityState('somewhere on I-20 near the big sign'), null);
});
