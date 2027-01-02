// Cloth in GLOAM: a sheet of points in rows and columns that hangs from its first row, falls, flies and folds, and is
// kept off the body it hangs on. Every point is also drawn back to where the tailor put it, more at the top than at the
// hem, so that it keeps its cut. In numbers only; client/gloamfolk.ts makes cloaks of it.
const { max, min, sqrt, exp, sin, ceil } = Math;

/** `rest`: where the points are, row after row from the top, before anything moves. `closed`: its last column is its first again. */
export type Cut = { rest: Float32Array; rows: number; cols: number; closed: boolean; /** How firmly each row keeps its cut, 1 / s; the first is held. */ firm: readonly number[]; /** How much of the wind it takes. */ light: number };
/** What it may not go into: from one end to the other, and how thick. An arm is inside the cloth: `ox`, `oz` is the way out from the body there, and what is found on its inner side goes out over it. */
export type Rod = { ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number; ox: number; oz: number };
const STEP = 1 / 80;

export function createCloth(cut: Cut) {
  const { rest, rows, cols, closed, firm, light } = cut, n = rows * cols;
  const now = new Float32Array(n * 3), was = new Float32Array(n * 3), held = new Float32Array(n * 3), before = new Float32Array(n * 3), lows = new Float64Array(n);
  // What ties the points: which two, how long it is, how much of a stretch and of a fold it takes back at once. Down it does not stretch; across it may fold.
  const pairs: number[] = [], lengths: number[] = [];
  const far = (a: number, b: number) => sqrt((rest[a * 3]! - rest[b * 3]!) ** 2 + (rest[a * 3 + 1]! - rest[b * 3 + 1]!) ** 2 + (rest[a * 3 + 2]! - rest[b * 3 + 2]!) ** 2);
  const tie = (a: number, b: number, holds: number, only: boolean) => { const l = far(a, b); if (l > 1e-5 && (a >= cols || b >= cols)) { pairs.push(a * 3, b * 3, a < cols ? 0 : b < cols ? 2 : 1); lengths.push(l, holds, only ? 0 : 0.35 * holds); } };
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * cols + j, right = j + 1 < cols ? a + 1 : -1;
    if (i + 1 < rows) tie(a, a + cols, 1, false);
    if (right >= 0) { tie(a, right, 0.7, false); if (i + 1 < rows) { tie(a, right + cols, 0.25, true); tie(right, a + cols, 0.25, true); } }
    if (i + 2 < rows) tie(a, a + 2 * cols, 0.2, false);
  }
  const tied = Int32Array.from(pairs), long = Float64Array.from(lengths);
  let known = false, age = 0, body = new Float32Array(0), gone = new Float32Array(0), at = new Float32Array(0);
  return {
    now,
    /** Where its points ought to be just now, of which the first row is where it hangs: set these, then `go`. */
    held,
    drop(): void { known = false; },
    /** It is carried this much farther at once, as it hangs. */
    shift(x: number, y: number, z: number): void { for (const all of [now, was, before, gone]) for (let i = 0; i < all.length; i += 3) { all[i]! += x; all[i + 1]! += y; all[i + 2]! += z; } },
    /** `wind`: metres a second. `rods`: the body. `floor`: what it lies on, one height or one for each spot; and how high the highest of those is, over which none is asked for. */
    go(dt: number, time: number, wind: { x: number; y: number; z: number }, rods: readonly Rod[], floor: number | ((x: number, z: number) => number), top = Infinity): void {
      const jumped = !known || (held[0]! - before[0]!) ** 2 + (held[1]! - before[1]!) ** 2 + (held[2]! - before[2]!) ** 2 > 4;
      if (jumped) { known = true; age = 0; now.set(held); was.set(held); before.set(held); return; }
      // The body goes from where it was to where it is with the steps, or a quick arm would jump through the cloth.
      const fresh = body.length !== rods.length * 6;
      if (fresh) { body = new Float32Array(rods.length * 6); gone = new Float32Array(rods.length * 6); at = new Float32Array(rods.length * 6); }
      rods.forEach((b, i) => { body[i * 6] = b.ax; body[i * 6 + 1] = b.ay; body[i * 6 + 2] = b.az; body[i * 6 + 3] = b.bx; body[i * 6 + 4] = b.by; body[i * 6 + 5] = b.bz; });
      if (fresh || age === 0) gone.set(body);
      const steps = min(6, max(1, ceil(dt / STEP))), h = min(dt / steps, STEP * 1.5), slow = exp(-1.1 * h);
      if (h < 1e-5) return;
      for (let s = 1; s <= steps; s++) {
        const q = s / steps, t = time - dt + dt * q;
        for (let i = 0; i < rows; i++) {
          const keeps = i ? 1 - exp(-(firm[i]! + 70 * exp(-7 * age)) * h) : 1;
          for (let j = 0; j < cols; j++) {
            const a = (i * cols + j) * 3, hx = before[a]! + (held[a]! - before[a]!) * q, hy = before[a + 1]! + (held[a + 1]! - before[a + 1]!) * q, hz = before[a + 2]! + (held[a + 2]! - before[a + 2]!) * q;
            if (!i) { now[a] = hx; now[a + 1] = hy; now[a + 2] = hz; continue; }
            const x = now[a]!, y = now[a + 1]!, z = now[a + 2]!, vx = (x - was[a]!) / h, vy = (y - was[a + 1]!) / h, vz = (z - was[a + 2]!) / h;
            // The air pushes a sheet where it stands against it, and hardly along it.
            const up = a - cols * 3, down = i + 1 < rows ? a + cols * 3 : a, l = j ? a - 3 : closed ? a + (cols - 2) * 3 : a, r = j + 1 < cols ? a + 3 : closed ? a - (cols - 2) * 3 : a;
            const ux = now[r]! - now[l]!, uy = now[r + 1]! - now[l + 1]!, uz = now[r + 2]! - now[l + 2]!, wx = now[down]! - now[up]!, wy = now[down + 1]! - now[up + 1]!, wz = now[down + 2]! - now[up + 2]!;
            let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
            const len = sqrt(nx * nx + ny * ny + nz * nz) || 1;
            nx /= len; ny /= len; nz /= len;
            const gust = 0.75 + 0.45 * sin(t * 5.3 + x * 2.1 + z * 1.7 + y * 3) + 0.25 * sin(t * 11.7 - y * 6 + x * 3.1);
            const ax = wind.x * gust - vx, ay = wind.y - vy, az = wind.z * gust - vz, on = ax * nx + ay * ny + az * nz, force = light * on * min(8, on < 0 ? -on : on);
            was[a] = x; was[a + 1] = y; was[a + 2] = z;
            now[a] = x + (vx * slow + (nx * force + ax * 0.2) * h) * h + (hx - x) * keeps;
            now[a + 1] = y + (vy * slow + (ny * force + ay * 0.2 - 9.8) * h) * h + (hy - y) * keeps;
            now[a + 2] = z + (vz * slow + (nz * force + az * 0.2) * h) * h + (hz - z) * keeps;
          }
        }
        for (let i = 0; i < body.length; i++) at[i] = gone[i]! + (body[i]! - gone[i]!) * q;
        for (let k = 0; k < 3; k++) {
          for (let t = 0; t < tied.length; t += 3) {
            const i = tied[t]!, j = tied[t + 1]!, l = long[t]!, dx = now[j]! - now[i]!, dy = now[j + 1]! - now[i + 1]!, dz = now[j + 2]! - now[i + 2]!, d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            // Slack cloth is no stick: it pushes back far less than it holds. What hangs from the first row moves alone.
            const by = ((d - l) / d) * long[t + (d < l ? 2 : 1)]!, m = tied[t + 2]! * 0.5, o = 1 - m;
            if (by === 0) continue;
            now[i]! += dx * by * m; now[i + 1]! += dy * by * m; now[i + 2]! += dz * by * m;
            now[j]! -= dx * by * o; now[j + 1]! -= dy * by * o; now[j + 2]! -= dz * by * o;
          }
          // One rod after the other, and for each all points: what there is to know of a rod is worked out once.
          if (k !== 1) for (let r = 0; r < rods.length; r++) {
            const { ox, oz, r: thick } = rods[r]!, o = r * 6, tx = at[o]!, ty = at[o + 1]!, tz = at[o + 2]!, ex = at[o + 3]! - tx, ey = at[o + 4]! - ty, ez = at[o + 5]! - tz, along = ex * ex + ey * ey + ez * ez || 1, wide = thick * thick;
            if (wide === 0) continue;
            if (ox !== 0 || oz !== 0) for (let a = cols * 3; a < n * 3; a += 3) {
              const px = now[a]! - tx, py = now[a + 1]! - ty, pz = now[a + 2]! - tz, e = min(1, max(0, (px * ex + py * ey + pz * ez) / along)), dx = px - ex * e, dy = py - ey * e, dz = pz - ez * e;
              const out = dx * ox + dz * oz, room = wide - (dx * dx + dy * dy + dz * dz - out * out);
              if (room > 0 && out > -0.26) { const g = sqrt(room) - out; if (g > 0) { const m = min(g, 0.05); now[a]! += ox * m; now[a + 2]! += oz * m; was[a]! += ox * m * 0.7; was[a + 2]! += oz * m * 0.7; } }
            } else for (let a = cols * 3; a < n * 3; a += 3) {
              const px = now[a]! - tx, py = now[a + 1]! - ty, pz = now[a + 2]! - tz, e = min(1, max(0, (px * ex + py * ey + pz * ez) / along)), dx = px - ex * e, dy = py - ey * e, dz = pz - ez * e, d = dx * dx + dy * dy + dz * dz;
              if (d < wide && d > 1e-9) { const g = thick / sqrt(d) - 1; now[a]! += dx * g; now[a + 1]! += dy * g; now[a + 2]! += dz * g; }
            }
          }
          if (k !== 1) for (let i = cols; i < n; i++) {
            const a = i * 3;
            // (Within a step it goes nowhere: what lies under it is looked up once.)
            if (!k) lows[i] = typeof floor === 'number' ? floor : now[a + 1]! < top ? floor(now[a]!, now[a + 2]!) : -Infinity;
            const low = lows[i]!;
            if (now[a + 1]! < low) { now[a + 1] = low; was[a] = was[a]! + (now[a]! - was[a]!) * 0.5; was[a + 2] = was[a + 2]! + (now[a + 2]! - was[a + 2]!) * 0.5; }
          }
          if (closed) for (let i = 0; i < rows; i++) for (let c = 0; c < 3; c++) { const a = i * cols * 3 + c, b = a + (cols - 1) * 3, mid = (now[a]! + now[b]!) / 2; now[a] = now[b] = mid; }
        }
      }
      before.set(held); gone.set(body); age += dt;
    },
  };
}
export type Cloth = ReturnType<typeof createCloth>;
