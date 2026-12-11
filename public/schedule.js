import { coordinates, csv, fileLimit, key, need, unsigned } from './files.js';

export const requiredTables = ['agency.txt', 'routes.txt', 'stops.txt', 'trips.txt', 'stop_times.txt'];
export const tableNames = [...requiredTables, 'shapes.txt', 'calendar.txt', 'calendar_dates.txt'];
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function isoDate(text) {
  need(/^20\d{2}-\d{2}-\d{2}$/.test(text ?? ''), 'Choose a service date from 2000 through 2099.');
  const utc = Date.parse(text + 'T00:00:00Z');
  need(Number.isFinite(utc) && new Date(utc).toISOString().slice(0, 10) === text, 'Invalid service date.');
  return utc;
}

function gtfsDate(text) {
  need(/^20\d{6}$/.test(text ?? ''), 'Calendar dates must use YYYYMMDD from 2000 through 2099.');
  return isoDate(text.slice(0, 4) + '-' + text.slice(4, 6) + '-' + text.slice(6, 8));
}

export function serviceOrigin(date, zone) {
  const target = isoDate(date) + 43_200_000;
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: 'numeric',
      day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
  } catch { throw new Error('Agency time zone is invalid.'); }
  let found = target;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = Object.fromEntries(formatter.formatToParts(found).filter(part => part.type !== 'literal')
      .map(part => [part.type, Number(part.value)]));
    const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    if (local === target) return found / 1000 - 43_200;
    found += target - local;
  }
  throw new Error('Agency local noon cannot be resolved for this date.');
}

