// Lecture 9 widgets. Each slide with a widget has a figure box <div class="w-fig" data-widget="name">
// and inputs with a data-k="name" attribute; the widget redraws when an input changes and when the
// light/dark theme is switched. Charts use Observable Plot and d3 (from the CDN).
import { benchmark } from "../../_shared/cosmo.js";
import { showSteps } from "../../_shared/models.js";
import { snPlane } from "../../_shared/supernovae.js";
import { withAxes } from "../../_shared/plot.js";

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colours = () => Object.fromEntries(["ink", "ink-soft", "accent", "hot", "cool", "good", "gold", "violet", "edge", "bg"].map((k) => [k.replace("-", "_"), css(`--${k}`)]));
const style = (C, fontSize = "16px") => ({ background: "transparent", color: C.ink, fontSize, fontFamily: css("--f-ui") });
const fill = (box, v) => { for (const el of box.closest("section").querySelectorAll("[data-v]")) el.textContent = v[el.dataset.v] ?? ""; };
const sup = (x) => String(x).replace(/-/g, "⁻").replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);
const pow = (d) => (Number.isInteger(Math.log10(d)) ? `10${sup(Math.round(Math.log10(d)))}` : "");

// NGC 3198 from SPARC (Lelli, McGaugh & Schombert 2016, AJ 152, 157; NGC3198_rotmod.dat): radius (kpc),
// observed speed and its error, and the speeds the gas and the stellar disk (3.6 μm, M/L = 1) would give (km/s)
const ngc3198 = [
  [0.32, 24.40, 35.90, 0.00, 63.28],
  [0.64, 43.30, 16.30, 0.00, 73.66],
  [0.96, 45.50, 16.10, 0.00, 78.98],
  [1.28, 58.50, 15.40, 0.35, 82.70],
  [1.61, 68.80, 7.61, 0.15, 84.22],
  [1.93, 76.90, 10.30, -0.05, 83.17],
  [2.24, 82.00, 8.09, -0.47, 87.04],
  [2.57, 86.90, 7.60, -0.95, 88.91],
  [2.89, 97.60, 3.03, -1.43, 88.98],
  [3.21, 100.00, 5.31, -1.14, 93.81],
  [3.54, 107.00, 7.51, -0.39, 101.22],
  [3.85, 113.00, 7.32, 0.36, 108.53],
  [4.17, 117.00, 5.21, 1.52, 115.51],
  [4.50, 119.00, 5.67, 3.07, 120.51],
  [4.82, 127.00, 5.39, 4.63, 125.42],
  [5.15, 132.00, 4.34, 6.02, 129.40],
  [5.46, 134.00, 2.36, 7.16, 133.15],
  [5.78, 137.00, 0.89, 8.31, 136.45],
  [6.10, 140.00, 2.84, 9.46, 139.41],
  [6.43, 142.00, 0.88, 10.61, 141.85],
  [6.74, 144.00, 1.23, 11.77, 142.32],
  [7.06, 146.00, 1.57, 12.87, 140.94],
  [8.04, 147.00, 3.00, 16.39, 135.68],
  [9.04, 148.00, 3.00, 20.03, 130.79],
  [10.04, 152.00, 2.00, 23.68, 128.10],
  [11.04, 155.00, 2.00, 27.08, 126.67],
  [12.05, 156.00, 2.00, 30.11, 124.98],
  [14.05, 157.00, 2.00, 34.48, 118.12],
  [16.07, 153.00, 2.00, 36.43, 108.22],
  [18.13, 153.00, 2.00, 37.76, 101.10],
  [20.05, 154.00, 2.00, 39.83, 96.40],
  [22.12, 153.00, 2.00, 40.92, 91.56],
  [24.03, 150.00, 2.00, 41.77, 87.03],
  [26.10, 149.00, 2.00, 43.71, 82.67],
  [28.16, 148.00, 2.00, 45.41, 79.06],
  [30.08, 146.00, 2.00, 45.29, 76.07],
  [32.14, 147.00, 2.00, 44.56, 73.27],
  [34.06, 148.00, 2.00, 44.81, 70.91],
  [36.12, 148.00, 2.00, 45.90, 68.62],
  [38.19, 149.00, 2.00, 46.75, 66.59],
  [40.10, 150.00, 2.00, 47.48, 64.84],
  [42.17, 150.00, 3.00, 48.93, 63.10],
  [44.08, 149.00, 3.00, 47.84, 61.63],
];

