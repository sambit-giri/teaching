// Lecture 12 widgets. Each slide with a widget has a figure box <div class="w-fig" data-widget="name">
// and inputs with a data-k="name" attribute; the widget redraws when an input changes and when the
// light/dark theme is switched. With data-steps, marks with class step-k appear after k fragments of the
// slide (showSteps). Charts use Observable Plot and d3 (from the CDN).
import { showSteps } from "../../_shared/models.js";
import { withAxes } from "../../_shared/plot.js";

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colours = () => Object.fromEntries(["ink", "ink-soft", "accent", "hot", "cool", "good", "gold", "violet", "pink", "edge", "bg"].map((k) => [k.replace("-", "_"), css(`--${k}`)]));
const style = (C, fontSize = "16px") => ({ background: "transparent", color: C.ink, fontSize, fontFamily: css("--f-ui") });
const fill = (box, v) => { for (const el of box.closest("section").querySelectorAll("[data-v]")) el.textContent = v[el.dataset.v] ?? ""; };
const sup = (x) => String(x).replace(/-/g, "⁻").replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);
const pow = (d) => (Number.isInteger(Math.log10(d)) ? `10${sup(Math.round(Math.log10(d)))}` : "");
const sci = (x, n = 1) => { const e = Math.floor(Math.log10(x)), m = x / 10 ** e; return e === 0 ? m.toFixed(n) : `${m.toFixed(n)} × 10${sup(e)}`; };
const W = (box, w) => +(box.dataset.w ?? w), H = (box, h) => +(box.dataset.h ?? h);
const steps = (box) => "steps" in box.dataset;
const step = (box, k) => `step-${steps(box) ? k : 0}`;
// the species: one colour each, the same in every figure
const species = (C) => ({ p: C.cool, n: C.hot, D: C.gold, He: C.good });

// ---- physics (Ryden ch. 9) ----
// Ryden's clock for the radiation era, Eq. 9.2: kT ≈ 1 MeV (t / 1 s)^(-1/2)
const kTryden = (t) => 1 / Math.sqrt(t), tRyden = (kT) => 1 / kT ** 2;
const Qn = 1.29, BD = 2.22, mnc2 = 939.6, tau = 880, kTfreeze = 0.8, kB = 8.617e-11; // MeV, s, MeV/K
const npFrozen = Math.exp(-Qn / kTfreeze); // ≈ 0.2
// Ryden Eq. 9.32: after freeze-out, neutrons decay into protons
const npDecay = (t) => { const e = Math.exp(-t / tau); return (npFrozen * e) / (1 + npFrozen * (1 - e)); };
// Ryden Eq. 9.30: nD/nn from the Saha equation of deuterium
const DoverN = (kT, eta) => 6.5 * eta * (kT / mnc2) ** 1.5 * Math.exp(BD / kT);
const kTnuc = (eta) => { let lo = 0.01, hi = 0.5; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (DoverN(m, eta) > 1) lo = m; else hi = m; } return lo; };

