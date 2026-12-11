/**
 * File di case «a filo» (fase 3): quattro o più corpi di fabbrica che si toccano con la gronda alla stessa quota (entro
 * 0,3 m dal primo del gruppo). Usato da rasoio.mjs e altezze.mjs. Gira nella pagina del diorama (page.evaluate).
 */
export async function fileAFilo(page) {
  return page.evaluate(() => {
    const case_ = window.gravina.Buildings.roofs.filter((r) => r.base !== undefined).map((r) => {
      const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]);
      return { r, bb: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
    });
    const toccano = (a, b) => a.bb[0] < b.bb[1] + 0.6 && b.bb[0] < a.bb[1] + 0.6 && a.bb[2] < b.bb[3] + 0.6 && b.bb[2] < a.bb[3] + 0.6
      && a.r.pts.some(([e, n]) => b.r.pts.some(([x, y]) => Math.hypot(e - x, n - y) < 0.6));
    const preso = new Set(), filo = [];
    for (const seme of case_) {
      if (preso.has(seme)) continue;
      const gruppo = [seme];
      preso.add(seme);
      for (let i = 0; i < gruppo.length; i++) {
        for (const altro of case_) {
          if (!preso.has(altro) && Math.abs(altro.r.wall - seme.r.wall) < 0.3 && toccano(gruppo[i], altro)) { preso.add(altro); gruppo.push(altro); }
        }
      }
      if (gruppo.length < 4) continue;
      const c = gruppo.reduce((s, x) => [s[0] + (x.bb[0] + x.bb[1]) / 2 / gruppo.length, s[1] + (x.bb[2] + x.bb[3]) / 2 / gruppo.length], [0, 0]);
      filo.push({ c, n: gruppo.length, quota: seme.r.wall, sagome: gruppo.map((x) => x.r.i), largo: Math.max(...gruppo.map((x) => x.bb[1])) - Math.min(...gruppo.map((x) => x.bb[0])) });
    }
    return { corpi: case_.length, gruppi: filo.sort((a, b) => b.n - a.n) };
  });
}
