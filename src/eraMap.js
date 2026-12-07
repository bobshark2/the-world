// The map of an earlier world: unions drawn as one country, and countries divided in two along a line.
// Pure geometry on GeoJSON (lon, lat), so it can be tested without a browser.
import { merge } from 'topojson-client';
import { geoArea } from 'd3-geo';

/**
 * Hand-drawn dividing lines, west/north side first. Each starts and ends outside the country, so it
 * crosses the coast or border twice. `islandLon`: islands east of it go with the divided part.
 */
export const DIVIDE_LINES = {
  // The inner-German border, from the Bay of Lübeck to the Czechoslovak border.
  DDR: {
    from: 'DEU', centre: [12.4, 52.3], islandLon: 12.5,
    line: [[10.95, 54.2], [10.9, 54.05], [10.88, 53.95], [10.75, 53.7], [10.6, 53.4], [11.6, 53.05], [10.95, 52.6], [11.0, 52.2],
      [10.6, 51.8], [10.2, 51.4], [9.95, 51.0], [10.1, 50.6], [10.6, 50.35], [11.3, 50.4], [11.9, 50.4], [12.15, 50.2], [12.5, 49.9]],
  },
  // North and South Yemen, from the Bab-el-Mandeb up into the desert.
  YMD: {
    from: 'YEM', centre: [48.3, 15.2], islandLon: 47,
    line: [[43.3, 12.55], [43.6, 12.75], [44.1, 13.3], [44.6, 13.7], [45.2, 14.0], [45.6, 14.6], [46.2, 15.4], [47.5, 17.0], [48.2, 18.5], [48.5, 20.5]],
  },
};

const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/** Where segments p1-p2 and q1-q2 cross: [t along p, point] or null. */
function cross(p1, p2, q1, q2) {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], ex = q2[0] - q1[0], ey = q2[1] - q1[1];
  const den = dx * ey - dy * ex;
  if (!den) return null;
  const t = ((q1[0] - p1[0]) * ey - (q1[1] - p1[1]) * ex) / den;
  const u = ((q1[0] - p1[0]) * dy - (q1[1] - p1[1]) * dx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [t, [p1[0] + dx * t, p1[1] + dy * t]];
}

/** Planar point-in-ring (fine for a country-sized ring away from the poles and the date line). */
function inRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Cut a ring in two along a polyline that enters and leaves it. Returns [the side holding `centre`, the other side],
 * each a closed ring wound like the original, and the line between them; or null if the line doesn't cross the ring twice.
 */
export function splitRing(ring, line, centre) {
  const hits = []; // { s: position along the line, e: ring edge, pt }
  for (let s = 0; s < line.length - 1; s++) {
    for (let e = 0; e < ring.length - 1; e++) {
      const x = cross(line[s], line[s + 1], ring[e], ring[e + 1]);
      if (x) hits.push({ s: s + x[0], e, pt: x[1] });
    }
  }
  if (hits.length < 2) return null;
  hits.sort((a, b) => a.s - b.s);
  const a = hits[0], b = hits[hits.length - 1];
  // The line between the two crossings.
  const inner = [a.pt];
  for (let s = Math.floor(a.s) + 1; s <= Math.floor(b.s); s++) inner.push(line[s]);
  inner.push(b.pt);
  const n = ring.length - 1; // the last point repeats the first
  const walk = (from, to) => { // ring points after edge `from` up to and including the start of edge `to`
    const out = [];
    for (let i = (from + 1) % n; ; i = (i + 1) % n) { out.push(ring[i]); if (i === to) break; }
    return out;
  };
  // Side 1: along the ring from a to b, then back along the line. Side 2: from b round to a, then along the line.
  const side1 = [a.pt, ...walk(a.e, b.e), ...inner.slice().reverse()];
  const side2 = [b.pt, ...walk(b.e, a.e), ...inner];
  for (const r of [side1, side2]) r.push(r[0]);
  return inRing(centre, side1) ? [side1, side2, inner] : [side2, side1, inner];
}

const fixWinding = (f) => { // d3 wants small polygons wound one way; flip if a ring came out inside-out
  if (geoArea(f) > 2 * Math.PI) for (const p of polysOf(f.geometry)) for (const r of p) r.reverse();
  return f;
};

/**
 * Divide a country's feature. Returns { part, rest, cut }: the divided-off country and what is left, as features,
 * and the dividing line (a list of points).
 * The largest polygon is cut along the line; islands go by longitude.
 */
export function divideFeature(feature, spec, name = '') {
  const polys = polysOf(feature.geometry);
  let main = 0;
  polys.forEach((p, i) => { if (p[0].length > polys[main][0].length) main = i; });
  const part = [], rest = [];
  let line = [];
  polys.forEach((p, i) => {
    if (i === main) {
      const cut = splitRing(p[0], spec.line, spec.centre);
      if (!cut) { rest.push(p); return; }
      part.push([cut[0]]);
      line = cut[2];
      rest.push([cut[1]]);
    } else {
      (p[0][0][0] > spec.islandLon ? part : rest).push(p);
    }
  });
  const make = (coords, props) => fixWinding({ type: 'Feature', properties: props, geometry: { type: 'MultiPolygon', coordinates: coords } });
  return { part: make(part, { name }), rest: make(rest, feature.properties), cut: line };
}

/** One feature for a union of countries: their topology geometries merged, inner borders gone. */
export function unionFeature(topology, geometries, props) {
  return { type: 'Feature', properties: props, geometry: merge(topology, geometries) };
}