// A small nuclear network for the cover and the history slide: n, p, D and 4He only (number per baryon).
//  n ⇌ p        weak rates (Bernstein et al. 1989 form, damped below kT ~ me c²) and neutron decay
//  p + n ⇌ D + γ  constant N_A⟨σv⟩ = 4.4e4 cm³/s/mol, the reverse rate from the Saha equation
//  D + D → 4He   an effective rate standing in for D+D → 3He, 3H and their fast conversion to 4He
// Clock: t = 0.738 s (1 MeV/kT)² F, with F going from 1 to 1.79 through e± annihilation. The effective
// rates are tuned so that η = 6.1e-10 gives Y ≈ 0.25 and D/H ≈ 2.5e-5, as the full codes do. A teaching
// model: it shows the order of events, not precise abundances (no 3He, 3H, Li, Be).
function network(eta, { t0 = 0.05, t1 = 2e4, ds = 0.01 } = {}) {
  const hc = 1.97327e-13, NA = 6.022e23, mn = 939.565, BDx = 2.2246, Q = 1.293;
  const tOf = (T) => (0.738 / (T * T)) * (1 + 0.789 / (1 + (T / 0.17) ** 2));
  const kT = (t) => { let lo = 1e-4, hi = 100; for (let i = 0; i < 50; i++) { const m = Math.sqrt(lo * hi); if (tOf(m) > t) lo = m; else hi = m; } return Math.sqrt(lo * hi); };
  const nb = (T) => eta * 0.2436 * (T / hc) ** 3;
  const S = (T) => 6 * ((mn * T) / (Math.PI * hc * hc)) ** -1.5 * Math.exp(BDx / T);
  const svpn = (4.4e4 / NA) * 1e-6;
  const svdd = (T) => { const T9 = T / 0.08617; return ((2.45 * 8e8 * T9 ** (-2 / 3) * Math.exp(-4.25 * T9 ** (-1 / 3))) / NA) * 1e-6; };
  const weak = (T) => { const x = Q / T, l = ((255 / tau) * (12 + 6 * x + x * x)) / x ** 5 * Math.exp(-0.2 * (0.511 / T) ** 2); return [l + 1 / tau, l * Math.exp(-x)]; };
  const f = (Y, T) => {
    const [lnp, lpn] = weak(T), N = nb(T), s = S(T), fwd = N * svpn * Y[0] * Y[1], rev = isFinite(s) ? (svpn / s) * Y[2] : 0, dd = N * svdd(T) * Y[2] * Y[2];
    return [-lnp * Y[0] + lpn * Y[1] - fwd + rev, lnp * Y[0] - lpn * Y[1] - fwd + rev, fwd - rev - dd, 0.5 * dd];
  };
  let T = kT(t0), x = Q / T, Y = [1 / (1 + Math.exp(x)), 1 / (1 + Math.exp(-x)), 0, 0];
  Y[2] = nb(T) * S(T) * Y[0] * Y[1];
  const out = [];
  for (let s = Math.log(t0); s < Math.log(t1); s += ds) {
    const t = Math.exp(s + ds), h = t - Math.exp(s), Tt = kT(t);
    let Z = Y.slice(); // backward Euler, Newton iterations with a numerical Jacobian
    for (let it = 0; it < 30; it++) {
      const F = f(Z, Tt), G = Z.map((z, i) => z - Y[i] - h * F[i]);
      const J = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => {
        const e = Math.max(Math.abs(Z[j]) * 1e-7, 1e-30), Zp = Z.slice(); Zp[j] += e;
        return ((i === j ? e : 0) - h * (f(Zp, Tt)[i] - F[i])) / e;
      }));
      const d = solve(J, G.map((g) => -g));
      let mx = 0;
      Z = Z.map((z, i) => { mx = Math.max(mx, Math.abs(d[i]) / (Math.abs(z) + 1e-20)); return Math.max(z + d[i], 0); });
      if (mx < 1e-9) break;
    }
    Y = Z;
    out.push({ t, n: Y[0], p: Y[1], D: 2 * Y[2], He: 4 * Y[3] }); // mass fractions
  }
  return out;
}
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let j = r + 1; j < n; j++) s -= M[r][j] * x[j]; x[r] = s / M[r][r]; }
  return x;
}
const runs = new Map();
const history = (eta) => { const k = eta.toPrecision(2); if (!runs.has(k)) runs.set(k, network(+k)); return runs.get(k); };

// binding energy per nucleon B/A (MeV) of the most common stable isotope of selected elements, from the
// AME2020 atomic mass evaluation (rounded); 3H and 7Be (unstable) drawn open, as in Ryden Fig. 9.1
const nuclei = [
  [2, 1.112, "D"], [3, 2.827, "³H", true], [3, 2.573, "³He"], [4, 7.074, "⁴He"], [6, 5.332, "⁶Li"], [7, 5.606, "⁷Li"], [7, 5.372, "⁷Be", true],
  [9, 6.463], [11, 6.928], [12, 7.680, "¹²C"], [14, 7.476], [16, 7.976, "¹⁶O"], [20, 8.032], [24, 8.261], [28, 8.448], [32, 8.493],
  [40, 8.551], [48, 8.723], [52, 8.776], [56, 8.790, "⁵⁶Fe"], [58, 8.732], [62, 8.795], [64, 8.736], [75, 8.700], [84, 8.717],
  [90, 8.710], [98, 8.635], [107, 8.554], [120, 8.505], [127, 8.445], [138, 8.393], [165, 8.147], [181, 8.023], [197, 7.916],
  [208, 7.868, "²⁰⁸Pb"], [238, 7.570, "²³⁸U"],
];

