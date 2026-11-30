// Outils des scripts de vraies routes mesurées (tools/routes/montreal.mjs ; tremblant.mjs a encore les siens) : plan local,
// itinéraires OSRM, ponts d'OpenStreetMap, géométrie des lignes, écriture compacte des séries.

export const UA = { 'User-Agent': 'route-data-builder/1.0' };

export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Plan local centré sur (lat0, lon0) : x vers l'est, z vers le sud, en m. */
export function localFrame(lat0, lon0) {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  return {
    /** [lon, lat] → [x, z] */
    toLocal: ([lon, lat]) => [(lon - lon0) * kx, -(lat - lat0) * ky],
    /** [x, z] → [lat, lon] */
    toLatLon: ([x, z]) => [lat0 - z / ky, lon0 + x / kx],
  };
}

export function resample(pts, step) {
  const out = [pts[0]];
  let rest = step;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    let len = d(a, b);
    while (len >= rest) {
      const t = rest / len;
      a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out.push(a);
      len -= rest;
      rest = step;
    }
    rest -= len;
  }
  const last = pts[pts.length - 1];
  if (d(out[out.length - 1], last) > step / 4) out.push(last);
  else out[out.length - 1] = last;
  return out;
}

/** Retire les allers-retours exacts du routeur (la trace revient sur ses pas à moins de 3 m). */
export function unspur(pts) {
  const out = pts.slice();
  for (let i = 1; i < out.length - 1; i++) {
    let k = 0;
    while (i - k - 1 >= 0 && i + k + 1 < out.length && d(out[i - k - 1], out[i + k + 1]) < 3) k++;
    if (k >= 3) {
      out.splice(i - k + 1, 2 * k);
      i = Math.max(0, i - k - 1);
    }
  }
  return out;
}

/** Douglas-Peucker : garde les points qui s'écartent de plus de `tol` m de la corde. */
export function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, az] = pts[i];
    const [bx, bz] = pts[j];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    let worst = 0;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const off = Math.abs((bx - ax) * (az - pts[k][1]) - (ax - pts[k][0]) * (bz - az)) / len;
      if (off > worst) [worst, at] = [off, k];
    }
    if (worst > tol) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return pts.filter((_, k) => keep[k]);
}

/** Distance du point p au segment [a, b]. */
export function segDist(p, a, b) {
  const ex = b[0] - a[0];
  const ez = b[1] - a[1];
  const len2 = ex * ex + ez * ez;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / len2)) : 0;
  return Math.hypot(a[0] + ex * t - p[0], a[1] + ez * t - p[1]);
}

/**
 * Itinéraire OSRM (routing.openstreetmap.de) par les points `via` ([lat, lon] et, s'il le faut, le cap de passage en
 * degrés, 0 au nord).
 */
export async function osrm(via, profile = 'car') {
  const bearings = via.map((p) => (p[2] === undefined ? '' : `${Math.round(p[2])},60`)).join(';');
  const url = `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${via.map(([a, o]) => `${o},${a}`).join(';')}?overview=full&geometries=geojson&steps=true&bearings=${bearings}`;
  for (let tries = 0; ; tries++) {
    try {
      const json = await (await fetch(url, { headers: UA })).json();
      if (json.code !== 'Ok') throw new Error(`OSRM : ${json.code} ${json.message ?? ''}`);
      return json.routes[0];
    } catch (err) {
      if (tries >= 4) throw err;
      await wait(3000 * (tries + 1));
    }
  }
}

/** Noms des rues d'un itinéraire OSRM, dans l'ordre, avec leur longueur : [nom, m][]. */
export function streetNames(route) {
  const names = [];
  for (const leg of route.legs) {
    for (const s of leg.steps) {
      const label = `${s.name || '?'}${s.ref ? ` (${s.ref})` : ''}`;
      if (names.length && names[names.length - 1][0] === label) names[names.length - 1][1] += s.distance;
      else names.push([label, s.distance]);
    }
  }
  return names;
}

/** Ponts routiers d'OpenStreetMap dans la boîte (sud, ouest, nord, est), en coordonnées locales. */
export async function bridges(box, toLocal) {
  const q = `[out:json][timeout:60];way["bridge"]["bridge"!="no"]["highway"](${box.join(',')});out geom;`;
  for (let tries = 0; ; tries++) {
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(q)}` });
      const json = await res.json();
      return json.elements.filter((w) => w.geometry?.length >= 2).map((w) => w.geometry.map((g) => toLocal([g.lon, g.lat])));
    } catch (err) {
      if (tries >= 4) throw err;
      await wait(5000 * (tries + 1));
    }
  }
}

/**
 * Sur un pont, le modèle de terrain (sol nu) donne le fond de la vallée : l'altitude va en ligne droite d'une culée à
 * l'autre. Modifie `alts` ; rend le nombre de points corrigés.
 */
export function bridgeAltitudes(altPts, alts, spans) {
  const onBridge = altPts.map((p) => spans.some((w) => w.some((q, k) => k > 0 && segDist(p, w[k - 1], q) < 6)));
  let bridged = 0;
  for (let i = 0; i < alts.length; i++) {
    if (!onBridge[i]) continue;
    let j = i;
    while (j < alts.length && onBridge[j]) j++;
    const a = Math.max(0, i - 1);
    const b = Math.min(alts.length - 1, j);
    for (let k = i; k < j; k++) alts[k] = alts[a] + ((alts[b] - alts[a]) * (k - a)) / Math.max(1, b - a);
    bridged += j - i;
    i = j;
  }
  return bridged;
}

/** Au demi-mètre près, en écarts d'un point au suivant (voir `undelta`, alpe-dhuez-data.ts). */
export const deltas = (values) => {
  let prev = 0;
  return values.map((v) => {
    const q = Math.round(v * 2);
    const dv = q - prev;
    prev = q;
    return dv;
  });
};

/** Une série sur plusieurs lignes, 40 valeurs par ligne. */
export const wrap = (arr) => arr.join(',').replace(/((?:[^,]*,){40})/g, '$1\n    ');
