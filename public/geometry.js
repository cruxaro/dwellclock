import { need } from './files.js';

const latScale = 111_195;
const distanceLimit = 100;
const ambiguityTolerance = 12;
const ambiguityDistance = 65;

export function buildShape(points) {
  const origin = points[0];
  const lonScale = Math.cos(origin.lat * Math.PI / 180) * latScale;
  const xy = point => ({ x: (point.lon - origin.lon) * lonScale, y: (point.lat - origin.lat) * latScale });
  let total = 0;
  const segments = [];
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    need(Math.abs(q.lon - origin.lon) <= 3 && Math.abs(q.lat - origin.lat) <= 3,
      'A local shape must span at most 3 degrees from its first point and cannot cross the dateline.');
    const start = xy(p), end = xy(q);
    const dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    segments.push({ p, q, start, dx, dy, length, at: total });
    total += length;
  }
  need(total > 0, 'A shape needs at least two distinct positions.');
  return { points, segments, total, xy };
}

export function project(shape, reading) {
  const point = shape.xy(reading);
  const near = [];
  let best;
  for (const segment of shape.segments) {
    const x = point.x - segment.start.x, y = point.y - segment.start.y;
    const fraction = Math.max(0, Math.min(1, (x * segment.dx + y * segment.dy) / (segment.length ** 2)));
    const distance = Math.hypot(x - fraction * segment.dx, y - fraction * segment.dy);
    if (distance > distanceLimit) continue;
    const offset = segment.at + segment.length * fraction;
    near.push({ distance, offset });
    if (!best || distance < best.distance) best = near.at(-1);
  }
  if (!best) return { status: 'off-route' };
  if (near.some(candidate => candidate.distance <= best.distance + ambiguityTolerance &&
      Math.abs(candidate.offset - best.offset) > ambiguityDistance)) return { status: 'ambiguous' };
  return { status: 'matched', ...best };
}

export function positionAt(shape, offset) {
  const segment = shape.segments.find(row => offset <= row.at + row.length) ?? shape.segments.at(-1);
  const fraction = (offset - segment.at) / segment.length;
  return { lat: segment.p.lat + (segment.q.lat - segment.p.lat) * fraction,
    lon: segment.p.lon + (segment.q.lon - segment.p.lon) * fraction };
}

export function frameProjection(points, observations, width = 960, height = 470) {
  const first = points[0] ?? observations[0];
  const scaleLon = Math.cos(first.lat * Math.PI / 180);
  const all = [...points, ...observations];
  const bounds = all.reduce((value, point) => ({
    minX: Math.min(value.minX, (point.lon - first.lon) * scaleLon),
    maxX: Math.max(value.maxX, (point.lon - first.lon) * scaleLon),
    minY: Math.min(value.minY, point.lat - first.lat), maxY: Math.max(value.maxY, point.lat - first.lat),
  }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  const xSpan = Math.max(.00005, bounds.maxX - bounds.minX), ySpan = Math.max(.00005, bounds.maxY - bounds.minY);
  const scale = Math.min((width - 165) / xSpan, (height - 132) / ySpan);
  return point => ({
    x: width / 2 + ((point.lon - first.lon) * scaleLon - (bounds.maxX + bounds.minX) / 2) * scale,
    y: height / 2 - (point.lat - first.lat - (bounds.maxY + bounds.minY) / 2) * scale,
  });
}
