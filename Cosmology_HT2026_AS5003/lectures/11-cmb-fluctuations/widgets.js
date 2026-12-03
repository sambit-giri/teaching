// Lecture 11 widgets. Each slide with a widget has a figure box <div class="w-fig" data-widget="name">
// and inputs with a data-k="name" attribute; the widget redraws when an input changes and when the
// light/dark theme is switched. A <button data-k="name"> counts its clicks (a new random seed). Charts use
// Observable Plot and d3 (from the CDN); the sky maps use d3-geo-projection (also from the CDN).
import { c_kms } from "../../_shared/cosmo.js";
import { showSteps } from "../../_shared/models.js";
import { snPlane, grid } from "../../_shared/supernovae.js";
import { withAxes } from "../../_shared/plot.js";
import { planckTT, model } from "./data.js";

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colours = () => Object.fromEntries(["ink", "ink-soft", "accent", "hot", "cool", "good", "gold", "violet", "edge", "bg"].map((k) => [k.replace("-", "_"), css(`--${k}`)]));
const style = (C, fontSize = "16px") => ({ background: "transparent", color: C.ink, fontSize, fontFamily: css("--f-ui") });
const fill = (box, v) => { for (const el of box.closest("section").querySelectorAll("[data-v]")) el.textContent = v[el.dataset.v] ?? ""; };
const canvas = (W, H) => {
  const dpr = window.devicePixelRatio || 1, cv = document.createElement("canvas");
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  return [cv, g];
};
// cool (below the mean) to hot (above), for a value v in [−1, 1]
const diverging = (C) => { const lo = d3.interpolateRgb(C.cool, "#f4f1ea"), hi = d3.interpolateRgb("#f4f1ea", C.hot); return (v) => (v < 0 ? lo(1 + Math.max(v, -1)) : hi(Math.min(v, 1))); };

// ---- the power spectrum ----

// the multipole axis on a log scale, as Ryden Fig. 8.6, and ΔT in μK
const lAxis = { type: "log", domain: [2, 2500], ticks: [2, 10, 100, 1000], tickFormat: (d) => String(d), label: "multipole l →", labelAnchor: "right", labelArrow: "none" };
const dTAxis = (top = 90) => ({ domain: [0, top], label: "↑ ΔT (μK)", labelAnchor: "top", labelArrow: "none" });
const curve = (ys, scale = 1) => model.l.map((l, i) => [l * scale, ys[i]]);
const planckMarks = (C, r = 2.5) => [
  Plot.ruleX(planckTT, { x: (d) => d[0], y1: (d) => d[2], y2: (d) => d[3], stroke: C.ink, strokeWidth: 1.5 }),
  Plot.dot(planckTT, { x: (d) => d[0], y: (d) => d[1], r, fill: C.ink }),
];
// the first three acoustic peaks of the model: local maxima above l = 100
const peaks = (() => {
  const out = [], y = model.base;
  for (let i = 1; i < y.length - 1 && out.length < 3; i++) if (model.l[i] > 100 && y[i] > y[i - 1] && y[i] >= y[i + 1]) out.push([model.l[i], y[i]]);
  return out;
})();
// ΔT of the model at any l (linear interpolation in log l)
const dTat = (l, ys = model.base) => {
  const ls = model.l, i = Math.min(Math.max(d3.bisectLeft(ls, l), 1), ls.length - 1), f = (Math.log(l) - Math.log(ls[i - 1])) / (Math.log(ls[i]) - Math.log(ls[i - 1]));
  return ys[i - 1] + (ys[i] - ys[i - 1]) * Math.min(Math.max(f, 0), 1);
};