// light-element abundances against η: smooth fits to full BBN calculations (Ryden Fig. 9.5,
// Fields et al. 2020), good to a few per cent near η = 6 × 10⁻¹⁰ and to the right shape over 1–10 × 10⁻¹⁰
const fitY = (e10) => 0.2471 + 0.0096 * Math.log(e10 / 6.1);
const fitD = (e10) => 2.46e-5 * (6.1 / e10) ** 1.6;
const fitLi = (e10) => 1e-10 * (11.3 / e10 ** 2 + 0.1396 * e10 ** 2);
const obs = { Y: [0.245, 0.003], D: [2.53e-5, 0.04e-5], Li: [1.6e-10, 0.3e-10] };
const etaCMB = 6.1;

const widgets = {
  // the binding energy per nucleon against the mass number (Ryden Fig. 9.1, own plot); data-marks="gaps"
  // marks the missing stable nuclei at A = 5 and 8
  binding: (box) => {
    const C = colours(), gaps = "gaps" in box.dataset;
    const marks = [
      Plot.dot(nuclei.filter((d) => !d[3]), { x: (d) => d[0], y: (d) => d[1], r: 5, fill: C.ink }),
      Plot.dot(nuclei.filter((d) => d[3]), { x: (d) => d[0], y: (d) => d[1], r: 5, stroke: C.ink, strokeWidth: 1.5, fill: C.bg }),
      Plot.text(nuclei.filter((d) => ["D", "³He", "⁴He"].includes(d[2])), { x: (d) => d[0], y: (d) => d[1], text: (d) => d[2], dx: -10, textAnchor: "end", fill: C.ink, fontWeight: 700 }),
      Plot.text(nuclei.filter((d) => d[2] === "¹²C"), { x: (d) => d[0], y: (d) => d[1], text: (d) => d[2], dy: 18, fill: C.ink, fontWeight: 700 }),
      Plot.text(nuclei.filter((d) => ["⁵⁶Fe", "²³⁸U"].includes(d[2])), { x: (d) => d[0], y: (d) => d[1], text: (d) => d[2], dy: -16, fill: C.ink, fontWeight: 700 }),
      Plot.text([[4, 7.074]], { text: () => "tightly bound", dy: 22, textAnchor: "middle", fill: C.good, fontWeight: 700 }),
      Plot.text([[2, 1.112]], { text: () => "weakly bound", dy: 22, textAnchor: "start", dx: -8, fill: C.hot, fontWeight: 700 }),
    ];
    if (gaps) marks.unshift(
      Plot.ruleX([5, 8], { stroke: C.hot, strokeWidth: 2, strokeDasharray: "5 5", className: step(box, 1) }),
      Plot.text([[Math.sqrt(40), 9.1]], { text: () => "no stable A = 5, 8", fill: C.hot, fontWeight: 700, className: step(box, 1) }));
    box.replaceChildren(Plot.plot(withAxes({
      width: W(box, 520), height: H(box, 380), marginLeft: 56, marginBottom: 46, marginTop: 28, marginRight: 20, style: style(C),
      x: { type: "log", domain: [1, 260], ticks: [1, 10, 100], tickFormat: (d) => String(d), label: "mass number A (protons + neutrons) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 9.3], ticks: [0, 2, 4, 6, 8], label: "↑ binding energy per nucleon B/A (MeV)", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    if (steps(box)) showSteps(box);
  },

  // the weak interaction rate Γ ∝ t^(-5/2) against the expansion rate H = 1/(2t) (Ryden Eq. 9.16):
  // they cross at kT = 0.8 MeV (t ≈ 1.6 s with Ryden's clock), and the neutrinos decouple
  rates: (box) => {
    const C = colours(), tf = tRyden(kTfreeze), ts = d3.range(-1, 1.0001, 0.01).map((x) => 10 ** x);
    const Hub = (t) => 1 / (2 * t), Gam = (t) => Hub(tf) * (t / tf) ** -2.5;
    box.replaceChildren(Plot.plot(withAxes({
      width: W(box, 500), height: H(box, 360), marginLeft: 60, marginBottom: 46, marginTop: 30, marginRight: 20, style: style(C),
      x: { type: "log", domain: [0.1, 10], ticks: [0.1, 1, 10], tickFormat: (d) => String(d), label: "time t (s) →", labelAnchor: "right", labelArrow: "none" },
      y: { type: "log", domain: [1e-2, 1e3], tickFormat: pow, label: "↑ rate (s⁻¹)", labelAnchor: "top", labelArrow: "none" },
      clip: true,
      marks: [
        Plot.line(ts, { x: (t) => t, y: Hub, stroke: C.ink, strokeWidth: 3 }),
        Plot.text([[0.13, Hub(0.13)]], { text: () => "expansion rate H ∝ t⁻¹", fill: C.ink, fontWeight: 700, dy: 18, rotate: 20, textAnchor: "start" }),
        Plot.line(ts.filter((t) => Gam(t) < 1e3), { x: (t) => t, y: Gam, stroke: C.hot, strokeWidth: 3 }),
        Plot.text([[0.45, Gam(0.45)]], { text: () => "weak rate Γ ∝ t⁻⁵ᐟ²", fill: C.hot, fontWeight: 700, textAnchor: "start", dx: 12 }),
        Plot.dot([[tf, Hub(tf)]], { r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1.5, className: step(box, 1) }),
        Plot.text([[tf, Hub(tf)]], { text: () => "Γ = H: kT ≈ 0.8 MeV", fill: C.gold, fontWeight: 700, textAnchor: "start", dx: 12, dy: -16, className: step(box, 1) }),
      ],
    }, C.ink)));
    if (steps(box)) showSteps(box);
  },

  // the neutron-to-proton ratio against time (Ryden Fig. 9.2, against t with Ryden's clock): the
  // equilibrium exp(−Qn/kT), the freeze-out at kT = 0.8 MeV (step 1), then neutron decay (step 2) to
  // the start of deuterium synthesis at t ≈ 200 s
  np: (box) => {
    const C = colours(), tf = tRyden(kTfreeze), ts = d3.range(Math.log10(0.05), 3.0001, 0.01).map((x) => 10 ** x);
    const eq = (t) => Math.exp(-Qn / kTryden(t)), tn = 200, only = "eq" in box.dataset; // data-eq: equilibrium only
    const marks = [
      Plot.line(ts.filter((t) => only || t <= tf), { x: (t) => t, y: eq, stroke: C.accent, strokeWidth: 3 }),
      Plot.line(ts.filter((t) => !only && t >= tf), { x: (t) => t, y: eq, stroke: C.accent, strokeWidth: 2, strokeDasharray: "4 5", strokeOpacity: 0.6 }),
      Plot.text([[0.12, eq(0.12)]], { text: () => "equilibrium: exp(−Qₙ/kT)", fill: C.accent, fontWeight: 700, textAnchor: "start", dx: 6, dy: -16 }),
    ];
    if (!only) marks.push(
      Plot.ruleY([npFrozen], { x1: tf, x2: 1000, stroke: C.hot, strokeWidth: 2.5, strokeDasharray: "8 6", className: step(box, 1) }),
      Plot.dot([[tf, npFrozen]], { r: 6, fill: C.hot, className: step(box, 1) }),
      Plot.text([[tf, npFrozen]], { text: () => "freeze-out: kT ≈ 0.8 MeV, nₙ/nₚ ≈ 0.2", fill: C.hot, fontWeight: 700, textAnchor: "start", dx: 10, dy: -28, className: step(box, 1) }),
      Plot.line(ts.filter((t) => t >= tf), { x: (t) => t, y: npDecay, stroke: C.hot, strokeWidth: 3, className: step(box, 2) }),
      Plot.dot([[tn, npDecay(tn)]], { r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1.5, className: step(box, 2) }),
      Plot.text([[tn, npDecay(tn)]], { text: () => `neutron decay: ≈ ${npDecay(tn).toFixed(2)} at 200 s`, fill: C.gold, fontWeight: 700, textAnchor: "end", dx: 0, dy: 34, className: step(box, 2) }),
    );
    box.replaceChildren(Plot.plot(withAxes({
      width: W(box, 540), height: H(box, 380), marginLeft: 56, marginBottom: 46, marginTop: 28, marginRight: 24, style: style(C),
      x: { type: "log", domain: [0.05, 1000], ticks: [0.1, 1, 10, 100, 1000], tickFormat: (d) => String(d), label: "time t (s) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 1], ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], label: "↑ nₙ/nₚ", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    if (steps(box)) showSteps(box);
  },

  // deuterium per free neutron from the Saha equation (Ryden Eq. 9.30, Fig. 9.3) against the
  // temperature, with η = 10^(data-k="leta"); grey: η = 6.1e-10. The dot: nD/nn = 1, the start of BBN
  sahaD: (box, s) => {
    const C = colours(), eta = 10 ** (s.leta ?? Math.log10(6.1e-10)), T9s = d3.range(0.5, 1.5001, 0.005);
    const y = (T9, e) => DoverN(kB * T9 * 1e9, e), kn = kTnuc(eta), T9n = kn / kB / 1e9;
    box.replaceChildren(Plot.plot(withAxes({
      width: W(box, 520), height: H(box, 380), marginLeft: 60, marginBottom: 46, marginTop: 28, marginRight: 20, style: style(C),
      x: { domain: [1.5, 0.5], ticks: [1.5, 1.25, 1, 0.75, 0.5], label: "← temperature T (10⁹ K): time runs to the right", labelAnchor: "right", labelArrow: "none" },
      y: { type: "log", domain: [1e-4, 1e4], tickFormat: pow, label: "↑ deuterons per free neutron, n_D/nₙ", labelAnchor: "top", labelArrow: "none" },
      clip: true,
      marks: [
        Plot.ruleY([1], { stroke: C.edge, strokeWidth: 1.5, strokeDasharray: "4 4" }),
        Plot.line(T9s, { x: (T) => T, y: (T) => y(T, 6.1e-10), stroke: C.ink_soft, strokeWidth: 7, strokeOpacity: 0.25 }),
        Plot.line(T9s, { x: (T) => T, y: (T) => y(T, eta), stroke: C.gold, strokeWidth: 3 }),
        Plot.dot([[T9n, 1]], { r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1.5 }),
        Plot.text([[T9n, 1]], { text: () => "as many D as n", fill: C.gold, fontWeight: 700, textAnchor: "end", dx: -12, dy: -12 }),
      ],
    }, C.ink)));
    const m = eta / 10 ** Math.floor(Math.log10(eta));
    fill(box, { eta: `${m.toFixed(1)} × 10${sup(Math.floor(Math.log10(eta)))}`, kT: (kn * 1000).toFixed(0), T: sci(T9n * 1e9), t: String(+tRyden(kn).toPrecision(2)) });
  },

  // mass fractions against time from the small network above (after Ryden Fig. 9.4). With data-steps:
  // labels for the free neutrons (1), deuterium building up (2) and 4He taking over (3). An η slider
  // (data-k="leta") reruns the network.
  history: (box, s) => {
    const C = colours(), K = species(C), eta = 10 ** (s.leta ?? Math.log10(6.1e-10)), run = history(eta);
    const cut = (k) => run.filter((d) => d[k] > 1e-13 && d.t >= 1);
    const line = (k) => Plot.line(cut(k), { x: "t", y: k, stroke: K[k], strokeWidth: 3 });
    const at = (t) => run.find((d) => d.t >= t);
    const label = (k, t, text, o = {}) => Plot.text([at(t)], { x: "t", y: k, text: () => text, fill: K[k], fontWeight: 700, ...o });
    const peak = run.reduce((a, d) => (d.D > a.D ? d : a));
    const marks = [
      line("p"), line("n"), line("D"), line("He"),
      label("p", 2, "p", { dy: -12 }), label("n", 2, "n", { dy: 16 }), label("D", 40, "D", { dy: -12 }), label("He", 4000, "⁴He", { dy: -12 }),
    ];
    if (steps(box)) marks.push(
      Plot.text([at(3)], { x: "t", y: "n", text: () => "free neutrons", fill: C.hot, fontWeight: 700, dy: 18, textAnchor: "start", dx: 14, className: step(box, 1) }),
      Plot.text([at(20)], { x: "t", y: "D", text: () => "D builds up", fill: C.gold, fontWeight: 700, dy: 22, textAnchor: "start", className: step(box, 2) }),
      Plot.ruleX([peak.t], { stroke: C.good, strokeWidth: 1.5, strokeDasharray: "4 4", className: step(box, 3) }),
      Plot.text([[peak.t, 3e-9]], { text: () => `⁴He takes over at ≈ ${Math.round(peak.t / 50) * 50} s`, fill: C.good, fontWeight: 700, textAnchor: "start", dx: 30, className: step(box, 3) }),
    );
    box.replaceChildren(Plot.plot(withAxes({
      width: W(box, 560), height: H(box, 400), marginLeft: 60, marginBottom: 46, marginTop: 28, marginRight: 24, style: style(C),
      x: { type: "log", domain: [1, 2e4], ticks: [1, 10, 100, 1000, 10000], tickFormat: (d) => (d >= 1e4 ? "10⁴" : String(d)), label: "time t (s) →", labelAnchor: "right", labelArrow: "none" },
      y: { type: "log", domain: [1e-12, 1.5], ticks: [1e-12, 1e-10, 1e-8, 1e-6, 1e-4, 1e-2, 1], tickFormat: pow, label: "↑ mass fraction", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    const last = run[run.length - 1];
    const m = eta / 10 ** Math.floor(Math.log10(eta));
    fill(box, { eta: `${m.toFixed(1)} × 10${sup(Math.floor(Math.log10(eta)))}`, Y: last.He.toFixed(3), DH: sci(last.D / 2 / last.p) });
    if (steps(box)) showSteps(box);
  },

  // the light-element abundances against η (after Ryden Fig. 9.5): fits to full BBN calculations, the
  // measured primordial abundances (step 1, gold bands) and η from the CMB (step 2)
  etaAbund: (box) => {
    const C = colours(), w = W(box, 520), h = H(box, 470), e10s = d3.range(0, 1.0001, 0.005).map((x) => 10 ** x);
    const panelH = [Math.round(h * 0.3), Math.round(h * 0.3), h - 2 * Math.round(h * 0.3)];
    const x = { type: "log", domain: [1, 10], ticks: [1, 2, 3, 5, 10], tickFormat: (d) => String(d) };
    const panel = (k, ph, y, fn, ob, colour, name, bottom) => Plot.plot(withAxes({
      width: w, height: ph, marginLeft: 66, marginRight: 20, marginTop: 10, marginBottom: bottom ? 46 : 8, style: style(C, "15px"),
      x: bottom ? { ...x, label: "baryon-to-photon ratio η (10⁻¹⁰) →", labelAnchor: "right", labelArrow: "none" } : { ...x, tickFormat: () => "" },
      y: { ...y, label: null },
      marks: [
        Plot.rect([0], { x1: 1, x2: 10, y1: ob[0] - ob[1], y2: ob[0] + ob[1], fill: C.gold, fillOpacity: 0.45, className: step(box, 1) }),
        Plot.rect([0], { x1: 6.0, x2: 6.2, y1: y.domain[0], y2: y.domain[1], fill: C.accent, fillOpacity: 0.3, className: step(box, 2) }),
        Plot.line(e10s, { x: (e) => e, y: fn, stroke: colour, strokeWidth: 3 }),
        Plot.text([[1.05, y.domain[1]]], { text: () => name, fill: colour, fontWeight: 700, textAnchor: "start", lineAnchor: "top", dy: 4 }),
      ],
    }, C.ink));
    const wrap = document.createElement("div");
    wrap.style.cssText = "display: flex; flex-direction: column;";
    wrap.append(
      panel("Y", panelH[0], { domain: [0.225, 0.26], ticks: [0.23, 0.24, 0.25] }, fitY, obs.Y, C.good, "⁴He mass fraction Yₚ", false),
      panel("D", panelH[1], { type: "log", domain: [1e-5, 1e-3], tickFormat: pow }, fitD, obs.D, C.gold, "D/H", false),
      panel("Li", panelH[2], { type: "log", domain: [1e-10, 2e-9], ticks: [1e-10, 1e-9], tickFormat: pow }, fitLi, obs.Li, C.violet, "⁷Li/H", true),
    );
    box.replaceChildren(wrap);
    if (steps(box)) showSteps(box);
  },

  // a quasar's light through a gas cloud: Lyman-α absorption by hydrogen and, 0.033 nm bluewards, by
  // deuterium (Ryden §9.4). Flux = exp(−τ) with Gaussian optical depth profiles, D/H = 2.5e-5.
  dline: (box) => {
    const C = colours(), lH = 121.567, lD = 121.534, b = 0.006, bD = b / Math.SQRT2, tauH = 4e4, DH = 2.5e-5;
    const ls = d3.range(121.49, 121.611, 0.0002);
    const flux = (l) => Math.exp(-tauH * Math.exp(-(((l - lH) / b) ** 2)) - tauH * DH * Math.exp(-(((l - lD) / bD) ** 2)));
    box.replaceChildren(Plot.plot(withAxes({
      width: W(box, 520), height: H(box, 320), marginLeft: 56, marginBottom: 46, marginTop: 30, marginRight: 20, style: style(C),
      x: { domain: [121.49, 121.61], ticks: [121.5, 121.55, 121.6], tickFormat: (d) => d.toFixed(2), label: "wavelength in the cloud's frame (nm) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 1.15], ticks: [0, 0.5, 1], label: "↑ light let through", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.line(ls, { x: (l) => l, y: flux, stroke: C.ink, strokeWidth: 2.5 }),
        Plot.text([[lH, 0.45]], { text: () => "H: 121.567 nm", fill: C.cool, fontWeight: 700 }),
        Plot.text([[lD, 1.06]], { text: () => "D: 121.534 nm", fill: C.gold, fontWeight: 700 }),
        Plot.arrow([[lD, 1.0, lD, 0.78]], { x1: (d) => d[0], y1: (d) => d[1], x2: (d) => d[2], y2: (d) => d[3], stroke: C.gold, strokeWidth: 2, headLength: 8 }),
      ],
    }, C.ink)));
  },

  // predicted abundances for η from the CMB against the measured ones (after Fields 2011, own plot):
  // Gaussians with the quoted 1σ, for 4He, D and 7Li
  lithium: (box) => {
    const C = colours(), w = W(box, 300), h = H(box, 210);
    const sets = [
      { name: "⁴He mass fraction Yₚ", pred: [0.2471, 0.0002], obs: [0.245, 0.003], dom: [0.235, 0.255], ticks: [0.24, 0.25], fmt: (d) => d.toFixed(2) },
      { name: "D/H (10⁻⁵)", pred: [2.46, 0.04], obs: [2.53, 0.04], dom: [2.2, 2.8], ticks: [2.3, 2.5, 2.7], fmt: (d) => d.toFixed(1) },
      { name: "⁷Li/H (10⁻¹⁰)", pred: [5.5, 0.2], obs: [1.6, 0.3], dom: [0, 7], ticks: [0, 2, 4, 6], fmt: (d) => String(d) },
    ];
    const g = (m, s) => (x) => Math.exp(-0.5 * ((x - m) / s) ** 2);
    const wrap = document.createElement("div");
    wrap.style.cssText = "display: grid; grid-template-columns: repeat(3, auto); gap: 6px;";
    for (const S of sets) {
      const xs = d3.range(S.dom[0], S.dom[1] + 1e-9, (S.dom[1] - S.dom[0]) / 400);
      wrap.append(Plot.plot(withAxes({
        width: w, height: h, marginLeft: 12, marginRight: 12, marginTop: 30, marginBottom: 40, style: style(C, "14px"),
        x: { domain: S.dom, ticks: S.ticks, tickFormat: S.fmt, label: null },
        y: { domain: [0, 1.1], axis: null },
        marks: [
          Plot.areaY(xs, { x: (x) => x, y: g(...S.obs), fill: C.gold, fillOpacity: 0.55, className: step(box, 1) }),
          Plot.areaY(xs, { x: (x) => x, y: g(...S.pred), fill: C.cool, fillOpacity: 0.55 }),
          Plot.text([[S.dom[0], 1.1]], { text: () => S.name, textAnchor: "start", lineAnchor: "bottom", dy: -6, fill: C.ink, fontWeight: 700 }),
        ],
      }, C.ink)));
    }
    box.replaceChildren(wrap);
    if (steps(box)) showSteps(box);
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
