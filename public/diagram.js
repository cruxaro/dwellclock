import { frameProjection } from './geometry.js';

const ns = 'http://www.w3.org/2000/svg';
function item(tag, attributes = {}, text) {
  const el = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  if (text) el.textContent = text;
  return el;
}

export function drawRoute(group, plan, selected) {
  const pattern = [...new Map(group.trips.map(trip => [trip.pattern.id, trip.pattern])).values()];
  const stops = [...new Map([...plan.values()].map(row => [row.stop.id, row.stop])).values()];
  const toScreen = frameProjection(pattern.flatMap(row => row.points), stops);
  const svg = item('svg', { viewBox: '0 0 960 470', role: 'img', 'aria-labelledby': 'diagram-title diagram-summary' });
  svg.append(item('title', { id: 'diagram-title' }, 'Route ' + group.route.name + ' diagram'),
    item('desc', { id: 'diagram-summary' }, 'Stop positions and vehicle markers. The adjacent list records vehicle provenance.'));
  const defs = item('defs');
  const grid = item('pattern', { id: 'grid', width: 32, height: 32, patternUnits: 'userSpaceOnUse' });
  grid.append(item('path', { d: 'M32 0H0V32', class: 'grid' }));
  defs.append(grid);
  svg.append(defs, item('rect', { width: 960, height: 470, fill: 'url(#grid)' }));
  svg.append(item('path', { d: 'M49 85V38l-9 14m9-14l9 14', class: 'north-line' }));
  svg.append(item('text', { x: 49, y: 110, class: 'map-north' }, 'N'));
  for (const row of pattern) {
    const points = row.points.map(point => {
      const { x, y } = toScreen(point);
      return x.toFixed(2) + ',' + y.toFixed(2);
    }).join(' ');
    svg.append(item('polyline', { points, class: 'track-shadow' }), item('polyline', { points, class: 'track' }));
  }
  for (const [i, stop] of stops.entries()) {
    const { x, y } = toScreen(stop);
    const chosen = selected.stop.id === stop.id;
    const mark = item('circle', { cx: x, cy: y, r: chosen ? 13 : 7, class: chosen ? 'station checkpoint' : 'station' });
    mark.append(item('title', {}, stop.name));
    svg.append(mark);
    if (chosen || stops.length <= 8 || i === 0 || i === stops.length - 1) {
      const labelY = y + (i % 2 && !chosen ? -23 : 35);
      svg.append(item('text', { x: Math.max(85, Math.min(875, x)), y: labelY,
        class: chosen ? 'label selected' : 'label' }, stop.name.length > 25 ? stop.name.slice(0, 23) + '…' : stop.name));
    }
  }
  const markers = item('g', { id: 'vehicle-markers' });
  svg.append(markers);
  return {
    svg,
    update(positions) {
      const found = [];
      for (const position of positions.slice(0, 120)) {
        const { x, y } = toScreen(position);
        if (x < 8 || x > 952 || y < 8 || y > 462) continue;
        const group = item('g', { transform: 'translate(' + x + ' ' + y + ')',
          'data-vehicle': position.vehicle, class: 'bus ' + position.provenance });
        group.append(item('title', {}, position.vehicle + ' · ' + position.provenance));
        if (position.provenance === 'observed') group.append(item('circle', { r: 11 }));
        else group.append(item('path', { d: 'M0 -13 13 0 0 13 -13 0Z' }));
        group.append(item('text', { x: 0, y: -17 }, position.vehicle.length > 15 ?
          position.vehicle.slice(0, 12) + '…' : position.vehicle));
        found.push(group);
      }
      markers.replaceChildren(...found);
      return found.length;
    },
  };
}