// the simple stellar disk of the rotation-curve slides: an exponential disk treated as a sphere, with the
// mass and scale length fitted to NGC 3198 together with its dark halo (G in kpc (km/s)² / M☉)
const G = 4.30091e-6, disk = { M: 2.6e10, Rs: 3.5 };
const vDisk = (R) => Math.sqrt((G * disk.M * (1 - (1 + R / disk.Rs) * Math.exp(-R / disk.Rs))) / R);
const radii = [0.001, 0.01, 0.03, ...d3.range(0.1, 46.01, 0.1)];

const widgets = {
  // the (Ωm,0, ΩΛ,0) plane of Lecture 7 with the Benchmark Model
  plane: (box) => {
    const C = colours(), extra = [];
    extra.push(Plot.dot([[benchmark.Om, benchmark.OL]], { symbol: "star", r: 6.5, fill: C.gold, stroke: C.bg, strokeWidth: 1 }));
    box.replaceChildren(snPlane(C, { font: css("--f-ui"), width: +(box.dataset.w ?? 400), height: +(box.dataset.h ?? 440), extra }));
  },

  // the main-sequence spectral types O to M with a typical mass each (in Ryden's mass ranges) and the
  // mass-to-light ratio for the O star, the Sun and the M star of the slide. Colours are the stars'
  // colours; sizes are schematic (log of the mass), not to scale.
  startypes: (box) => {
    const C = colours(), w = +(box.dataset.w ?? 500), h = +(box.dataset.h ?? 380), y0 = 170, gap = 10;
    const types = [["O", 60, "#9bb0ff", "0.003"], ["B", 6, "#aabfff"], ["A", 1.8, "#cad8ff"], ["F", 1.2, "#f8f7ff"],
      ["G", 1, "#fff4ea", "1 (Sun)"], ["K", 0.6, "#ffd2a1"], ["M", 0.1, "#ffb56c", "2000"]]
      .map(([t, M, fill, ml]) => ({ t, M, fill, ml, r: 14 + 38 * Math.log10(M / 0.1) / Math.log10(600) }));
    let x = (w - d3.sum(types, (d) => 2 * d.r) - gap * (types.length - 1)) / 2;
    for (const d of types) { d.x = x + d.r; x += 2 * d.r + gap; }
    const svg = d3.create("svg").attr("width", w).attr("height", h).style("font-family", css("--f-ui")).style("overflow", "visible");
    const text = (x, y, s, o = {}) => svg.append("text").attr("x", x).attr("y", y).attr("text-anchor", o.anchor ?? "middle")
      .attr("fill", o.fill ?? C.ink).attr("font-size", o.size ?? 18).attr("font-weight", o.weight ?? 400).text(s);
    svg.selectAll("circle").data(types).join("circle").attr("cx", (d) => d.x).attr("cy", y0).attr("r", (d) => d.r)
      .attr("fill", (d) => d.fill).attr("stroke", C.ink_soft).attr("stroke-width", 1);
    for (const d of types) {
      text(d.x, y0 - 70, d.t, { size: 24, weight: 700 });
      text(d.x, y0 + 80, String(d.M), { size: 16, fill: C.ink_soft });
      if (d.ml) text(d.t === "O" ? d.x - d.r : d.t === "M" ? d.x + d.r : d.x, y0 + 140, d.ml, { size: 17, weight: 700, fill: C.accent, anchor: d.t === "O" ? "start" : d.t === "M" ? "end" : "middle" });
    }
    text(types[0].x - types[0].r, y0 + 104, "typical mass (M☉)", { anchor: "start", size: 15, fill: C.ink_soft });
    const ml = text(types[0].x - types[0].r, y0 + 166, "mass-to-light ratio M/L", { anchor: "start", size: 15, fill: C.accent });
    ml.append("tspan").attr("baseline-shift", "sub").attr("font-size", 11).text("V");
    ml.append("tspan").text(" (M☉/L☉,V)");
    text(types[0].x - types[0].r, 40, "← hotter, brighter", { anchor: "start", size: 17, fill: C.ink_soft });
    text(types.at(-1).x + types.at(-1).r, 40, "cooler, fainter →", { anchor: "end", size: 17, fill: C.ink_soft });
    box.replaceChildren(svg.node());
  },

  // the Solar System as the Keplerian case: the planets' orbital speeds against their distance from the
  // Sun, with v = 29.8 km/s (R / 1 AU)^−½
  kepler: (box) => {
    const C = colours(), planets = [["Mercury", 0.387, 47.4], ["Venus", 0.723, 35.0], ["Earth", 1, 29.8], ["Mars", 1.524, 24.1],
      ["Jupiter", 5.203, 13.1], ["Saturn", 9.537, 9.7], ["Uranus", 19.19, 6.8], ["Neptune", 30.07, 5.4]];
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 440), height: +(box.dataset.h ?? 360), marginLeft: 50, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { domain: [0, 32], label: "distance from the Sun R (AU) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 55], label: "↑ orbital speed v (km/s)", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.line(d3.range(0.3, 32.01, 0.1), { x: (R) => R, y: (R) => 29.8 / Math.sqrt(R), stroke: C.accent, strokeWidth: 2.5, clip: true }),
        Plot.dot(planets, { x: (p) => p[1], y: (p) => p[2], r: 5, fill: C.ink }),
        Plot.text(planets.filter((p) => p[1] > 4 || p[0] === "Mercury"), { x: (p) => p[1], y: (p) => p[2], text: (p) => p[0], dx: 8, dy: -12, textAnchor: "start", fill: C.ink_soft }),
        Plot.text([[12, 30]], { text: () => "v ∝ 1/√R", fill: C.accent, fontWeight: 700, fontSize: 18 }),
      ],
    }, C.ink)));
  },

  // what we expect if the mass follows the light: an exponential disk treated as a sphere,
  // M(R) = M [1 − (1 + R/Rs) e^(−R/Rs)], on the axes of the NGC 3198 plot; far out v ∝ R^−½
  rotexpect: (box) => {
    const C = colours();
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 480), height: +(box.dataset.h ?? 360), marginLeft: 50, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { domain: [0, 46], label: "distance from the centre R (kpc) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 200], label: "↑ rotation speed v (km/s)", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.ruleX([disk.Rs], { stroke: C.ink_soft, strokeDasharray: "4 4" }),
        Plot.text([[disk.Rs, 190]], { text: () => "R", dx: 6, textAnchor: "start", fill: C.ink_soft, fontWeight: 700, fontSize: 18, fontStyle: "italic" }),
        Plot.text([[disk.Rs, 190]], { text: () => "s", dx: 18, dy: 5, textAnchor: "start", fill: C.ink_soft, fontWeight: 700, fontSize: 13, fontStyle: "italic" }),
        Plot.line(radii, { x: (R) => R, y: vDisk, stroke: C.gold, strokeWidth: 3, strokeDasharray: "7 5", strokeOpacity: 0.9 }),
        Plot.text([[32, 88]], { text: () => "expected: Keplerian fall", fill: C.gold, fontWeight: 700, fontSize: 18 }),
      ],
    }, C.ink)));
  },

  // the rotation curve of NGC 3198 (SPARC): the data, then the simple disk of the slide before (dashed),
  // then a pseudo-isothermal dark halo ρ0 / (1 + (R/Rc)²), then the total. Disk and halo were fitted
  // together to the data: M = 2.6e10 M☉ (Rs = 3.5 kpc fixed), ρ0 = 4.4e7 M☉ kpc⁻³, Rc = 3.06 kpc.
  // With data-steps, one layer per click.
  rotcurve: (box) => {
    const C = colours(), rho0 = 4.39e7, Rc = 3.06;
    const vHalo = (R) => Math.sqrt(4 * Math.PI * G * rho0 * Rc ** 2 * (1 - (Rc / R) * Math.atan(R / Rc)));
    const st = (i) => ("steps" in box.dataset ? `step-${i}` : undefined);
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 520), height: +(box.dataset.h ?? 380), marginLeft: 50, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { domain: [0, 46], label: "distance from the centre R (kpc) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 200], label: "↑ rotation speed v (km/s)", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.ruleX(ngc3198, { x: (d) => d[0], y1: (d) => d[1] - d[2], y2: (d) => d[1] + d[2], stroke: C.ink_soft, className: st(0) }),
        Plot.dot(ngc3198, { x: (d) => d[0], y: (d) => d[1], r: 3.5, fill: C.ink, className: st(0) }),
        Plot.line(radii, { x: (R) => R, y: vDisk, stroke: C.gold, strokeWidth: 3, strokeDasharray: "7 5", strokeOpacity: 0.9, className: st(1) }),
        Plot.text([[32, 88]], { text: () => "expected from the light", fill: C.gold, fontWeight: 700, fontSize: 18, className: st(1) }),
        Plot.line(radii.slice(1), { x: (R) => R, y: vHalo, stroke: C.accent, strokeWidth: 3, strokeDasharray: "2 4", className: st(2) }),
        Plot.text([[36, 112]], { text: () => "dark halo", fill: C.accent, fontWeight: 700, fontSize: 18, className: st(2) }),
        Plot.line(radii.slice(1), { x: (R) => R, y: (R) => Math.hypot(vDisk(R), vHalo(R)), stroke: C.hot, strokeWidth: 3, className: st(3) }),
        Plot.text([[36, 172]], { text: () => "total", fill: C.hot, fontWeight: 700, fontSize: 18, className: st(3) }),
      ],
    }, C.ink)));
    if ("steps" in box.dataset) showSteps(box);
  },

  // MOND for NGC 3198: the same disk as before (2.6e10 M☉, no halo), with μ(a/a0) a = aN (g, g0 on the slide) and the
  // simple interpolation μ(x) = x/(1 + x), so a = (aN/2)(1 + √(1 + 4a0/aN)). a0 = 1.2e-10 m/s² is
  // 3700 (km/s)²/kpc. Step 0: data and Newton (dashed); step 1: MOND.
  mond: (box) => {
    const C = colours(), a0 = 3700;
    const vMond = (R) => { const aN = vDisk(R) ** 2 / R; return Math.sqrt((aN / 2) * (1 + Math.sqrt(1 + (4 * a0) / aN)) * R); };
    const st = (i) => ("steps" in box.dataset ? `step-${i}` : undefined);
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 520), height: +(box.dataset.h ?? 380), marginLeft: 50, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { domain: [0, 46], label: "distance from the centre R (kpc) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 200], label: "↑ rotation speed v (km/s)", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.ruleX(ngc3198, { x: (d) => d[0], y1: (d) => d[1] - d[2], y2: (d) => d[1] + d[2], stroke: C.ink_soft }),
        Plot.dot(ngc3198, { x: (d) => d[0], y: (d) => d[1], r: 3.5, fill: C.ink }),
        Plot.line(radii, { x: (R) => R, y: vDisk, stroke: C.gold, strokeWidth: 3, strokeDasharray: "7 5", strokeOpacity: 0.9 }),
        Plot.text([[32, 88]], { text: () => "Newton, from the light", fill: C.gold, fontWeight: 700, fontSize: 18 }),
        Plot.line(radii.slice(1), { x: (R) => R, y: vMond, stroke: C.violet, strokeWidth: 3, className: st(1) }),
        Plot.text([[36, 178]], { text: () => "MOND", fill: C.violet, fontWeight: 700, fontSize: 18, className: st(1) }),
      ],
    }, C.ink)));
    if ("steps" in box.dataset) showSteps(box);
  },

  // the initial mass function of Ryden Fig. 7.1 (Chabrier): log-normal below 1 M☉ (Mc = 0.2, σ = 0.5),
  // power law M^−2.3 above, joined at 1 M☉; the mass ranges of the spectral types and brown dwarfs
  imf: (box) => {
    const C = colours(), Ms = d3.range(-2, 2.0001, 0.01).map((x) => 10 ** x);
    const logn = (M) => Math.exp(-((Math.log10(M) - Math.log10(0.2)) ** 2) / (2 * 0.5 ** 2)) / M;
    const chi = (M) => (M < 1 ? logn(M) : logn(1) * M ** -2.3);
    const types = [["brown dwarfs", 0.01, 0.08], ["M", 0.08, 0.45], ["K", 0.45, 0.8], ["G", 0.8, 1.04], ["F", 1.04, 1.4], ["A", 1.4, 2.1], ["B", 2.1, 18], ["O", 18, 100]];
    const marks = [
      Plot.ruleX(types.slice(1).map((t) => t[1]), { stroke: C.ink_soft, strokeDasharray: "2 4" }),
      Plot.text(types.slice(1), { x: (t) => Math.sqrt(t[1] * t[2]), y: 3e-4, text: (t) => t[0], fill: C.ink_soft, fontWeight: 700 }),
      Plot.text([types[0]], { x: 0.0105, y: 3e-4, text: () => "brown dwarfs", textAnchor: "start", fill: C.ink_soft, fontStyle: "italic" }),
      Plot.line(Ms, { x: (M) => M, y: chi, stroke: C.accent, strokeWidth: 3, clip: true }),
    ];
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 500), height: +(box.dataset.h ?? 380), marginLeft: 60, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { type: "log", domain: [0.01, 100], tickFormat: (d) => String(d), label: "mass M (M☉) →", labelAnchor: "right", labelArrow: "none" },
      y: { type: "log", domain: [1e-4, 100], tickFormat: pow, label: "↑ number of stars per unit mass, χ(M)", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
  },

  // the energy content of the Benchmark Model today as a pie: Λ, dark matter and baryons (radiation,
  // Ωr,0 ≈ 10⁻⁴, is too thin to see). Slices start at 12 o'clock and go clockwise.
  pie: (box) => {
    const C = colours(), w = +(box.dataset.w ?? 380), r = w / 2 - 8, bary = 0.048;
    const parts = [
      { name: "dark matter", f: benchmark.Om - bary, fill: C.accent },
      { name: "baryons", f: bary, fill: C.gold },
      { name: "dark energy (Λ)", f: benchmark.OL, fill: C.good },
    ];
    const arcs = d3.pie().sort(null).value((p) => p.f)(parts);
    const arc = d3.arc().innerRadius(0).outerRadius(r);
    const svg = d3.create("svg").attr("width", w).attr("height", w).attr("viewBox", [-w / 2, -w / 2, w, w])
      .style("font-family", css("--f-ui")).style("overflow", "visible");
    svg.selectAll("path").data(arcs).join("path").attr("d", arc).attr("fill", (a) => a.data.fill)
      .attr("stroke", C.bg).attr("stroke-width", 2);
    for (const a of arcs) {
      const pct = `${Math.round(100 * a.data.f)}%`, small = a.data.f < 0.1;
      const [x, y] = small ? d3.arc().innerRadius(r + 14).outerRadius(r + 14).centroid(a) : d3.arc().innerRadius(0).outerRadius(r * 0.95).centroid(a);
      const t = svg.append("text").attr("x", x).attr("y", y).attr("text-anchor", small ? "start" : "middle")
        .attr("fill", small ? C.ink : "#fff").attr("font-weight", 700);
      t.append("tspan").attr("x", x).attr("dy", "-0.15em").attr("font-size", 30).text(pct);
      t.append("tspan").attr("x", x).attr("dy", "1.2em").attr("font-size", 19).text(a.data.name);
    }
    box.replaceChildren(svg.node());
  },

  // the virial theorem, animated: one star on a circular orbit around a central mass (top), and, from the
  // first click, a cluster of 40 galaxies on random bound orbits in a smooth Plummer potential (bottom,
  // G M = a = 1). The bars are running averages of 2K and −W (W from the virial, Σ m r·∇Φ): they jump
  // around but settle to the same length. With data-star, only the star. Draws only while its slide is
  // shown; the PDF gets one frame.
  virial: (box) => {
    box._stop?.();
    const C = colours(), W = +(box.dataset.w ?? 380), H = +(box.dataset.h ?? 520), pdf = /print-pdf/.test(location.search), starOnly = "star" in box.dataset;
    const dpr = window.devicePixelRatio || 1, cv = document.createElement("canvas");
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    const g = cv.getContext("2d"); g.scale(dpr, dpr);
    const font = (px, w = 600) => `${w} ${px}px ${css("--f-ui")}`;
    const arrow = (x, y, dx, dy, colour) => {
      const L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      g.strokeStyle = g.fillStyle = colour; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx - 8 * ux, y + dy - 8 * uy); g.stroke();
      g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx - 11 * ux - 6 * uy, y + dy - 11 * uy + 6 * ux);
      g.lineTo(x + dx - 11 * ux + 6 * uy, y + dy - 11 * uy - 6 * ux); g.fill();
    };
    // the galaxies: Plummer radii, speeds of 0.3 to 1.1 times the circular speed in random directions, bound
    const rng = d3.randomLcg(7), acc = ([x, y]) => { const f = -1 / (x * x + y * y + 1) ** 1.5; return [f * x, f * y]; };
    const gals = d3.range(40).map(() => {
      const r = 1 / Math.sqrt((0.05 + 0.8 * rng()) ** (-2 / 3) - 1), th = 2 * Math.PI * rng(), ph = 2 * Math.PI * rng();
      const vc = r / (r * r + 1) ** 0.75, v = Math.min(vc * (0.3 + 0.8 * rng()), 0.95 * Math.sqrt(2 / Math.sqrt(r * r + 1)));
      return { x: [r * Math.cos(th), r * Math.sin(th)], v: [v * Math.cos(ph), v * Math.sin(ph)] };
    });
    const step = (dt) => { for (const p of gals) {
      let a = acc(p.x); p.v[0] += 0.5 * dt * a[0]; p.v[1] += 0.5 * dt * a[1];
      p.x[0] += dt * p.v[0]; p.x[1] += dt * p.v[1];
      a = acc(p.x); p.v[0] += 0.5 * dt * a[0]; p.v[1] += 0.5 * dt * a[1];
    } };
    const energies = () => [d3.sum(gals, (p) => p.v[0] ** 2 + p.v[1] ** 2),
      d3.sum(gals, ({ x }) => { const r2 = x[0] ** 2 + x[1] ** 2; return r2 / (r2 + 1) ** 1.5; })];
    let avg = energies(), t = 0;
    if (pdf) for (let i = 0; i < 4000; i++) { step(0.02); const e = energies(); avg = avg.map((m, k) => m + (e[k] - m) / 300); }

    const draw = (cluster) => {
      g.clearRect(0, 0, W, H);
      // top: the star
      const cx = W / 2, cy = 115, R = 80, th = 0.6 * t;
      g.strokeStyle = C.edge; g.lineWidth = 1.5; g.setLineDash([4, 5]);
      g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.gold; g.beginPath(); g.arc(cx, cy, 14, 0, 2 * Math.PI); g.fill();
      g.fillStyle = C.ink; g.font = font(15); g.textAlign = "center"; g.fillText("M", cx, cy + 34);
      const sx = cx + R * Math.cos(th), sy = cy - R * Math.sin(th);
      arrow(sx, sy, -50 * Math.sin(th), -50 * Math.cos(th), C.hot);
      arrow(sx, sy, -40 * Math.cos(th), 40 * Math.sin(th), C.accent);
      g.fillStyle = C.ink; g.beginPath(); g.arc(sx, sy, 6, 0, 2 * Math.PI); g.fill();
      g.font = font(16); g.textAlign = "left";
      g.fillStyle = C.hot; g.fillText("speed v", 10, 22);
      g.fillStyle = C.accent; g.fillText("gravity", 10, 42);
      if (!starOnly) { g.fillStyle = C.ink_soft; g.font = font(15, 500); g.textAlign = "right"; g.fillText("one star", W - 10, 22); }
      if (!cluster || starOnly) return;
      // bottom: the cluster
      const ox = W / 2, oy = 345, k = 48;
      g.save(); g.beginPath(); g.rect(0, 232, W, 228); g.clip();
      const glow = g.createRadialGradient(ox, oy, 0, ox, oy, 2.2 * k);
      glow.addColorStop(0, C.accent + "55"); glow.addColorStop(1, C.accent + "00");
      g.fillStyle = glow; g.beginPath(); g.arc(ox, oy, 2.2 * k, 0, 2 * Math.PI); g.fill();
      for (const p of gals) {
        const x = ox + k * p.x[0], y = oy - k * p.x[1];
        g.strokeStyle = C.hot; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30 * p.v[0], y - 30 * p.v[1]); g.stroke();
        g.fillStyle = C.gold; g.beginPath(); g.arc(x, y, 4.5, 0, 2 * Math.PI); g.fill();
      }
      g.restore();
      g.fillStyle = C.ink_soft; g.font = font(15, 500); g.textAlign = "right"; g.fillText("a cluster: random orbits", W - 10, 250);
      // bars: running averages of 2K and −W
      const max = 1.25 * Math.max(...avg), bw = W - 70;
      [["2K", avg[0], C.hot], ["−W", avg[1], C.accent]].forEach(([label, val, col], i) => {
        const y = 468 + 26 * i;
        g.fillStyle = col; g.fillRect(50, y, bw * val / max, 18);
        g.font = font(16); g.textAlign = "right"; g.fillText(label, 42, y + 15);
      });
    };
    let raf, last;
    const frame = (ms) => {
      raf = requestAnimationFrame(frame);
      const sec = box.closest("section");
      if (pdf) { if (!last) { t = 1.2; draw(true); last = 1; } return; }
      if (!sec.classList.contains("present")) return;
      const dt = last ? Math.min((ms - last) / 1000, 0.05) : 0; last = ms; t += dt;
      for (let i = 0; i < 3; i++) { step(dt * 2 / 3 * 1.5); const e = energies(); avg = avg.map((m, j) => m + (e[j] - m) * dt / 4); }
      draw(sec.querySelector(".fragment.visible") !== null);
    };
    box._stop = () => cancelAnimationFrame(raf);
    box.replaceChildren(cv);
    raf = requestAnimationFrame(frame);
  },

  // the Bullet Cluster, animated: two clusters fly through each other. The dark matter (blue) and the
  // galaxies (dots) barely interact and pass straight through; the hot gas (red) collides, is slowed
  // down and stays near the middle. Loops while its slide is shown; the PDF gets the final frame.
  bullet: (box) => {
    box._stop?.();
    const C = colours(), W = +(box.dataset.w ?? 520), H = +(box.dataset.h ?? 300), pdf = /print-pdf/.test(location.search);
    const dpr = window.devicePixelRatio || 1, cv = document.createElement("canvas");
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    const g = cv.getContext("2d"); g.scale(dpr, dpr);
    const font = (px, w = 600) => `${w} ${px}px ${css("--f-ui")}`;
    const blob = (x, y, rx, ry, colour, alpha) => {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, d3.color(colour).copy({ opacity: alpha }).formatRgb());
      grad.addColorStop(1, d3.color(colour).copy({ opacity: 0 }).formatRgb());
      g.save(); g.translate(x, y); g.scale(rx, ry); g.fillStyle = grad;
      g.beginPath(); g.arc(0, 0, 1, 0, 2 * Math.PI); g.fill(); g.restore();
    };
    // the main cluster (left, bigger) and the "bullet" (right, smaller); galaxies at fixed offsets
    const rng = d3.randomLcg(3), cy = H / 2 + 14;
    const clusters = [{ dir: 1, r: 62, n: 22 }, { dir: -1, r: 42, n: 12 }].map((c) => ({
      ...c, gals: d3.range(c.n).map(() => { const r = c.r * 0.7 * Math.sqrt(rng()), th = 2 * Math.PI * rng(); return [r * Math.cos(th), r * Math.sin(th)]; }),
    }));
    // s from 0 to 1: the dark matter moves at constant speed; the gas follows until the clusters touch,
    // then moves at a third of the speed
    const xDM = (c, s) => W / 2 - c.dir * (W * 0.34) * (1 - 2 * s);
    const xGas = (c, s) => { const x = xDM(c, s), touch = W / 2 - c.dir * 50, past = c.dir * (x - touch); return past > 0 ? touch + c.dir * past * 0.3 : x; };
    const draw = (s) => {
      g.clearRect(0, 0, W, H);
      for (const c of clusters) blob(xDM(c, s), cy, c.r * 1.3, c.r * 1.3, C.cool, 0.75);
      for (const c of clusters) {
        const squash = Math.max(0.7, 1 - 0.3 * Math.min(1, Math.abs(xGas(c, s) - xDM(c, s)) / 90));
        blob(xGas(c, s), cy, c.r * squash, c.r * 1.05, C.hot, 0.8);
      }
      g.fillStyle = C.ink;
      for (const c of clusters) for (const [dx, dy] of c.gals) { g.beginPath(); g.arc(xDM(c, s) + dx, cy + dy, 3, 0, 2 * Math.PI); g.fill(); }
      // legend
      g.font = font(16); g.textAlign = "left";
      [["dark matter (from lensing)", C.cool], ["hot gas (X-rays)", C.hot], ["galaxies", C.ink]].forEach(([label, col], i) => {
        const x = 4 + [0, 246, 406][i];
        g.fillStyle = col; g.beginPath(); g.arc(x + 7, 16, 7, 0, 2 * Math.PI); g.fill();
        g.fillStyle = C.ink; g.fillText(label, x + 20, 22);
      });
    };
    let raf, last, t = 0;
    const period = 7, hold = 2;
    const frame = (ms) => {
      raf = requestAnimationFrame(frame);
      if (pdf) { if (!last) { draw(1); last = 1; } return; }
      if (!box.closest("section").classList.contains("present")) { last = undefined; t = 0; return; }
      const dt = last ? Math.min((ms - last) / 1000, 0.05) : 0; last = ms; t = (t + dt) % (period + hold);
      draw(Math.min(t / period, 1));
    };
    box._stop = () => cancelAnimationFrame(raf);
    box.replaceChildren(cv);
    raf = requestAnimationFrame(frame);
  },

  // the matter census of this lecture as bars of Ω0, from the stars up to all the matter (Benchmark),
  // split into baryons and dark matter, and Λ. With data-steps, one row per click.
  census: (box) => {
    const C = colours(), steps = "steps" in box.dataset;
    const rows = [
      { y: "stars", parts: [[0, 0.003, C.gold]], text: "Ω★ ≈ 0.003" },
      { y: "baryons", parts: [[0, 0.048, C.gold]], text: "Ωbary ≈ 0.048" },
      { y: "clusters", parts: [[0, 0.03, C.gold], [0.03, 0.2, C.accent]], text: "Ωclus ≳ 0.2: mostly dark matter" },
      { y: "all matter", parts: [[0, 0.048, C.gold], [0.048, 0.31, C.accent]], text: "Ωm ≈ 0.31: 0.05 baryons + 0.26 dark matter" },
      { y: "Λ", parts: [[0, 0.69, C.good]], text: "ΩΛ ≈ 0.69" },
    ];
    const marks = rows.flatMap((r, i) => {
      const step = steps ? i : 0;
      return [
        Plot.rectX(r.parts, { x1: (p) => p[0], x2: (p) => p[1], y: () => r.y, fill: (p) => p[2], className: `step-${step}` }),
        Plot.text([r], { x: (d) => d.parts.at(-1)[1], y: "y", text: "text", dx: 8, textAnchor: "start", fill: C.ink, fontWeight: 700, className: `step-${step}` }),
      ];
    });
    box.replaceChildren(Plot.plot({
      width: +(box.dataset.w ?? 640), height: +(box.dataset.h ?? 300), marginLeft: 120, marginBottom: 46, marginTop: 20, marginRight: 20, style: style(C, "20px"),
      x: { domain: [0, 1], label: "density parameter today, Ω₀ →", labelAnchor: "right", labelArrow: "none", grid: true },
      y: { domain: rows.map((r) => r.y), label: null, padding: 0.3 },
      marks,
    }));
    if (steps) showSteps(box);
  },
};

for (const box of document.querySelectorAll(".w-fig[data-widget]")) {
  if (!widgets[box.dataset.widget]) continue; // a figure of another lecture's widgets (Lecture 14 loads several)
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
