// Lecture 10 widgets. Each slide with a widget has a figure box <div class="w-fig" data-widget="name">
// and inputs with a data-k="name" attribute; the widget redraws when an input changes and when the
// light/dark theme is switched. Charts use Observable Plot and d3 (from the CDN); the map projections
// use d3-geo-projection, topojson-client and the world-atlas outline of the land (also from the CDN).
import { benchmark, planckMJy, wienPeakGHz, T_cmb } from "../../_shared/cosmo.js";
import { showSteps } from "../../_shared/models.js";
import { withAxes } from "../../_shared/plot.js";

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colours = () => Object.fromEntries(["ink", "ink-soft", "accent", "hot", "cool", "good", "gold", "violet", "edge", "bg"].map((k) => [k.replace("-", "_"), css(`--${k}`)]));
const style = (C, fontSize = "16px") => ({ background: "transparent", color: C.ink, fontSize, fontFamily: css("--f-ui") });
const fill = (box, v) => { for (const el of box.closest("section").querySelectorAll("[data-v]")) el.textContent = v[el.dataset.v] ?? ""; };
const sup = (x) => String(x).replace(/-/g, "⁻").replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);
const pow = (d) => (Number.isInteger(Math.log10(d)) ? `10${sup(Math.round(Math.log10(d)))}` : "");
const sci = (x, n = 1) => { const e = Math.floor(Math.log10(x)), m = x / 10 ** e; return e === 0 ? m.toFixed(n) : `${m.toFixed(n)} × 10${sup(e)}`; };
const zAxis = (s, label = "redshift z") => ({ reverse: !!s.flip, label: s.flip ? `← ${label}` : `${label} →`, labelAnchor: s.flip ? "left" : "right", labelArrow: "none" });

// COBE/FIRAS monopole spectrum (Fixsen et al. 1996, Table 4; LAMBDA firas_monopole_spec_v1):
// frequency (cm⁻¹), intensity (MJy/sr), 1σ uncertainty (kJy/sr)
const firas = [[2.27, 200.723, 14], [2.72, 249.508, 19], [3.18, 293.024, 25], [3.63, 327.770, 23], [4.08, 354.081, 22],
  [4.54, 372.079, 21], [4.99, 381.493, 18], [5.45, 383.478, 18], [5.90, 378.901, 16], [6.35, 368.833, 14], [6.81, 354.063, 13],
  [7.26, 336.278, 12], [7.71, 316.076, 11], [8.17, 293.924, 10], [8.62, 271.432, 11], [9.08, 248.239, 12], [9.53, 225.940, 14],
  [9.98, 204.327, 16], [10.44, 183.262, 18], [10.89, 163.830, 22], [11.34, 145.750, 22], [11.80, 128.835, 23], [12.25, 113.568, 23],
  [12.71, 99.451, 23], [13.16, 87.036, 22], [13.61, 75.876, 21], [14.07, 65.766, 20], [14.52, 57.008, 19], [14.97, 49.223, 19],
  [15.43, 42.267, 19], [15.88, 36.352, 21], [16.34, 31.062, 23], [16.79, 26.580, 26], [17.24, 22.644, 28], [17.70, 19.255, 30],
  [18.15, 16.391, 32], [18.61, 13.811, 33], [19.06, 11.716, 35], [19.51, 9.921, 41], [19.97, 8.364, 55], [20.42, 7.087, 88],
  [20.87, 5.801, 155], [21.33, 4.523, 282]].map(([k, I, e]) => ({ nu: k * 29.9792458, I, e: e / 1000 }));

// physics for recombination (Ryden §8.3): Boltzmann constant in eV/K, electron rest energy and the
// ionization energy of hydrogen in eV; nb0 baryons per m³ today, Thomson cross-section, c, H0 in s⁻¹
const kB = 8.617333e-5, me = 510998.95, Q = 13.6;
const nb0 = 0.25, sigmaT = 6.652e-29, c = 2.998e8, H0 = benchmark.H0 * 1e3 / 3.0857e22;
// the ionized fraction from the Saha equation, (1 − X)/X² = 3.84 η (kT/mₑc²)^{3/2} e^{Q/kT}, written
// so that it stays finite when the right side is huge
const X = (z, eta) => {
  const T = T_cmb * (1 + z), S = 3.84 * eta * (kB * T / me) ** 1.5 * Math.exp(Q / (kB * T));
  return isFinite(S) ? 2 / (1 + Math.sqrt(1 + 4 * S)) : 0;
};
const zHalf = (eta) => { let lo = 200, hi = 5000; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (X(m, eta) < 0.5) lo = m; else hi = m; } return lo; };
// scattering rate Γ = X nb σT c and expansion rate H (matter only, as Ryden eq. 8.31; or the Benchmark)
const Gamma = (z, x) => x * nb0 * (1 + z) ** 3 * sigmaT * c;
const Hm = (z) => H0 * Math.sqrt(benchmark.Om) * (1 + z) ** 1.5;

