// Calibrated affine transforms onto canonical 4096x4096 Looty Bay (`looty-bay-game.svg` & `looty-bay-satellite`)
export function wikiToLootyPixel(px: number, py: number) {
  const x = Math.max(24, Math.min(4072, Math.round((0.95518 * px + 143.37) * 10) / 10));
  const y = Math.max(24, Math.min(4072, Math.round((0.95796 * py + 507.82) * 10) / 10));
  return { x, y };
}

export function mfToLootyPixel(lng: number, lat: number) {
  return {
    x: Math.round((2.924902 * lng + 2180.172) * 10) / 10,
    y: Math.round((-2.933027 * lat + 2718.899) * 10) / 10,
  };
}
