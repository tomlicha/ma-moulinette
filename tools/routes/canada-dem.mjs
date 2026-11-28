// Relief du Canada, lu dans les modèles de Ressources naturelles Canada (Licence du gouvernement ouvert – Canada) :
// HRDEM (LiDAR, maille de 1 m) et MRDEM (maille de 30 m), modèles numériques de terrain (sol nu), en COG sur
// canelevation-dem.s3.ca-central-1.amazonaws.com. Utilisé par tools/routes/tremblant*.mjs.
//
// Il faut le paquet `geotiff` (lecture des COG par morceaux) : `npm i --no-save geotiff` avant de lancer les scripts.
import { fromUrl } from 'geotiff';

const BASE = 'https://canelevation-dem.s3.ca-central-1.amazonaws.com';
/** Mosaïque LiDAR du sud du Québec (tuile 9_2 de la grille HRDEM, 500 km de côté). */
export const HRDEM_1M = `${BASE}/hrdem-mosaic-1m/9_2-mosaic-1m-dtm.tif`;
export const MRDEM_30M = `${BASE}/mrdem-30/mrdem-30-dtm.tif`;

/**
 * EPSG:3979, NAD83(CSRS) / Canada Atlas Lambert : conique conforme de Lambert à deux parallèles (49° et 77° N),
 * origine 49° N 95° O, ellipsoïde GRS80 (Snyder, Map Projections — A Working Manual, § 15).
 */
const A = 6378137;
const F = 1 / 298.257222101;
const E = Math.sqrt(2 * F - F * F);
const rad = (d) => (d * Math.PI) / 180;
const mOf = (phi) => Math.cos(phi) / Math.sqrt(1 - E * E * Math.sin(phi) ** 2);
const tOf = (phi) => Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2);
const [P1, P2, P0, L0] = [rad(49), rad(77), rad(49), rad(-95)];
const N = (Math.log(mOf(P1)) - Math.log(mOf(P2))) / (Math.log(tOf(P1)) - Math.log(tOf(P2)));
const FF = mOf(P1) / (N * tOf(P1) ** N);
const RHO0 = A * FF * tOf(P0) ** N;

/** [lat, lon] en degrés → [x, y] en m dans EPSG:3979. */
export function toLambert(lat, lon) {
  const rho = A * FF * tOf(rad(lat)) ** N;
  const theta = N * (rad(lon) - L0);
  return [rho * Math.sin(theta), RHO0 - rho * Math.cos(theta)];
}

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Un modèle de terrain à une résolution donnée (`level` : 0 pour la pleine résolution, 1 pour la moitié, etc.). Les
 * altitudes se lisent par lots : les points sont regroupés par tuile de la COG, chaque tuile n'est lue qu'une fois.
 */
export async function openDem(url, level) {
  const tiff = await fromUrl(url, { cacheSize: 0 });
  const full = await tiff.getImage(0);
  const img = await tiff.getImage(level);
  const [ox, oy] = full.getOrigin();
  const res = full.getResolution()[0] * (full.getWidth() / img.getWidth());
  const tw = img.getTileWidth();
  const th = img.getTileHeight();
  const nodata = Number(full.fileDirectory.GDAL_NODATA ?? -32767);
  const tiles = new Map();

  async function tile(tx, ty) {
    const key = `${tx},${ty}`;
    let t = tiles.get(key);
    if (t) return t;
    const window = [tx * tw, ty * th, Math.min(img.getWidth(), (tx + 1) * tw), Math.min(img.getHeight(), (ty + 1) * th)];
    let data;
    for (let tries = 0; tries < 5 && !data; tries++) {
      try {
        data = (await img.readRasters({ window, samples: [0] }))[0];
      } catch (err) {
        if (tries === 4) throw err;
        await wait(2000 * (tries + 1));
      }
    }
    t = { data, x0: window[0], y0: window[1], w: window[2] - window[0], h: window[3] - window[1] };
    tiles.set(key, t);
    if (tiles.size > 400) tiles.delete(tiles.keys().next().value);
    return t;
  }

  async function pixel(px, py) {
    const t = await tile(Math.floor(px / tw), Math.floor(py / th));
    const v = t.data[(py - t.y0) * t.w + (px - t.x0)];
    return v === nodata || !(v > -1000) ? NaN : v;
  }

  /** Altitude en [lat, lon], interpolée entre les quatre pixels voisins ; NaN hors du relevé. */
  async function at(lat, lon) {
    const [x, y] = toLambert(lat, lon);
    const fx = (x - ox) / res - 0.5;
    const fy = (oy - y) / res - 0.5;
    const px = Math.floor(fx);
    const py = Math.floor(fy);
    const u = fx - px;
    const v = fy - py;
    const [a, b, c, d] = [await pixel(px, py), await pixel(px + 1, py), await pixel(px, py + 1), await pixel(px + 1, py + 1)];
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }

  return {
    res,
    /** Altitudes d'une liste de [lat, lon], lues tuile par tuile (dans l'ordre des tuiles, pour ne garder que peu de tuiles en mémoire). */
    async many(points, label = '') {
      const order = points.map((p, i) => {
        const [x, y] = toLambert(p[0], p[1]);
        return { i, key: Math.floor((oy - y) / res / th) * 1e6 + Math.floor((x - ox) / res / tw) };
      });
      order.sort((a, b) => a.key - b.key);
      const out = new Array(points.length);
      for (let k = 0; k < order.length; k++) {
        const { i } = order[k];
        out[i] = await at(points[i][0], points[i][1]);
        if (label && k % 2000 === 0) process.stdout.write(`\r${label} ${Math.round((100 * k) / order.length)} %`);
      }
      if (label) process.stdout.write(`\r${label} 100 %\n`);
      return out;
    },
  };
}
