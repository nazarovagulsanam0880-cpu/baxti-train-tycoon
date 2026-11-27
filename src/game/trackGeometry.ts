export interface TrackPoint3D {
  x: number;
  z: number;
  /** Yaw angle around Y axis so local +Z faces forward along track tangent */
  yaw: number;
  /** Outward normal in XZ plane */
  nx: number;
  nz: number;
}

export interface OvalTrackLUT3D {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  totalLength: number;
  samples: number;
  thetas: Float64Array;
  cumLengths: Float64Array;
}

const LUT_SAMPLES = 1024;

export function createOvalTrackLUT3D(
  cx: number,
  cz: number,
  rx: number,
  rz: number
): OvalTrackLUT3D {
  const thetas = new Float64Array(LUT_SAMPLES + 1);
  const cumLengths = new Float64Array(LUT_SAMPLES + 1);

  let prevX = cx + rx;
  let prevZ = cz;
  let acc = 0;

  thetas[0] = 0;
  cumLengths[0] = 0;

  for (let i = 1; i <= LUT_SAMPLES; i++) {
    const theta = (i / LUT_SAMPLES) * Math.PI * 2;
    const x = cx + rx * Math.cos(theta);
    const z = cz + rz * Math.sin(theta);
    acc += Math.hypot(x - prevX, z - prevZ);

    thetas[i] = theta;
    cumLengths[i] = acc;
    prevX = x;
    prevZ = z;
  }

  return {
    cx,
    cz,
    rx,
    rz,
    totalLength: acc,
    samples: LUT_SAMPLES,
    thetas,
    cumLengths,
  };
}

export function wrapDistance(distance: number, totalLength: number): number {
  if (totalLength <= 0) return 0;
  const mod = distance % totalLength;
  return mod < 0 ? mod + totalLength : mod;
}

export function sampleTrack3D(lut: OvalTrackLUT3D, distance: number): TrackPoint3D {
  const s = wrapDistance(distance, lut.totalLength);
  const { cumLengths, thetas, samples, cx, cz, rx, rz } = lut;

  let lo = 0;
  let hi = samples;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumLengths[mid] < s) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const idx = Math.max(1, lo);
  const len0 = cumLengths[idx - 1];
  const len1 = cumLengths[idx];
  const frac = len1 > len0 ? (s - len0) / (len1 - len0) : 0;
  const theta = thetas[idx - 1] + frac * (thetas[idx] - thetas[idx - 1]);

  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const x = cx + rx * cosT;
  const z = cz + rz * sinT;

  // Tangent vector as theta increases (clockwise when viewed from +Y looking down)
  const tx = -rx * sinT;
  const tz = rz * cosT;
  const tLen = Math.hypot(tx, tz) || 1;

  // In Three.js, rotating around +Y by yaw turns local +Z (0,0,1) -> (sin(yaw), 0, cos(yaw))
  const yaw = Math.atan2(tx, tz);

  // Outward normal in XZ plane
  const nx = tz / tLen;
  const nz = -tx / tLen;

  return { x, z, yaw, nx, nz };
}

export function getDistanceAtTheta3D(lut: OvalTrackLUT3D, targetTheta: number): number {
  const twoPi = Math.PI * 2;
  let norm = targetTheta % twoPi;
  if (norm < 0) norm += twoPi;
  const idx = Math.min(lut.samples, Math.max(0, Math.round((norm / twoPi) * lut.samples)));
  return lut.cumLengths[idx];
}

export function circularDistance(a: number, b: number, totalLength: number): number {
  const diff = Math.abs(wrapDistance(a, totalLength) - wrapDistance(b, totalLength));
  return Math.min(diff, totalLength - diff);
}
