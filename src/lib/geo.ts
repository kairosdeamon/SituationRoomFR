/** Points intermédiaires d'un arc de grand cercle entre deux positions [lon, lat] (interpolation sphérique). */
export function arcGrandCercle(a: [number, number], b: [number, number], pas = 32): [number, number][] {
  const rad = Math.PI / 180;
  const vers3d = ([lon, lat]: [number, number]) => [
    Math.cos(lat * rad) * Math.cos(lon * rad),
    Math.cos(lat * rad) * Math.sin(lon * rad),
    Math.sin(lat * rad)
  ];
  const [x1, y1, z1] = vers3d(a);
  const [x2, y2, z2] = vers3d(b);
  const omega = Math.acos(Math.min(1, Math.max(-1, x1 * x2 + y1 * y2 + z1 * z2)));
  if (omega < 1e-9) return [a, b];
  const pts: [number, number][] = [];
  for (let i = 0; i <= pas; i++) {
    const t = i / pas;
    const k1 = Math.sin((1 - t) * omega) / Math.sin(omega);
    const k2 = Math.sin(t * omega) / Math.sin(omega);
    const x = k1 * x1 + k2 * x2;
    const y = k1 * y1 + k2 * y2;
    const z = k1 * z1 + k2 * z2;
    pts.push([Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad]);
  }
  return pts;
}