// the comoving distance to last scattering Sκ(r) = dA (1 + zls) in Mpc, for matter + radiation + Λ +
// curvature with H0 = 100 h km/s/Mpc (Simpson's rule in ln a). NaN for a universe without a Big Bang
// or one where last scattering is beyond the antipode of a closed universe.
const zls = 1090, Orad = (h) => 4.18e-5 / h ** 2; // photons and three neutrinos
function DM(Om, OL, h) {
  const Or = Orad(h), Ok = 1 - Om - OL - Or, n = 400, x0 = -Math.log(1 + zls), dx = -x0 / n;
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const a = Math.exp(x0 + i * dx), E2 = Or / a ** 4 + Om / a ** 3 + Ok / a ** 2 + OL;
    if (!(E2 > 0)) return NaN;
    s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) / (a * Math.sqrt(E2));
  }
  const r = (s * dx) / 3, k = Math.sqrt(Math.abs(Ok));
  if (Ok < 0 && k * r > Math.PI) return NaN;
  return (c_kms / (100 * h)) * (Ok > 1e-8 ? Math.sinh(k * r) / k : Ok < -1e-8 ? Math.sin(k * r) / k : r);
}
// the Planck best fit of data.js, flat
const fit = { h: 0.6736, Om: 0.315 };

// ---- the sky patch ----

// in-place radix-2 FFT of the complex array (re, im) of length n; inverse with sign = +1
function fft(re, im, sign = -1) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}
// 2D FFT of N × N arrays (row-major): rows, then columns
function fft2(re, im, N, sign) {
  const r = new Float64Array(N), i = new Float64Array(N);
  for (let y = 0; y < N; y++) { const o = y * N; r.set(re.subarray(o, o + N)); i.set(im.subarray(o, o + N)); fft(r, i, sign); re.set(r, o); im.set(i, o); }
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) { r[y] = re[y * N + x]; i[y] = im[y * N + x]; }
    fft(r, i, sign);
    for (let y = 0; y < N; y++) { re[y * N + x] = r[y]; im[y * N + x] = i[y]; }
  }
}
const patch = { N: 128, deg: 20 }; // a 20° × 20° patch of sky, 128 × 128 pixels (9.4′ each)
const bands = { all: [2, 5000], large: [2, 160], first: [150, 320], small: [400, 5000] };

// ---- the spherical harmonics ----

// the real spherical harmonic of degree l and order m (unnormalized: the map is scaled to its maximum):
// the associated Legendre function Pl^|m|(cos θ) by the standard recursion, times cos(mφ) or sin(|m|φ)
function ylm(l, m, theta, phi) {
  const am = Math.abs(m), x = Math.cos(theta), sx = Math.sin(theta);
  let pmm = 1;
  for (let i = 1; i <= am; i++) pmm *= (2 * i - 1) * sx;
  let p = pmm;
  if (l > am) {
    let p1 = x * (2 * am + 1) * pmm, p0 = pmm;
    p = p1;
    for (let ll = am + 2; ll <= l; ll++) { p = ((2 * ll - 1) * x * p1 - (ll + am - 1) * p0) / (ll - am); p0 = p1; p1 = p; }
  }
  return p * (m > 0 ? Math.cos(am * phi) : m < 0 ? Math.sin(am * phi) : 1);
}