export function clock(value) {
  const seconds = Math.floor(value);
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

export function serviceTime(value) {
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(value);
  need(match && Number(match[1]) < 48, 'Stop times must use H:MM:SS before 48:00:00.');
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function index(rows, name, convert) {
  const result = new Map();
  for (const row of rows) {
    const id = key(row[name], name);
    need(!result.has(id), 'Duplicate ' + name + ' ' + id + '.');
    result.set(id, convert(row, id));
  }
  return result;
}

function schedules(files, date) {
  const day = isoDate(date);
  const weekday = weekdays[new Date(day).getUTCDay()];
  const known = new Set(), active = new Set();
  if (files.has('calendar.txt')) {
    const rows = csv(files.get('calendar.txt'), 'calendar.txt', ['service_id', 'start_date', 'end_date', ...weekdays]);
    for (const entry of rows) {
      const id = key(entry.service_id, 'service_id');
      need(!known.has(id), 'Duplicate calendar service ' + id + '.');
      known.add(id);
      const start = gtfsDate(entry.start_date), end = gtfsDate(entry.end_date);
      need(start <= end && weekdays.every(name => ['0', '1'].includes(entry[name])), 'Invalid weekly calendar.');
      if (day >= start && day <= end && entry[weekday] === '1') active.add(id);
    }
  }
  if (files.has('calendar_dates.txt')) {
    const exceptions = new Set();
    const rows = csv(files.get('calendar_dates.txt'), 'calendar_dates.txt', ['service_id', 'date', 'exception_type']);
    for (const entry of rows) {
      const id = key(entry.service_id, 'service_id');
      const when = gtfsDate(entry.date);
      const entryKey = id + '\0' + when;
      need(!exceptions.has(entryKey) && ['1', '2'].includes(entry.exception_type), 'Invalid or duplicate calendar exception.');
      exceptions.add(entryKey);
      known.add(id);
      if (when !== day) continue;
      if (entry.exception_type === '1') active.add(id);
      else active.delete(id);
    }
  }
  return { known, active };
}

export function readSchedule(files, date) {
  need(!files.has('frequencies.txt'), 'Frequency-based service is outside this timetable format. Provide a fixed-trip subset.');
  let bytes = 0;
  for (const source of files.values()) bytes += new TextEncoder().encode(source).length;
  need(bytes <= fileLimit, 'Schedule tables together can contain up to 6 MB.');
  for (const table of requiredTables) need(files.has(table), 'Select ' + table + ' with the schedule tables.');
  need(files.has('calendar.txt') || files.has('calendar_dates.txt'), 'Select calendar.txt or calendar_dates.txt.');
  const read = (name, required, cap) => csv(files.get(name), name, required, cap);
  const agencies = read('agency.txt', ['agency_timezone'], 50);
  const zones = new Set(agencies.map(row => key(row.agency_timezone, 'agency time zone')));
  need(zones.size === 1, 'The schedule must use one agency time zone.');
  const [zone] = zones;
  const origin = serviceOrigin(date, zone);
  const { active, known } = schedules(files, date);
  const routes = index(read('routes.txt', ['route_id'], 300), 'route_id', (row, id) =>
    ({ id, name: row.route_short_name || row.route_long_name || id }));
  const stops = index(read('stops.txt', ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'], 2500), 'stop_id', (row, id) =>
    ({ id, name: row.stop_name || id, ...coordinates(row.stop_lat, row.stop_lon, 'stop ' + id) }));
  const shapes = new Map();
  if (files.has('shapes.txt')) {
    const shapeRows = read('shapes.txt', ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence'], 16000);
    for (const row of shapeRows) {
      const id = key(row.shape_id, 'shape_id');
      if (!shapes.has(id)) shapes.set(id, []);
      shapes.get(id).push({ ...coordinates(row.shape_pt_lat, row.shape_pt_lon, 'shape ' + id),
        sequence: unsigned(row.shape_pt_sequence, 1_000_000, 'shape point sequence') });
    }
    for (const [id, points] of shapes) {
      points.sort((a, b) => a.sequence - b.sequence);
      need(points.length >= 2 && points.length <= 1500 &&
        points.every((point, i) => !i || point.sequence !== points[i - 1].sequence), 'Invalid shape ' + id + ' point sequence.');
    }
  }
  const allTrips = index(read('trips.txt', ['route_id', 'service_id', 'trip_id', 'direction_id'], 4000), 'trip_id', (row, id) => {
    need(routes.has(row.route_id) && known.has(row.service_id) && ['0', '1'].includes(row.direction_id),
      'Trip ' + id + ' needs a known route, service and 0/1 direction.');
    return { id, route: row.route_id, direction: row.direction_id, active: active.has(row.service_id),
      shape: row.shape_id || null, headsign: row.trip_headsign || '', stops: [] };
  });
  for (const row of read('stop_times.txt', ['trip_id', 'stop_id', 'stop_sequence', 'arrival_time', 'departure_time'])) {
    const trip = allTrips.get(row.trip_id);
    need(trip, 'Stop time references an unknown trip.');
    if (!trip.active) continue;
    need(stops.has(row.stop_id) && trip.stops.length < 150, 'Unknown stop or more than 150 stops on ' + trip.id + '.');
    trip.stops.push({ stop: stops.get(row.stop_id), sequence: unsigned(row.stop_sequence, 1_000_000, 'stop sequence'),
      arrival: serviceTime(row.arrival_time), depart: serviceTime(row.departure_time) });
  }
  const trips = new Map();
  const patterns = new Map();
  const byGroup = new Map();
  for (const trip of allTrips.values()) {
    if (!trip.active) continue;
    trip.stops.sort((a, b) => a.sequence - b.sequence);
    need(trip.stops.length >= 2, 'Active trip ' + trip.id + ' needs at least two timed stops.');
    const occurrences = new Map();
    for (const [i, entry] of trip.stops.entries()) {
      need(entry.arrival <= entry.depart && (!i || (entry.sequence > trip.stops[i - 1].sequence &&
        entry.arrival >= trip.stops[i - 1].depart)), 'Trip ' + trip.id + ' has an invalid stop order or timetable.');
      entry.occurrence = (occurrences.get(entry.stop.id) ?? 0) + 1;
      occurrences.set(entry.stop.id, entry.occurrence);
      entry.checkpoint = JSON.stringify([entry.stop.id, entry.occurrence]);
    }
    trip.start = trip.stops[0].arrival;
    trip.end = trip.stops.at(-1).depart;
    const pattern = trip.shape ? 'shape:' + trip.shape : 'stops:' + JSON.stringify(trip.stops.map(row => row.stop.id));
    if (!patterns.has(pattern)) {
      const points = trip.shape ? shapes.get(trip.shape) : trip.stops.map(row => row.stop);
      need(points, 'Trip ' + trip.id + ' references an unavailable shape.');
      patterns.set(pattern, { id: pattern, points, source: trip.shape ? 'GTFS shape' : 'Stop sequence' });
    }
    trip.pattern = patterns.get(pattern);
    trips.set(trip.id, trip);
    const groupKey = JSON.stringify([trip.route, trip.direction]);
    if (!byGroup.has(groupKey)) byGroup.set(groupKey, { id: groupKey, route: routes.get(trip.route),
      direction: trip.direction, headsign: trip.headsign, trips: [] });
    byGroup.get(groupKey).trips.push(trip);
  }
  need(trips.size > 0, 'No scheduled trips are active on this service date.');
  const groups = [...byGroup.values()].sort((a, b) => a.route.name.localeCompare(b.route.name) || a.direction.localeCompare(b.direction));
  return { date, zone, origin, trips, allTrips, groups };
}
