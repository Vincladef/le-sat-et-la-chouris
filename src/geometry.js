import * as T from 'three';

export const clamp = T.MathUtils.clamp;
export const mix = T.MathUtils.lerp;
export const tau = Math.PI * 2;
export const v = (x, y, z) => new T.Vector3(x, y, z);
export const color = value => new T.Color(value);

export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let n = Math.imul(seed ^ seed >>> 15, seed | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

export function noise(x, z) {
  return Math.sin(x * 0.172 + z * 0.105) * 0.44
    + Math.sin(x * 0.31 - z * 0.253) * 0.29
    + Math.sin(z * 0.073 + x * 0.082) * 0.27;
}

export class Geometry {
  positions = [];
  colors = [];
  normals = [];

  tri(a, b, c, shade, directions) {
    const light = Array.isArray(shade) ? shade : [shade, shade, shade];
    const faceNormal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const points = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const p = points[i];
      const n = directions?.[i] ?? faceNormal;
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(light[i].r, light[i].g, light[i].b);
      this.normals.push(n.x, n.y, n.z);
    }
  }

  quad(a, b, c, d, shade, directions) {
    this.tri(a, b, c, Array.isArray(shade) ? [shade[0], shade[1], shade[2]] : shade,
      directions && [directions[0], directions[1], directions[2]]);
    this.tri(a, c, d, Array.isArray(shade) ? [shade[0], shade[2], shade[3]] : shade,
      directions && [directions[0], directions[2], directions[3]]);
  }

  profile(rings, shades) {
    const centers = rings.map(ring => ring.reduce((sum, p) => sum.add(p), v(0, 0, 0))
      .divideScalar(ring.length));
    for (let i = 0; i < rings.length - 1; i++) {
      const low = rings[i];
      const high = rings[i + 1];
      for (let j = 0; j < low.length; j++) {
        const k = (j + 1) % low.length;
        const a = low[j];
        const b = high[j];
        const c = high[k];
        const d = low[k];
        const radial = [
          a.clone().sub(centers[i]), b.clone().sub(centers[i + 1]),
          c.clone().sub(centers[i + 1]), d.clone().sub(centers[i]),
        ].map(n => n.normalize());
        this.quad(a, b, c, d, shades(i, j), radial);
      }
    }
    const last = rings.length - 1;
    for (let i = 0; i < rings[0].length; i++) {
      const j = (i + 1) % rings[0].length;
      this.tri(centers[0], rings[0][i], rings[0][j], shades(0, i));
      this.tri(centers[last], rings[last][j], rings[last][i], shades(last - 1, i));
    }
  }

  beam(a, b, width, depth, shade, taper = 1) {
    const axis = b.clone().sub(a).normalize();
    const horizontal = Math.abs(axis.y) > 0.98 ? v(1, 0, 0) : axis.clone().cross(v(0, 1, 0)).normalize();
    const side = horizontal.clone().cross(axis).normalize();
    const ring = (center, scale) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, z]) =>
      center.clone().addScaledVector(horizontal, width * x * scale / 2)
        .addScaledVector(side, depth * z * scale / 2));
    this.profile([ring(a, 1), ring(b, taper)], () => shade);
  }

  box(x, y, z, width, height, depth, shade) {
    this.beam(v(x, y - height / 2, z), v(x, y + height / 2, z), width, depth, shade);
  }

  make() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    return geometry;
  }
}

export function addMesh(scene, geometry, material) {
  const mesh = new T.Mesh(geometry, material);
  scene.add(mesh);
  return mesh;
}