const widgets = {
  // the FIRAS spectrum with a blackbody of temperature data-k="T"; the error bars are tiny, so a
  // checkbox data-k="big" draws them 400 times larger
  firas: (box, s) => {
    const C = colours(), T = s.T ?? T_cmb, k = s.big ? 400 : 1, nus = d3.range(10, 700, 2);
    const marks = [
      Plot.line(nus, { x: (n) => n, y: (n) => planckMJy(n, T), stroke: C.hot, strokeWidth: 3 }),
      Plot.ruleX(firas, { x: "nu", y1: (d) => d.I - k * d.e, y2: (d) => d.I + k * d.e, stroke: C.ink, strokeWidth: 2 }),
      Plot.dot(firas, { x: "nu", y: "I", r: 3, fill: C.ink }),
    ];
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 520), height: +(box.dataset.h ?? 380), marginLeft: 56, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { domain: [0, 700], label: "frequency f (GHz) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 420], label: "↑ intensity (MJy/sr)", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    fill(box, { T: T.toFixed(3), peak: wienPeakGHz(T).toFixed(0), lam: (2.898e-3 / T * 1e3).toFixed(2) });
  },

  // blackbody spectra against wavelength (log axis), each scaled to its own peak: the Sun, a person,
  // the CMB, with Wien's law λpeak = b/T marked. With data-steps the curves appear on a click.
  blackbodies: (box) => {
    const C = colours(), steps = "steps" in box.dataset, b = 2.898e-3;
    const bodies = [{ name: "Sun, 5800 K", T: 5800, c: C.gold }, { name: "you, 310 K", T: 310, c: C.accent }, { name: "CMB, 2.7 K", T: T_cmb, c: C.hot }];
    const Bl = (lam, T) => 1 / (lam ** 5 * Math.expm1(0.014388 / (lam * T)));
    const lams = d3.range(-7.3, -1.5001, 0.01).map((x) => 10 ** x);
    const marks = bodies.flatMap((o) => {
      const peak = b / o.T, Bp = Bl(peak, o.T), cl = steps ? "step-1" : "step-0";
      const label = peak < 1e-6 ? `${(peak * 1e9).toFixed(0)} nm` : peak < 1e-3 ? `${(peak * 1e6).toFixed(0)} μm` : `${(peak * 1e3).toFixed(2)} mm`;
      return [
        Plot.line(lams, { x: (l) => l, y: (l) => Bl(l, o.T) / Bp, stroke: o.c, strokeWidth: 3 }),
        Plot.text([[peak, 1]], { text: () => o.name, fill: o.c, fontWeight: 700, dy: -14 }),
        Plot.ruleX([peak], { y1: 0, y2: 1, stroke: o.c, strokeDasharray: "3 4", className: cl }),
        Plot.text([[peak, 0]], { text: () => label, fill: o.c, fontWeight: 700, dy: -10, dx: 6, textAnchor: "start", className: cl }),
      ];
    });
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560), height: +(box.dataset.h ?? 340), marginLeft: 56, marginBottom: 46, marginTop: 36, marginRight: 20, style: style(C),
      x: { type: "log", domain: [10 ** -7.3, 10 ** -1.5], ticks: [1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2], tickFormat: (d) => ({ 1e-7: "100 nm", 1e-6: "1 μm", 1e-5: "10 μm", 1e-4: "100 μm", 1e-3: "1 mm", 1e-2: "1 cm" })[d] ?? "",
        label: "wavelength λ →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 1.15], label: "↑ intensity, scaled to the peak", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    if (steps) showSteps(box);
  },

  // the energies of the CMB photons at redshift z (slider data-k="lz" = log10(1 + z)): the fraction
  // of photons per unit ln E for a blackbody of T = T0 (1 + z), on log axes, with the mean energy
  // 2.70 kT. With data-tail: the ionization energy of hydrogen, the photons above it shaded, and how
  // many there are per baryon (η = 6.1 × 10⁻¹⁰).
  photons: (box, s) => {
    const C = colours(), z = 10 ** s.lz - 1, T = T_cmb * (1 + z), kT = kB * T, tail = "tail" in box.dataset, eta = 6.1e-10;
    const norm = 2 * 1.2020569; // ∫ x²/(eˣ − 1) dx
    const f = (E) => { const x = E / kT; return x ** 3 / Math.expm1(x) / norm; };
    const Es = d3.range(-6, 2.0001, 0.01).map((x) => 10 ** x).filter((E) => f(E) > 1e-30);
    const marks = [
      Plot.line(Es, { x: (E) => E, y: f, stroke: C.hot, strokeWidth: 3, clip: true }),
      Plot.ruleX([2.701 * kT], { stroke: C.hot, strokeDasharray: "4 4" }),
      Plot.text([[2.701 * kT, tail ? 1e-21 : 3]], { text: () => "mean energy", fill: C.hot, fontWeight: 700, textAnchor: tail ? "end" : "start", dx: tail ? -6 : 6 }),
    ];
    const xq = Q / kT, frac = (xq * xq + 2 * xq + 2) * Math.exp(-xq) / norm;
    if (tail) marks.push(
      Plot.areaY(Es.filter((E) => E >= Q), { x: (E) => E, y1: 1e-24, y2: (E) => Math.max(f(E), 1e-24), fill: C.hot, fillOpacity: 0.3, clip: true }),
      Plot.ruleX([Q], { stroke: C.ink, strokeWidth: 2 }),
      Plot.text([[Q, 3]], { text: () => "13.6 eV", fill: C.ink, fontWeight: 700, textAnchor: "end", dx: -6 }));
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 520), height: +(box.dataset.h ?? 360), marginLeft: 60, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { type: "log", domain: [1e-6, 100], tickFormat: pow, label: "photon energy E (eV) →", labelAnchor: "right", labelArrow: "none" },
      y: { type: "log", domain: [1e-24, 10], ticks: [1e-24, 1e-20, 1e-16, 1e-12, 1e-8, 1e-4, 1], tickFormat: pow, label: "↑ fraction of photons per ln E", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    fill(box, { z: z < 10 ? z.toFixed(1) : z.toFixed(0), T: T < 100 ? T.toFixed(1) : T.toFixed(0), E: (2.701 * kT).toPrecision(2),
      per: frac / eta < 1e-30 ? "fewer than 10⁻³⁰" : sci(frac / eta) });
  },

  // the same circles (Tissot's indicatrices: 6° circles every 30°) on two map projections of the Earth,
  // select data-k="proj": Mercator keeps shapes but blows up areas near the poles; Mollweide keeps areas
  mollweide: async (box, s) => {
    const C = colours(), w = +(box.dataset.w ?? 640), h = +(box.dataset.h ?? 340);
    widgets.land ??= fetch("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json").then((r) => r.json()).then((t) => topojson.feature(t, t.objects.land));
    const land = await widgets.land;
    const merc = s.proj === "mercator", proj = merc ? d3.geoMercator() : d3.geoMollweide();
    const outline = merc ? d3.geoGraticule().extentMajor([[-180, -80], [180, 80]]).outline() : { type: "Sphere" };
    proj.fitExtent([[10, 10], [w - 10, h - 10]], outline);
    const path = d3.geoPath(proj);
    const circles = [];
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -150; lon <= 180; lon += 30) circles.push(d3.geoCircle().center([lon, lat]).radius(6)());
    const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", w).attr("height", h);
    if (merc) svg.append("clipPath").attr("id", "merc-clip").append("path").attr("d", path(outline));
    const g = svg.append("g").attr("clip-path", merc ? "url(#merc-clip)" : null);
    g.append("path").attr("d", path(outline)).attr("fill", C.accent).attr("fill-opacity", 0.08);
    g.append("path").attr("d", path(d3.geoGraticule10())).attr("fill", "none").attr("stroke", C.edge);
    g.append("path").attr("d", path(land)).attr("fill", C.ink_soft).attr("fill-opacity", 0.35);
    g.append("path").attr("d", path({ type: "GeometryCollection", geometries: circles })).attr("fill", C.hot).attr("fill-opacity", 0.75);
    svg.append("path").attr("d", path(outline)).attr("fill", "none").attr("stroke", C.ink).attr("stroke-width", 1.5);
    box.replaceChildren(svg.node());
  },

  // the ionized fraction X(z) from the Saha equation (Ryden Fig. 8.3) for the baryon-to-photon ratio
  // η = 10^data-k="leta"; the Benchmark value 6.1 × 10⁻¹⁰ stays as a faint curve. A gold dot where X = ½.
  saha: (box, s) => {
    const C = colours(), eta = 10 ** s.leta, zs = d3.range(600, 2000.001, 2), zr = zHalf(eta);
    const marks = [
      Plot.line(zs, { x: (z) => z, y: (z) => X(z, 6.1e-10), stroke: C.ink_soft, strokeWidth: 8, strokeOpacity: 0.3 }),
      Plot.line(zs, { x: (z) => z, y: (z) => X(z, eta), stroke: C.accent, strokeWidth: 3 }),
      Plot.ruleY([0.5], { stroke: C.ink_soft, strokeDasharray: "4 4" }),
      Plot.dot([[zr, 0.5]], { r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1.5 }),
    ];
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 520), height: +(box.dataset.h ?? 360), marginLeft: 56, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { domain: [600, 2000], ...zAxis(s) },
      y: { domain: [0, 1.05], label: "↑ ionized fraction X", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    const m = eta / 10 ** Math.floor(Math.log10(eta));
    fill(box, { eta: `${m.toFixed(1)} × 10${sup(Math.floor(Math.log10(eta)))}`, z: zr.toFixed(0), T: (T_cmb * (1 + zr)).toFixed(0) });
  },

  // the photon scattering rate Γ(z) = X(z) nb σT c (X from the Saha equation) and the expansion rate
  // H(z) of a matter-dominated universe (Ryden §8.3), in s⁻¹ on log axes; decoupling where they cross.
  // The checkbox data-k="ion" adds Γ for a universe that stayed ionized (X = 1).
  decouple: (box, s) => {
    const C = colours(), eta = 6.1e-10, zs = d3.range(Math.log10(11), Math.log10(3001) + 1e-9, 0.002).map((x) => 10 ** x - 1);
    let zd = 2000; while (Gamma(zd, X(zd, eta)) > Hm(zd)) zd -= 0.5;
    const marks = [
      Plot.line(zs, { x: (z) => z, y: (z) => Hm(z), stroke: C.ink, strokeWidth: 3 }),
      Plot.text([[14, Hm(14)]], { text: () => "expansion rate H", fill: C.ink, fontWeight: 700, textAnchor: "start", dy: -14, rotate: -14 }),
      Plot.line(zs.filter((z) => Gamma(z, X(z, eta)) > 1e-19), { x: (z) => z, y: (z) => Gamma(z, X(z, eta)), stroke: C.hot, strokeWidth: 3 }),
      Plot.text([[1700, Gamma(1700, X(1700, eta))]], { text: () => "scattering rate Γ", fill: C.hot, fontWeight: 700, textAnchor: "end", dx: -10 }),
      Plot.dot([[zd, Hm(zd)]], { r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1.5 }),
    ];
    if (s.ion) marks.push(
      Plot.line(zs, { x: (z) => z, y: (z) => Gamma(z, 1), stroke: C.hot, strokeWidth: 2.5, strokeDasharray: "7 5" }),
      Plot.text([[14, Gamma(14, 1)]], { text: () => "if it stayed ionized (X = 1)", fill: C.hot, textAnchor: "start", dy: -14 }));
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 520), height: +(box.dataset.h ?? 360), marginLeft: 60, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { type: "log", domain: [10, 3000], ticks: [10, 30, 100, 300, 1000, 3000], tickFormat: (d) => String(d), ...zAxis(s) },
      y: { type: "log", domain: [1e-19, 1e-9], tickFormat: pow, label: "↑ rate (s⁻¹)", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    fill(box, { zd: zd.toFixed(0), Td: (T_cmb * (1 + zd)).toFixed(0) });
  },
};

for (const box of document.querySelectorAll(".w-fig[data-widget]")) {
  const section = box.closest("section");
  const inputs = [...section.querySelectorAll("[data-k]")];
  const s = {};
  const read = () => inputs.forEach((el) => {
    s[el.dataset.k] = el.type === "checkbox" ? el.checked : el.tagName === "SELECT" ? el.value : Number(el.value);
  });
  // a widget that fails shows a note instead of stopping the others
  const redraw = () => {
    read();
    Promise.resolve().then(() => widgets[box.dataset.widget](box, s))
      .catch((e) => { box.textContent = `(widget failed to load: ${e.message})`; console.error(e); });
  };
  for (const el of inputs) {
    el.addEventListener("input", redraw);
    el.addEventListener("change", () => el.blur()); // arrow keys go back to changing slides
  }
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  redraw();
}
