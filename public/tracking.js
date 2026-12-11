import { coordinates, csv, key, need, unsigned } from './files.js';
import { buildShape, positionAt, project } from './geometry.js';

export const maxInterval = 120;
const maxChecks = 6_000_000;

function same(left, right) {
  return left.tripId === right.tripId && left.lat === right.lat && left.lon === right.lon &&
    left.sequence === right.sequence && left.event === right.event;
}

function withinTripWindow(reading, trip) {
  return reading.time >= 0 && reading.time < 172800 && reading.time >= trip.start - 3600 && reading.time <= trip.end + 7200;
}

export function recordings(schedule, input) {
  const shapes = new Map();
  for (const trip of schedule.trips.values()) {
    if (!shapes.has(trip.pattern.id)) shapes.set(trip.pattern.id, buildShape(trip.pattern.points));
  }
  const rows = csv(input, 'Vehicle recording', ['vehicle_id', 'trip_id', 'timestamp', 'latitude', 'longitude'], 24000);
  const byVehicle = new Map();
  const received = new Map();
  const contestedDepartures = new Map();
  const quality = { rows: rows.length, observations: 0, duplicates: 0, conflicts: 0, reordered: 0, unknownTrips: 0,
    inactiveTrips: 0, outsideTrip: 0, offRoute: 0, ambiguous: 0, sparse: 0, discontinuities: 0, unmappedDeparture: 0 };
  function rememberContestedDeparture(reading) {
    if (reading?.event !== 'departure') return;
    const trip = schedule.trips.get(reading.tripId);
    if (!trip || !withinTripWindow(reading, trip) || !trip.stops.some(stop => stop.sequence === reading.sequence)) return;
    if (!contestedDepartures.has(trip.id)) contestedDepartures.set(trip.id, new Set());
    contestedDepartures.get(trip.id).add(reading.sequence);
  }
  for (const row of rows) {
    const vehicle = key(row.vehicle_id, 'vehicle_id');
    const tripId = key(row.trip_id, 'recorded trip_id');
    const time = unsigned(row.timestamp, 4_200_000_000, 'recorded Unix seconds') - schedule.origin;
    const event = row.event || '';
    need(event === '' || event === 'departure', 'Recording events must be blank or departure.');
    const sequence = row.stop_sequence ? unsigned(row.stop_sequence, 1_000_000, 'recorded stop sequence') : null;
    need(!event || sequence !== null, 'A recorded departure requires stop_sequence.');
    const reading = { vehicle, tripId, time, event, sequence, ...coordinates(row.latitude, row.longitude, 'vehicle') };
    if (received.has(vehicle) && time < received.get(vehicle)) quality.reordered++;
    received.set(vehicle, time);
    if (!byVehicle.has(vehicle)) {
      need(byVehicle.size < 600, 'A recording can contain at most 600 vehicles.');
      byVehicle.set(vehicle, new Map());
    }
    const times = byVehicle.get(vehicle);
    if (times.has(time)) {
      const first = times.get(time);
      if (first && same(first, reading)) quality.duplicates++;
      else {
        rememberContestedDeparture(reading);
        if (first) {
          rememberContestedDeparture(first);
          times.set(time, null);
          quality.conflicts++;
        }
      }
    } else times.set(time, reading);
  }
  const tracks = [];
  let checks = 0;
  for (const samples of byVehicle.values()) {
    let current;
    let breakBefore = false;
    for (const [, reading] of [...samples].sort((a, b) => a[0] - b[0])) {
      if (!reading) { breakBefore = true; continue; }
      const trip = schedule.trips.get(reading.tripId);
      if (!trip) {
        if (schedule.allTrips.has(reading.tripId)) quality.inactiveTrips++;
        else quality.unknownTrips++;
        breakBefore = true;
        continue;
      }
      if (!withinTripWindow(reading, trip)) {
        quality.outsideTrip++;
        breakBefore = true;
        continue;
      }
      if (breakBefore || current?.trip !== trip) {
        current = { trip, vehicle: reading.vehicle, readings: [] };
        tracks.push(current);
        breakBefore = false;
      }
      const shape = shapes.get(trip.pattern.id);
      checks += shape.segments.length;
      need(checks <= maxChecks, 'Recording exceeded the shape projection budget. Use fewer observations or shape points.');
      reading.match = project(shape, reading);
      if (reading.match.status === 'off-route') quality.offRoute++;
      if (reading.match.status === 'ambiguous') quality.ambiguous++;
      quality.observations++;
      if (reading.event && !trip.stops.some(stop => stop.sequence === reading.sequence)) {
        reading.event = '';
        quality.unmappedDeparture++;
      }
      const previous = current.readings.at(-1);
      if (previous) {
        const duration = reading.time - previous.time;
        const offset = reading.match.offset - previous.match.offset;
        reading.bridge = duration <= maxInterval && offset >= 0 && offset / duration <= 42;
        if (duration > maxInterval) quality.sparse++;
        else if (!reading.bridge) quality.discontinuities++;
      }
      current.readings.push(reading);
    }
  }
  const groups = new Map(schedule.groups.map(group => [group.id, []]));
  const trips = new Map();
  for (const track of tracks) {
    const group = groups.get(JSON.stringify([track.trip.route, track.trip.direction]));
    group.push(track);
    if (!trips.has(track.trip.id)) trips.set(track.trip.id, []);
    trips.get(track.trip.id).push(track);
    need(group.length <= 1400, 'A route direction can contain at most 1,400 recorded trip segments.');
  }
  return { tracks, groups, trips, shapes, quality, contestedDepartures };
}

function lowerBound(readings, target) {
  let lo = 0, hi = readings.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (readings[mid].time < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function positionsAt(recording, groupId, time) {
  const output = [];
  for (const track of recording.groups.get(groupId) ?? []) {
    const readings = track.readings;
    if (time < readings[0].time || time > readings.at(-1).time) continue;
    const i = lowerBound(readings, time);
    const right = readings[i];
    if (time === right.time) {
      output.push({ ...right, vehicle: track.vehicle, tripId: track.trip.id, provenance: 'observed' });
    } else if (right.bridge) {
      const left = readings[i - 1];
      const offset = left.match.offset + (right.match.offset - left.match.offset) * ((time - left.time) / (right.time - left.time));
      const point = positionAt(recording.shapes.get(track.trip.pattern.id), offset);
      output.push({ ...point, vehicle: track.vehicle, tripId: track.trip.id, time,
        left: left.time, right: right.time, provenance: 'interpolated' });
    }
  }
  return output.sort((a, b) => a.vehicle.localeCompare(b.vehicle));
}