const widgets = {
  // the Planck temperature power spectrum ΔT(l) with the CAMB model of the Planck best fit. data-marks
  // lists extra marks: "scales" (the angles θ ≈ 180°/l), "horizon" (lhor ≈ 160), "plateau" (the
  // Sachs–Wolfe plateau) and "peaks", each as name:k to show it after k groups of clicks (with data-steps)
  spectrum: (box) => {
    const C = colours(), steps = "steps" in box.dataset;
    const at = Object.fromEntries((box.dataset.marks ?? "").split(",").filter(Boolean).map((m) => [m.split(":")[0], +(m.split(":")[1] ?? 0)]));
    const list = Object.keys(at), step = (name) => `step-${steps ? at[name] : 0}`;
    const extra = {
      scales: () => [
        Plot.text([[10, 88], [100, 88], [1000, 88]], { text: (d) => `θ ≈ ${+(180 / d[0]).toPrecision(2)}°`, fill: C.ink_soft, className: step("scales") }),
        Plot.ruleX([10, 100, 1000], { y1: 82, y2: 85, stroke: C.ink_soft, className: step("scales") }),
        Plot.text([[2.3, 97]], { text: () => "← larger spots", fill: C.ink, fontWeight: 700, textAnchor: "start", className: step("scales") }),
        Plot.text([[2400, 97]], { text: () => "smaller spots →", fill: C.ink, fontWeight: 700, textAnchor: "end", className: step("scales") }),
      ],
      horizon: () => [
        Plot.ruleX([160], { y1: 0, y2: 80, stroke: C.ink_soft, strokeWidth: 2, strokeDasharray: "3 5", className: step("horizon") }),
        Plot.text([[160, 6]], { text: () => "horizon at last scattering, l ≈ 160", fill: C.ink_soft, fontWeight: 700, textAnchor: "end", dx: -8, className: step("horizon") }),
      ],
      plateau: () => [
        Plot.ruleY([30], { x1: 2, x2: 40, stroke: C.accent, strokeWidth: 4, className: step("plateau") }),
        Plot.text([[2.3, 58]], { text: () => "Sachs–Wolfe plateau", fill: C.accent, fontWeight: 700, textAnchor: "start", className: step("plateau") }),
      ],
      peaks: () => [
        Plot.dot(peaks, { r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1.5, className: step("peaks") }),
        // 1st above its dot, 2nd to the left of its dot, 3rd to the right
        ...[["1st peak", "middle", 0], ["2nd", "end", -10], ["3rd", "start", 10]].map(([text, textAnchor, dx], i) =>
          Plot.text([peaks[i]], { text: () => text, textAnchor, dx, dy: -18, fill: C.gold, fontWeight: 700, className: step("peaks") })),
      ],
    };
    const marks = [
      Plot.line(curve(model.base), { stroke: C.hot, strokeWidth: 3 }),
      ...planckMarks(C),
      ...list.flatMap((k) => extra[k]()),
    ];
    const top = list.includes("scales") ? 102 : 90;
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560), height: +(box.dataset.h ?? 380), marginLeft: 56, marginBottom: 46, marginTop: 28, marginRight: 20, style: style(C),
      x: lAxis, y: { ...dTAxis(top), ticks: [0, 20, 40, 60, 80] },
      marks,
    }, C.ink)));
    if (steps) showSteps(box);
  },

  // the same physics in a curved universe: Ω0 = data-k="O0", with H0 and Ωm,0 of the best fit and ΩΛ,0
  // adjusted. The sound horizon is the same, so the whole spectrum shifts in l by the ratio of the
  // distances to last scattering, Sκ(r)/r. Checked against CAMB with curvature: the first peak at l = 190
  // for Ω0 = 1.1 and at l = 250 for Ω0 = 0.9.
  curvature: (box, s) => {
    const C = colours(), O0 = s.O0, { h, Om } = fit;
    const k = DM(Om, O0 - Om - Orad(h), h) / DM(Om, 1 - Om - Orad(h), h);
    const marks = [
      Plot.line(curve(model.base), { stroke: C.ink_soft, strokeWidth: 7, strokeOpacity: 0.25 }),
      ...planckMarks(C, 2),
      Plot.line(curve(model.base, k).filter((d) => d[0] >= 2 && d[0] <= 2500), { stroke: C.hot, strokeWidth: 3 }),
    ];
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560), height: +(box.dataset.h ?? 380), marginLeft: 56, marginBottom: 46, marginTop: 28, marginRight: 20, style: style(C),
      x: lAxis, y: { ...dTAxis(), ticks: [0, 20, 40, 60, 80] }, marks,
    }, C.ink)));
    fill(box, { O0: O0.toFixed(2), peak: (peaks[0][0] * k).toFixed(0),
      shape: Math.abs(O0 - 1) < 0.005 ? "flat" : O0 > 1 ? "closed: spots look bigger" : "open: spots look smaller" });
  },

  // the spectrum for a baryon-to-photon ratio η = data-k="eta" × 10⁻¹⁰ (CAMB, interpolated between the
  // models of data.js), with the best fit faint behind it; and Ωbary,0 = η nγ,0 mp c²/εc,0 for h = 0.68
  eta: (box, s) => {
    const C = colours(), e = s.eta, i = Math.min(Math.max(Math.floor(e) - 2, 0), model.eta.length - 2), f = e - model.eta[i];
    const ys = model.byEta[i].map((y, j) => y + (model.byEta[i + 1][j] - y) * f);
    const marks = [
      Plot.line(curve(model.base), { stroke: C.ink_soft, strokeWidth: 7, strokeOpacity: 0.25 }),
      ...planckMarks(C, 2),
      Plot.line(curve(ys), { stroke: C.hot, strokeWidth: 3 }),
    ];
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560), height: +(box.dataset.h ?? 380), marginLeft: 56, marginBottom: 46, marginTop: 28, marginRight: 20, style: style(C),
      x: { ...lAxis, type: "linear", domain: [0, 1500], ticks: [0, 250, 500, 750, 1000, 1250, 1500], tickFormat: (d) => String(d) },
      y: { ...dTAxis(100), ticks: [0, 20, 40, 60, 80, 100] }, marks,
    }, C.ink)));
    fill(box, { eta: e.toFixed(1), Ob: (e * 3.651e-3 / 0.68 ** 2).toFixed(3) });
  },

  // the (Ωm,0, ΩΛ,0) plane of Lecture 7 with the supernovae, plus the universes in which the sound horizon
  // looks as big as Planck sees it: the same distance to last scattering Sκ(r) as the best fit (within 3%),
  // with Ωm,0 h² = 0.143 fixed by the heights of the peaks. With data-steps: the CMB band, then the
  // Benchmark Model, one per click.
  plane: (box) => {
    const C = colours(), steps = "steps" in box.dataset, n = 2 * grid.n - 1;
    widgets.cmbGrid ??= (() => {
      const D0 = DM(fit.Om, 1 - fit.Om - Orad(fit.h), fit.h), v = new Float64Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const Om = Math.max(grid.m[0] + ((grid.m[1] - grid.m[0]) * i) / (n - 1), 0.005), OL = grid.l[0] + ((grid.l[1] - grid.l[0]) * j) / (n - 1);
        const d = DM(Om, OL, Math.sqrt(0.143 / Om));
        v[j * n + i] = isFinite(d) ? -Math.abs(d / D0 - 1) : -1;
      }
      return Array.from(v);
    })();
    const s1 = steps ? "step-1" : "step-0", s2 = steps ? "step-2" : "step-0";
    const extra = [
      Plot.contour(widgets.cmbGrid, { width: n, height: n, x1: grid.m[0], x2: grid.m[1], y1: grid.l[0], y2: grid.l[1], thresholds: [-0.03], fill: C.hot, fillOpacity: 0.35, stroke: C.hot, strokeWidth: 2, className: s1 }),
      Plot.text([[0.9, 0.02]], { text: () => "CMB peaks", fill: C.hot, fontWeight: 700, textAnchor: "start", className: s1 }),
      Plot.dot([[0.31, 0.69]], { symbol: "star", r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1, className: s2 }),
      Plot.text([[0.31, 0.69]], { text: () => "Benchmark", fill: C.gold, fontWeight: 700, textAnchor: "start", dx: 12, dy: 14, className: s2 }),
    ];
    box.replaceChildren(snPlane(C, { font: css("--f-ui"), width: +(box.dataset.w ?? 420), height: +(box.dataset.h ?? 460), extra }));
    if (steps) showSteps(box);
  },

  // a 1D signal as a sum of sine waves (Fourier): the first data-k="N" of 20 waves with fixed amplitudes
  // and random phases (button data-k="seed": new phases), on top of the sum of all 20 (faint); below, the
  // amplitudes Ai: the same for every choice of phases
  fourier: (box, s) => {
    const C = colours(), W = +(box.dataset.w ?? 560), H = +(box.dataset.h ?? 400), N = s.N, M = 20;
    const A = d3.range(1, M + 1).map((i) => 1 / (1 + ((i - 6) / 2.5) ** 2));
    const rnd = d3.randomLcg(7 + 13 * (s.seed ?? 0)), phi = A.map(() => 2 * Math.PI * rnd());
    const xs = d3.range(0, 1.0001, 0.002), S = (x, k) => d3.sum(A.slice(0, k), (a, i) => a * Math.sin(2 * Math.PI * (i + 1) * x - phi[i]));
    const top = Plot.plot(withAxes({
      width: W, height: Math.round(H * 0.58), marginLeft: 50, marginBottom: 40, marginTop: 24, marginRight: 16, style: style(C),
      x: { domain: [0, 1], ticks: [0, 0.5, 1], label: "position x / L →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [-4.2, 4.2], ticks: [], label: "↑ signal S(x)", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.ruleY([0], { stroke: C.edge }),
        Plot.line(xs, { x: (x) => x, y: (x) => S(x, M), stroke: C.ink_soft, strokeWidth: 6, strokeOpacity: 0.3 }),
        Plot.line(xs, { x: (x) => x, y: (x) => S(x, N), stroke: C.hot, strokeWidth: 2.5 }),
      ],
    }, C.ink));
    const bottom = Plot.plot(withAxes({
      width: W, height: H - Math.round(H * 0.58), marginLeft: 50, marginBottom: 40, marginTop: 14, marginRight: 16, style: style(C),
      x: { domain: [0.5, M + 0.5], ticks: [1, 5, 10, 15, 20], label: "wave number i (wavelength L/i) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 1.1], ticks: [], label: "↑ amplitude Ai", labelAnchor: "top", labelArrow: "none" },
      marks: [Plot.rectY(A.map((a, i) => [i + 1, a]), { x1: (d) => d[0] - 0.38, x2: (d) => d[0] + 0.38, y: (d) => d[1], fill: (d) => (d[0] <= N ? C.hot : C.edge) })],
    }, C.ink));
    const wrap = document.createElement("div");
    wrap.append(top, bottom);
    box.replaceChildren(wrap);
    fill(box, { N });
  },

  // a real spherical harmonic Ylm on the sky in the Mollweide projection (Lecture 10), for l = data-k="l"
  // and m = data-k="m" (the m slider is limited to −l…l); hot above zero, cool below
  ylm: (box, s) => {
    const C = colours(), W = +(box.dataset.w ?? 600), H = +(box.dataset.h ?? 300), l = s.l;
    const mIn = box.closest("section").querySelector("[data-k='m']");
    mIn.min = -l; mIn.max = l;
    const m = Math.max(-l, Math.min(l, s.m));
    if (+mIn.value !== m) mIn.value = m;
    const proj = d3.geoMollweide().fitExtent([[4, 4], [W - 4, H - 4]], { type: "Sphere" });
    // the longitude and latitude of each pixel (every 2 px), computed once per box
    if (!box._sky || box._sky.W !== W) {
      const pts = [];
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
        const p = proj.invert([x + 1, y + 1]);
        if (p && Math.abs(p[0]) <= 180 && proj(p) && Math.hypot(proj(p)[0] - x - 1, proj(p)[1] - y - 1) < 0.5) pts.push([x, y, (90 - p[1]) * Math.PI / 180, p[0] * Math.PI / 180]);
      }
      box._sky = { W, pts };
    }
    const vals = box._sky.pts.map((p) => ylm(l, m, p[2], p[3])), max = d3.max(vals, Math.abs) || 1, col = diverging(C);
    const [cv, g] = canvas(W, H);
    box._sky.pts.forEach((p, i) => { g.fillStyle = col(vals[i] / max); g.fillRect(p[0], p[1], 2, 2); });
    const path = d3.geoPath(proj, g);
    g.beginPath(); path(d3.geoGraticule10()); g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 1; g.stroke();
    g.beginPath(); path({ type: "Sphere" }); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke();
    box.replaceChildren(cv);
    fill(box, { l, m, theta: l === 0 ? "the whole sky" : `about ${Math.round(180 / l)}°` });
  },

  // a 20° × 20° patch of a random sky with the spectrum of the model (a Gaussian random field, flat sky:
  // l = 2π/wavelength), keeping only the multipoles of select data-k="band"; button data-k="seed": a
  // new sky. Beside it, the spectrum with that band shaded. Each band is scaled to its own range of
  // colours, so the small spots are visible even though they are fainter.
  patch: (box, s) => {
    const C = colours(), { N, deg } = patch, P = +(box.dataset.p ?? 330), seed = s.seed ?? 0, [l1, l2] = bands[s.band ?? "all"];
    if (box._seed !== seed) {
      const rnd = d3.randomNormal.source(d3.randomLcg(11 + 17 * seed))(), re = new Float64Array(N * N), im = new Float64Array(N * N);
      for (let i = 0; i < N * N; i++) re[i] = rnd();
      fft2(re, im, N, -1);
      box._noise = [re, im]; box._seed = seed;
    }
    const [n0, n1] = box._noise, re = Float64Array.from(n0), im = Float64Array.from(n1), dl = 360 / deg;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const kx = x <= N / 2 ? x : x - N, ky = y <= N / 2 ? y : y - N, l = dl * Math.hypot(kx, ky);
      const amp = l < l1 || l > l2 || l < 2 ? 0 : dTat(Math.min(l, 2500)) / Math.sqrt(l * (l + 1));
      re[y * N + x] *= amp; im[y * N + x] *= amp;
    }
    fft2(re, im, N, 1);
    const rms = Math.sqrt(d3.mean(re, (v) => v * v)) || 1, col = diverging(C);
    const small = document.createElement("canvas"); small.width = small.height = N;
    const sg = small.getContext("2d"), img = sg.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const c = d3.rgb(col(re[i] / (2.5 * rms)));
      img.data.set([c.r, c.g, c.b, 255], 4 * i);
    }
    sg.putImageData(img, 0, 0);
    const [cv, g] = canvas(P, P);
    g.imageSmoothingEnabled = true; g.drawImage(small, 0, 0, P, P);
    g.strokeStyle = C.ink; g.lineWidth = 1.5; g.strokeRect(0.75, 0.75, P - 1.5, P - 1.5);
    // a 1° scale bar
    g.fillStyle = C.ink; g.fillRect(12, P - 18, P / deg, 4);
    g.font = `600 15px ${css("--f-ui")}`; g.fillText("1°", 12, P - 24);
    const band = model.l.filter((l) => l >= Math.max(l1, 18) && l <= Math.min(l2, 1150));
    const spec = Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560) - P - 24, height: P, marginLeft: 48, marginBottom: 46, marginTop: 24, marginRight: 12, style: style(C, "14px"),
      x: { ...lAxis, ticks: [10, 100, 1000] }, y: { ...dTAxis(), ticks: [0, 40, 80], label: "↑ ΔT (μK)" },
      marks: [
        Plot.areaY(band, { x: (l) => l, y: (l) => dTat(l), fill: C.gold, fillOpacity: 0.45 }),
        Plot.line(curve(model.base), { stroke: C.hot, strokeWidth: 2.5 }),
      ],
    }, C.ink));
    const wrap = document.createElement("div");
    wrap.style.cssText = "display: flex; gap: 24px; align-items: center;";
    wrap.append(cv, spec);
    box.replaceChildren(wrap);
  },

  // acoustic oscillations: the photon-baryon fluid (dots) in three dark-matter wells (rings) of sizes
  // 1, ½ and ⅓ of the sound horizon. Gravity pulls the fluid in, pressure pushes it out; a well half
  // the size oscillates twice as fast. The clock runs from the Big Bang to last scattering, then stops:
  // the biggest well is just at maximum compression (hot: 1st peak), the next has gone in and out again
  // (rarefied, cool: 2nd peak), the smallest is compressed again (3rd peak). The PDF shows that moment.
  acoustic: (box) => {
    box._stop?.();
    const C = colours(), W = +(box.dataset.w ?? 560), H = +(box.dataset.h ?? 360), pdf = /print-pdf/.test(location.search);
    const [cv, g] = canvas(W, H), font = (px, w = 600) => `${w} ${px}px ${css("--f-ui")}`;
    const rng = d3.randomLcg(5), cy = 140;
    const wells = [{ x: 120, R: 92, n: 1, k: 70 }, { x: 310, R: 46, n: 2, k: 26 }, { x: 450, R: 31, n: 3, k: 14 }].map((w) => ({
      ...w, dots: d3.range(w.k).map(() => { const r = Math.sqrt(rng()), th = 2 * Math.PI * rng(); return [r * Math.cos(th), r * Math.sin(th)]; }),
    }));
    const heat = d3.interpolateRgb(C.cool, C.hot);
    const labels = [["compressed: hot", "1st peak"], ["rarefied: cool", "2nd peak"], ["compressed: hot", "3rd peak"]];
    const draw = (s, done) => {
      g.clearRect(0, 0, W, H);
      wells.forEach((w, i) => {
        // the fluid starts spread out, falls in, bounces: f = 1 + 0.4 cos(n π s) is its size
        const f = 1 + 0.4 * Math.cos(w.n * Math.PI * s), rr = (w.R * f) / 1.4;
        g.fillStyle = d3.color(C.accent).copy({ opacity: 0.12 }).formatRgb();
        g.beginPath(); g.arc(w.x, cy, w.R, 0, 2 * Math.PI); g.fill();
        g.strokeStyle = C.accent; g.lineWidth = 2; g.stroke();
        g.fillStyle = heat((1.4 - f) / 0.8);
        for (const [dx, dy] of w.dots) { g.beginPath(); g.arc(w.x + dx * rr, cy + dy * rr, w.n === 1 ? 4 : 3, 0, 2 * Math.PI); g.fill(); }
        g.textAlign = "center"; g.fillStyle = C.ink_soft; g.font = font(15);
        g.fillText(["size = sound horizon", "½", "⅓"][i], w.x, cy - w.R - 12);
        if (done) {
          g.fillStyle = i === 1 ? C.cool : C.hot; g.font = font(17, 700);
          g.fillText(labels[i][0], w.x, cy + 92 + 30);
          g.fillStyle = C.ink; g.fillText(labels[i][1], w.x, cy + 92 + 52);
        }
      });
      // the clock
      const x0 = 30, x1 = W - 30, y = H - 16;
      g.strokeStyle = C.edge; g.lineWidth = 6; g.lineCap = "round";
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.strokeStyle = C.gold; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + (x1 - x0) * s, y); g.stroke();
      g.font = font(15); g.fillStyle = C.ink_soft; g.textAlign = "left"; g.fillText("Big Bang", x0, y - 12);
      g.textAlign = "right"; g.fillStyle = done ? C.ink : C.ink_soft; g.fillText("last scattering: the photons escape", x1, y - 12);
    };
    let raf, last, t = 0;
    const period = 6, hold = 3.5;
    const frame = (ms) => {
      raf = requestAnimationFrame(frame);
      if (pdf) { if (!last) { draw(1, true); last = 1; } return; }
      if (!box.closest("section").classList.contains("present")) { last = undefined; t = 0; return; }
      const dt = last ? Math.min((ms - last) / 1000, 0.05) : 0; last = ms; t = (t + dt) % (period + hold);
      draw(Math.min(t / period, 1), t >= period);
    };
    box._stop = () => cancelAnimationFrame(raf);
    box.replaceChildren(cv);
    raf = requestAnimationFrame(frame);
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
    if (el.tagName === "BUTTON") {
      el.value = 0;
      el.addEventListener("click", () => { el.value = +el.value + 1; redraw(); el.blur(); });
      continue;
    }
    el.addEventListener("input", redraw);
    el.addEventListener("change", () => el.blur()); // arrow keys go back to changing slides
  }
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  redraw();
}
