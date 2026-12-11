// Lecture 13 widgets. Each slide with a widget has a figure box <div class="w-fig" data-widget="name">
// and inputs with a data-k="name" attribute; the widget redraws when an input changes and when the
// light/dark theme is switched. Charts use Observable Plot and d3 (from the CDN).
import { showSteps } from "../../_shared/models.js";
import { withAxes } from "../../_shared/plot.js";
import { c_kms } from "../../_shared/cosmo.js";
import { snPlane } from "../../_shared/supernovae.js";

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colours = () => Object.fromEntries(["ink", "ink-soft", "accent", "hot", "cool", "good", "gold", "violet", "pink", "edge", "bg"].map((k) => [k.replace("-", "_"), css(`--${k}`)]));
const style = (C, fontSize = "16px") => ({ background: "transparent", color: C.ink, fontSize, fontFamily: css("--f-ui") });
const fill = (box, v) => { for (const el of box.closest("section").querySelectorAll("[data-v]")) el.textContent = v[el.dataset.v] ?? ""; };
const canvas = (W, H) => {
  const dpr = window.devicePixelRatio || 1, cv = document.createElement("canvas");
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  return [cv, g];
};
const pdf = () => /print-pdf/.test(location.search);
// 10^k with a superscript exponent, for the log axes
const sup = (k) => String(k).replace("-", "−").replace(/[0-9]/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).replace("−", "⁻");
const pow10 = (k) => `10${sup(k)}`;

// ---- the toy model of Ryden §10.4 ----
// Radiation-dominated, with exponential inflation from ti = 10⁻³⁶ s for N e-foldings (Hi = 1/ti), so
// tf = (N + 1) ti. After inflation a(t) = A t^½ with A = 2×10⁻¹⁰ s^−½ (Ryden Eq. 10.30: a(tf) ≈
// 2×10⁻²⁸ (N + 1)^½), the same for every N: the universe after inflation is the one we see.
const c = 2.998e8, ti = 1e-36, Hi = 1 / ti, A = 2e-10, dp0 = 14000 * 3.086e22; // dp0: today's proper distance to last scattering (m)
const toy = (N) => {
  const tf = ti + N / Hi, af = A * Math.sqrt(tf), ai = af * Math.exp(-N);
  const a = (t) => (t < ti ? ai * Math.sqrt(t / ti) : t < tf ? ai * Math.exp(Hi * (t - ti)) : A * Math.sqrt(t));
  // the horizon distance a(t) c ∫ dt/a, piece by piece
  const If = c * (2 * ti / ai + (1 - Math.exp(-N)) / (ai * Hi));
  const dhor = (t) => (t < ti ? 2 * c * t
    : t < tf ? Math.exp(Hi * (t - ti)) * c * (2 * ti + (1 - Math.exp(-Hi * (t - ti))) / Hi)
    : a(t) * (If + (2 * c / A) * (Math.sqrt(t) - Math.sqrt(tf))));
  return { tf, a, dhor, vis: (t) => a(t) * dp0 };
};
// log-spaced times from 10⁻⁴⁰ s to 1 s, plus linear steps through inflation (where a changes fastest)
const times = (N) => {
  const tf = ti + N / Hi;
  return [...d3.range(-40, 0.001, 0.05).map((k) => 10 ** k), ...d3.range(0, 1.0001, 0.005).map((f) => ti + f * (tf - ti))].sort((x, y) => x - y);
};
const logT = { domain: [-40, 0], ticks: [-40, -30, -20, -10, 0], tickFormat: (d) => pow10(d), label: "time t (s) →", labelAnchor: "right", labelArrow: "none" };

// ---- the Ωm–ΩΛ plane of Lecture 11 (slide "plane"): supernovae plus the CMB band, all at once ----
// the comoving distance to last scattering Sκ(r) in Mpc (as in Lecture 11's widgets.js)
const zls = 1090, Orad = (h) => 4.18e-5 / h ** 2;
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
const fit = { h: 0.6736, Om: 0.315 };
let cmbGrid;

const widgets = {
  // force unification (after Ryden Fig. 10.2), in the colours of the four-forces slide of Lecture 12:
  // the four forces in boxes with their symbols (step 0); the electroweak join (step 1), the GUT (step 2)
  // and gravity (step 3, dashed: hoped for), each with its column of E, T and t in the table below
  // The history of the universe as two funnels on a log time axis: 1 s to today (lectures 1-12), then
  // the first second zoomed in (today). Step 1: the zoom. Step 2: inflation. With data-cover (title
  // slide): no steps, and no lecture labels.
  zoom: (box) => {
    // the title slide (data-cover) gets a narrower layout with larger text, some labels below the funnel
    const cover = "cover" in box.dataset, font = css("--f-ui");
    const G = cover
      ? { W: 760, H: 520, fs: 21, ft: 18, top: [70, 730, 150, 14, 50], fr: [12, 290], bot: [40, 730, 410, 5, 24] }
      : { W: 1000, H: 450, fs: 16, ft: 15, top: [120, 960, 140, 12, 52], fr: [20, 268], bot: [46, 960, 372, 4, 24] };
    const { W, H, fs, ft } = G;
    const v = (k) => `var(--${k})`, tint = (k, a) => `color-mix(in srgb, var(--${k}) ${a}%, transparent)`;
    const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).style("width", `${+(box.dataset.w ?? W)}px`).style("height", "auto")
      .attr("aria-label", "The history of the universe on a logarithmic time axis: from 1 second to today, then the first second zoomed in, from the Planck time through grand unification, inflation, the electroweak transition and the formation of protons and neutrons");
    const g = (step) => svg.append("g").attr("class", `step-${step}`);
    const text = (grp, x, y, t, col, o = {}) => grp.append("text").attr("x", x).attr("y", y).attr("text-anchor", o.anchor ?? "middle").style("fill", col).style("font", `${o.weight ?? 700} ${o.size ?? fs}px ${font}`).text(t);
    const defs = svg.append("defs");
    const grad = (id, stops) => {
      const lg = defs.append("linearGradient").attr("id", id);
      stops.forEach(([o, k]) => lg.append("stop").attr("offset", o).style("stop-color", v(k)).style("stop-opacity", 0.45));
    };
    const id = cover ? "zoom-cover" : "zoom"; // gradient ids, one set per figure (the title slide has one too)
    grad(`${id}-late`, [[0, "gold"], [0.75, "cool"], [1, "violet"]]);
    grad(`${id}-early`, [[0, "pink"], [0.5, "hot"], [1, "gold"]]);
    // one funnel: time from 10^L0 to 10^L1 s between x0 and x1, half-height h0 to h1 around y. Each
    // event: a line across the funnel, with its name and time above it (or below, with o.below)
    const funnel = (grp, [x0, x1, y, h0, h1], { L0, L1, fillId, events }) => {
      const X = (L) => x0 + (L - L0) / (L1 - L0) * (x1 - x0), half = (x) => h0 + (h1 - h0) * ((x - x0) / (x1 - x0)) ** 0.8;
      const xs = d3.range(x0, x1 + 1, 5);
      const top = xs.map((x) => [x, y - half(x)]), bot = xs.map((x) => [x, y + half(x)]).reverse();
      grp.append("path").attr("d", d3.line()([...top, ...bot]) + "Z").style("fill", `url(#${fillId})`).style("stroke", v("ink-soft")).style("stroke-width", 1.5);
      for (const [L, name, time, o = {}] of events) {
        const x = X(L) , hh = half(x), xt = x + (o.dx ?? 0);
        grp.append("line").attr("x1", x).attr("x2", x).attr("y1", y - hh).attr("y2", y + hh).style("stroke", v("ink")).style("stroke-width", 2);
        const [yn, yt] = o.below ? [y + hh + fs + 4, y + hh + fs + ft + 8] : [y - hh - ft - 14, y - hh - 10];
        text(grp, xt, yn, name, v(o.col ?? "ink"), { anchor: o.anchor });
        text(grp, xt, yt, time, v("ink-soft"), { anchor: o.anchor, weight: 600, size: ft });
      }
      return { X, half };
    };
    // top: 1 s to today (4.35e17 s)
    const [tx0, , yT] = G.top, s0 = g(0);
    funnel(s0, G.top, { L0: 0, L1: 17.64, fillId: `${id}-late`, events: [
      [0, "", "1 s", { anchor: "start", dx: -6 }],
      [2.26, "nucleosynthesis", "3 min", { dx: 20, anchor: cover ? "start" : "middle" }],
      [13.08, "CMB", "380 000 yr"],
      [15.8, "first stars", "200 Myr", cover ? { below: true } : { dx: -10 }],
      [17.64, "today", "13.8 Gyr", { anchor: "end" }],
    ] });
    if (!cover) text(s0, 540, yT + 50, "1 s to today: lectures 1–12", v("ink-soft"), { weight: 600, size: 15 });
    // the zoom: a frame round the left tip, and lines out to the lower panel
    const s1 = g(1), [fx, fy] = G.fr;
    s1.append("rect").attr("x", tx0 - 14).attr("y", yT - 20).attr("width", 28).attr("height", 40).attr("rx", 4).style("fill", "none").style("stroke", v("accent")).style("stroke-width", 2);
    for (const [xa, xb] of [[tx0 - 14, fx], [tx0 + 14, W - fx]]) s1.append("line").attr("x1", xa).attr("y1", yT + 20).attr("x2", xb).attr("y2", fy).style("stroke", v("accent")).style("stroke-width", 1.5).style("stroke-dasharray", "5 4");
    s1.append("rect").attr("x", fx).attr("y", fy).attr("width", W - 2 * fx).attr("height", H - fy - 4).attr("rx", 10).style("fill", tint("accent", 5)).style("stroke", v("accent")).style("stroke-width", 2);
    text(s1, fx + 14, fy + ft + 7, "the first second, zoomed in", v("accent"), { anchor: "start", weight: 600, size: ft });
    // bottom: 10^-43 s to 1 s
    const yB = G.bot[2], f = funnel(s1, G.bot, { L0: -43, L1: 0, fillId: `${id}-early`, events: [
      [-43, "Planck time", "10⁻⁴³ s", { anchor: "start", dx: -6, col: "violet" }],
      [-36, "GUT", "10⁻³⁶ s", { col: "pink", below: cover }],
      [-12, "electroweak", "10⁻¹² s", { col: "good" }],
      [-5, "protons, neutrons", "10⁻⁵ s", cover ? { below: true } : {}],
      [0, "", "1 s", { anchor: "end" }],
    ] });
    // inflation: a band just after the GUT time
    const s2 = g(2), xa = f.X(-36), xb = f.X(-34);
    s2.append("rect").attr("x", xa).attr("y", yB - 13).attr("width", xb - xa).attr("height", 26).style("fill", tint("violet", 35)).style("stroke", v("violet")).style("stroke-width", 1.5);
    if (cover) text(s2, xb + 8, yB - f.half(xb) - 10, "inflation", v("violet"), { anchor: "start", size: fs + 1 });
    else text(s2, xa, yB + 36, "inflation: this lecture", v("violet"), { anchor: "start", size: fs + 1 });
    box.replaceChildren(svg.node());
    if ("steps" in box.dataset) showSteps(box);
  },
  unify: (box) => {
    const W = 650, H = 458, font = css("--f-ui");
    const v = (k) => `var(--${k})`, tint = (k, a) => `color-mix(in srgb, var(--${k}) ${a}%, transparent)`;
    const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).style("width", `${+(box.dataset.w ?? W)}px`).style("height", "auto")
      .attr("aria-label", "The four forces join as we go back in time: electromagnetic and weak at 1 TeV, then the strong force at 10^12 TeV, then perhaps gravity at 10^16 TeV");
    const g = (step) => svg.append("g").attr("class", `step-${step}`);
    const path = (grp, d, col, dash) => grp.append("path").attr("d", d).style("fill", "none").style("stroke", col).style("stroke-width", 3.5).style("stroke-dasharray", dash ?? null).style("stroke-linecap", "round");
    const text = (grp, x, y, t, col, o = {}) => grp.append("text").attr("x", x).attr("y", y).attr("text-anchor", o.anchor ?? "start").style("fill", col).style("font", `${o.weight ?? 700} ${o.size ?? 17}px ${font}`).text(t);
    const ball = (grp, x, y, r, col, t) => {
      grp.append("circle").attr("cx", x).attr("cy", y).attr("r", r).style("fill", v(col));
      if (t) text(grp, x, y + r * 0.45, t, v("bg"), { anchor: "middle", size: r * 1.25 });
    };
    // the four boxes: gravity, strong, weak, electromagnetic (top to bottom)
    const bx = 420, bw = 226, bh = 64, ys = { grav: 40, strong: 114, weak: 188, em: 262 };
    const forces = [["grav", "violet", "gravity"], ["strong", "pink", "strong"], ["weak", "good", "weak"], ["em", "gold", "electromagnetic"]];
    const boxes = g(0);
    for (const [k, c, name] of forces) {
      const y = ys[k];
      boxes.append("rect").attr("x", bx).attr("y", y - bh / 2).attr("width", bw).attr("height", bh).attr("rx", 10)
        .style("fill", tint(c, 14)).style("stroke", tint(c, 65)).style("stroke-width", 2);
      text(boxes, bx + 86, y + 7, name, v(c), { size: name.length > 8 ? 16 : 21 });
      const ic = boxes.append("g").attr("transform", `translate(${bx + 42},${y}) scale(1.3)`);
      if (k === "grav") {
        ic.append("ellipse").attr("rx", 22).attr("ry", 8).style("fill", "none").style("stroke", v("ink-soft")).style("stroke-width", 1.2).style("stroke-dasharray", "3 3");
        ic.append("circle").attr("r", 9).style("fill", v("violet"));
        ic.append("circle").attr("cx", 21).attr("cy", 3).attr("r", 3.5).style("fill", v("ink-soft"));
      } else if (k === "strong") {
        ball(ic, -7, -7, 7.5, "cool", "p"); ball(ic, 7, -7, 7.5, "hot", "n"); ball(ic, -7, 7, 7.5, "hot", "n"); ball(ic, 7, 7, 7.5, "cool", "p");
      } else if (k === "weak") {
        ball(ic, -17, 0, 7.5, "hot", "n");
        ic.append("path").attr("d", "M -7 0 H 4").style("stroke", v("ink")).style("stroke-width", 2);
        ic.append("path").attr("d", "M 8 0 l -6 -4 v 8 z").style("fill", v("ink"));
        ball(ic, 17, 0, 7.5, "cool", "p");
      } else {
        for (const rot of [0, 60]) ic.append("ellipse").attr("rx", 18).attr("ry", 6).attr("transform", `rotate(${rot})`).style("fill", "none").style("stroke", v("ink-soft")).style("stroke-width", 1.2);
        ic.append("circle").attr("r", 4.5).style("fill", v("cool"));
        ic.append("circle").attr("cx", 18).attr("r", 2.8).style("fill", v("gold"));
        ic.append("path").attr("d", "M 8 -18 q 3 -4 6 0 t 6 0 t 6 0").style("fill", "none").style("stroke", v("gold")).style("stroke-width", 1.8);
      }
    }
    // the joins, earliest at the left: TOE (x 70), GUT (x 160), electroweak (x 330)
    const xe = 330, xg = 160, xt = 70, ye = (ys.weak + ys.em) / 2, yg = (ys.strong + ye) / 2 + 6, yt = (ys.grav + yg) / 2;
    const s1 = g(1);
    path(s1, `M ${bx} ${ys.weak} H ${xe + 50} C ${xe + 25} ${ys.weak}, ${xe + 20} ${ye}, ${xe} ${ye}`, v("good"));
    path(s1, `M ${bx} ${ys.em} H ${xe + 50} C ${xe + 25} ${ys.em}, ${xe + 20} ${ye}, ${xe} ${ye}`, v("gold"));
    path(s1, `M ${xe} ${ye} H ${xg + 60}`, v("ink-soft"));
    text(s1, (xe + xg + 60) / 2, ye + 24, "electroweak", v("ink-soft"), { anchor: "middle", weight: 600, size: 16 });
    const s2 = g(2);
    path(s2, `M ${bx} ${ys.strong} H ${xg + 60} C ${xg + 30} ${ys.strong}, ${xg + 20} ${yg}, ${xg} ${yg}`, v("pink"));
    path(s2, `M ${xg + 60} ${ye} C ${xg + 30} ${ye}, ${xg + 20} ${yg}, ${xg} ${yg}`, v("ink-soft"));
    text(s2, xg, yg + 30, "GUT", v("ink-soft"), { anchor: "middle", weight: 600, size: 16 });
    const s3 = g(3);
    path(s3, `M ${bx} ${ys.grav} H ${xt + 70} C ${xt + 35} ${ys.grav}, ${xt + 20} ${yt}, ${xt} ${yt}`, v("violet"));
    path(s3, `M ${xg} ${yg} C ${xg - 40} ${yg}, ${xt + 30} ${yt}, ${xt} ${yt}`, v("ink-soft"), "6 6");
    text(s3, xt - 4, yt - 16, "TOE ?", v("ink-soft"), { anchor: "middle", weight: 600, size: 16 });
    // the time axis, then the table: one row each for E, T and t; a column fills in with each join
    const ya = 326, rows = [["E (TeV)", 368], ["T (K)", 404], ["t (s)", 440]];
    const ax = g(0);
    ax.append("line").attr("x1", 20).attr("x2", bx - 12).attr("y1", ya).attr("y2", ya).style("stroke", v("ink-soft")).style("stroke-width", 1.5);
    ax.append("path").attr("d", `M ${bx - 4} ${ya} l -12 -6 v 12 z`).style("fill", v("ink-soft"));
    text(ax, bx - 22, ya - 8, "time →", v("ink-soft"), { anchor: "end", weight: 600, size: 15 });
    const tb = g(0);
    for (const [i, y] of [344, 385, 421, 456].entries()) tb.append("line").attr("x1", 20).attr("x2", bx + bw).attr("y1", y).attr("y2", y).style("stroke", v("edge")).style("stroke-width", i === 0 ? 2 : 1.2);
    for (const [lab, y] of rows) text(tb, bx + 12, y, lab, v("ink"), { size: 19 });
    const cols = [[1, xe, ["1", "10¹⁶", "10⁻¹²"]], [2, xg, ["10¹²", "10²⁸", "10⁻³⁶"]], [3, xt, ["10¹⁶", "10³²", "10⁻⁴³"]]];
    for (const [st, x, vals] of cols) {
      const c = g(st);
      vals.forEach((t, i) => text(c, x, rows[i][1], t, v("ink"), { anchor: "middle", weight: 600, size: 19 }));
    }
    box.replaceChildren(svg.node());
    if ("steps" in box.dataset) showSteps(box);
  },

  plane: (box) => {
    const C = colours(), cm = [0, 1], cl = [0, 1.2], nx = 201, ny = 241, sD = 0.006, sm = 0.12;
    cmbGrid ??= (() => {
      const D0 = DM(fit.Om, 1 - fit.Om - Orad(fit.h), fit.h), v = new Float64Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const Om = Math.max(cm[0] + ((cm[1] - cm[0]) * i) / (nx - 1), 0.005), OL = cl[0] + ((cl[1] - cl[0]) * j) / (ny - 1);
        const d = DM(Om, OL, Math.sqrt(0.143 / Om));
        v[j * nx + i] = isFinite(d) ? -(((d / D0 - 1) / sD) ** 2 + ((Om - fit.Om) / sm) ** 2) : -1e3;
      }
      return Array.from(v);
    })();
    const extra = [
      Plot.contour(cmbGrid, { width: nx, height: ny, x1: cm[0], x2: cm[1], y1: cl[0], y2: cl[1], thresholds: [-5.99], fill: C.hot, fillOpacity: 0.6, stroke: C.hot, strokeWidth: 1.5 }),
      Plot.text([[0.6, 0.35]], { text: () => "CMB peaks", fill: C.hot, fontWeight: 700, textAnchor: "end" }),
      Plot.dot([[0.31, 0.69]], { symbol: "star", r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1 }),
      Plot.link([[0.33, 0.71, 0.6, 0.92]], { x1: "0", y1: "1", x2: "2", y2: "3", stroke: C.gold, strokeWidth: 1.5 }),
      Plot.text([[0.6, 0.92]], { text: () => "Benchmark", fill: C.gold, fontWeight: 700, textAnchor: "start", dx: 4, stroke: C.bg, strokeWidth: 5, paintOrder: "stroke" }),
    ];
    box.replaceChildren(snPlane(C, { font: css("--f-ui"), width: +(box.dataset.w ?? 420), height: +(box.dataset.h ?? 460), extra }));
  },

  // the horizon distance (accent) and the size of the region we see today (hot), with N e-foldings of
  // inflation (data-k="N", or data-n for a fixed N) and without (dashed); after Ryden Fig. 10.3
  history: (box, s) => {
    const C = colours(), N = s.N ?? +(box.dataset.n ?? 65), m = toy(N), m0 = toy(0), ts = times(N);
    const L = (f) => ts.map((t) => [Math.log10(t), Math.log10(f(t))]);
    const yTop = 20, yBot = -35;
    const marks = [
      Plot.rectX([0], { x1: Math.log10(ti), x2: Math.log10(m.tf), y1: yBot, y2: yTop, fill: C.violet, fillOpacity: 0.12 }),
      Plot.text([[Math.log10(Math.sqrt(ti * m.tf)), yTop - 2]], { text: () => (N ? "inflation" : ""), fill: C.violet, fontWeight: 700, textAnchor: "middle" }),
      Plot.line(L(m0.dhor), { stroke: C.ink_soft, strokeWidth: 2, strokeDasharray: "5 5" }),
      Plot.line(L(m.vis), { stroke: C.hot, strokeWidth: 3 }),
      Plot.line(L(m.dhor), { stroke: C.accent, strokeWidth: 3.5 }),
      Plot.text([[-39, Math.log10(m0.dhor(1e-39)) - 3.5]], { text: () => "horizon, no inflation", fill: C.ink_soft, fontWeight: 600, textAnchor: "start" }),
      // labels: the upper line's above it, the lower line's below it
      ...(() => {
        const h = Math.log10(m.dhor(1e-9)), v = Math.log10(m.vis(1e-9)), up = 4, down = -6;
        return [
          Plot.text([[-9, h + (h >= v ? up : down)]], { text: () => "horizon", fill: C.accent, fontWeight: 700, textAnchor: "middle" }),
          Plot.text([[-9, v + (h >= v ? down : up)]], { text: () => "region we see today", fill: C.hot, fontWeight: 700, textAnchor: "middle" }),
        ];
      })(),
    ];
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560), height: +(box.dataset.h ?? 380), marginLeft: 62, marginBottom: 46, marginTop: 28, marginRight: 16, style: style(C),
      x: logT, y: { domain: [yBot, yTop], ticks: [-30, -20, -10, 0, 10, 20], tickFormat: (d) => pow10(d), label: "↑ size (m)", labelAnchor: "top", labelArrow: "none" },
      marks,
    }, C.ink)));
    // before inflation: the region we see today, compared with the horizon
    const r = m.vis(ti) / m.dhor(ti), k = Math.round(Math.log10(r));
    fill(box, {
      N, ratio: r < 1 ? `${r < 0.01 ? pow10(k) : r.toFixed(2)} of the horizon: in causal contact` : `${pow10(k)} times the horizon: never in contact`,
    });
  },

  // the scale factor a(t) with N e-foldings of inflation (data-k="N") and without (dashed)
  scale: (box, s) => {
    const C = colours(), N = s.N ?? 65, m = toy(N), m0 = toy(0), ts = times(N);
    const L = (f) => ts.map((t) => [Math.log10(t), Math.log10(f(t))]);
    const yTop = 0, yBot = -60;
    // a grows by e^N: written out for small N, else as a power of ten
    const grow = N / Math.LN10 < 2 ? `${+Math.exp(N).toFixed(1)}` : pow10(Math.round(N / Math.LN10));
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560), height: +(box.dataset.h ?? 360), marginLeft: 62, marginBottom: 46, marginTop: 28, marginRight: 16, style: style(C),
      x: logT, y: { domain: [yBot, yTop], ticks: [-60, -40, -20, 0], tickFormat: (d) => pow10(d), label: "↑ scale factor a", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.rectX([0], { x1: Math.log10(ti), x2: Math.log10(m.tf), y1: yBot, y2: yTop, fill: C.violet, fillOpacity: 0.12 }),
        Plot.line(L(m0.a), { stroke: C.ink_soft, strokeWidth: 2, strokeDasharray: "5 5" }),
        Plot.line(L(m.a), { stroke: C.accent, strokeWidth: 3.5 }),
        Plot.text([[-38, -4]], { text: () => `${N} e-folding${N === 1 ? "" : "s"}: a grows by e${sup(N)} ≈ ${grow}`, fill: C.violet, fontWeight: 700, textAnchor: "start" }),
        Plot.text([[-12, Math.log10(m.a(1e-12)) + 4]], { text: () => "a ∝ t½", fill: C.accent, fontWeight: 700, textAnchor: "middle" }),
      ],
    }, C.ink)));
    // the slide's bullets: how long inflation lasts, N/Hi = N ti, and how much a grows, e^N
    const dt = N * ti, k = Math.floor(Math.log10(dt || 1)), man = dt / 10 ** k;
    const dtTxt = N === 0 ? "0 s" : `${man === 1 ? "" : `${+man.toFixed(1)}×`}${pow10(k)} s`;
    fill(box, { N, dt: dtTxt, grow });
  },

  // a patch of a CMB-like sky, 30° × 18°, with circles the size of the horizon at last scattering
  // (θhor ≈ 1.1°) on the next click. The field is a sum of random waves (wavelengths of about 0.5°–8°),
  // only to look like the CMB; the colours are exaggerated about 10⁵ times.
  // data-img: a real map (e.g. the Planck 10° × 10° patch) in place of the made-up one; data-deg: its width
  patches: (box) => {
    const C = colours(), W = +(box.dataset.w ?? 560), H = +(box.dataset.h ?? 336), degW = +(box.dataset.deg ?? 30), px = W / degW;
    let map;
    if (box.dataset.img) {
      map = document.createElement("img");
      map.src = box.dataset.img; map.alt = box.dataset.alt ?? "";
      map.style.cssText = `display: block; width: ${W}px; height: ${H}px; margin: 0; border: 0;`;
    } else {
      const rng = d3.randomLcg(11), K = 90;
      const waves = d3.range(K).map(() => {
        const lam = 0.5 * 16 ** rng(), th = 2 * Math.PI * rng();
        return { kx: (2 * Math.PI / lam) * Math.cos(th), ky: (2 * Math.PI / lam) * Math.sin(th), ph: 2 * Math.PI * rng(), amp: lam ** 0.5 };
      });
      const norm = Math.sqrt(d3.sum(waves, (w) => w.amp ** 2) / 2);
      const lo = d3.interpolateRgb(C.cool, "#f4f1ea"), hi = d3.interpolateRgb("#f4f1ea", C.hot);
      const col = (v) => (v < 0 ? lo(1 + Math.max(v, -1)) : hi(Math.min(v, 1)));
      const [cv, g] = canvas(W, H), b = 2;
      map = cv;
      for (let y = 0; y < H; y += b) for (let x = 0; x < W; x += b) {
        const X = x / px, Y = y / px;
        let v = 0;
        for (const w of waves) v += w.amp * Math.cos(w.kx * X + w.ky * Y + w.ph);
        g.fillStyle = col(v / norm / 2.2); g.fillRect(x, y, b, b);
      }
    }
    // the circles: 1.1° across, on a hexagonal grid
    const svg = d3.create("svg").attr("width", W).attr("height", H).style("position", "absolute").style("left", 0).style("top", 0);
    const grp = svg.append("g").attr("class", "step-1");
    const d = 1.1 * px;
    for (let j = 0, y = d / 2; y < H; j++, y += d * 0.866) for (let x = d / 2 + (j % 2) * d / 2; x < W; x += d)
      grp.append("circle").attr("cx", x).attr("cy", y).attr("r", d / 2 - 0.6).attr("fill", "none").attr("stroke", box.dataset.img ? "#0f172a" : C.ink).attr("stroke-width", box.dataset.img ? 1.3 : 1).attr("stroke-opacity", box.dataset.img ? 0.65 : 0.5);
    // a scale bar
    const sb = svg.append("g").attr("class", "step-1");
    sb.append("rect").attr("x", W - 160).attr("y", H - 42).attr("width", 150).attr("height", 32).attr("rx", 6).attr("fill", C.bg).attr("fill-opacity", 0.9);
    sb.append("line").attr("x1", W - 150).attr("x2", W - 150 + d).attr("y1", H - 26).attr("y2", H - 26).attr("stroke", C.gold).attr("stroke-width", 4);
    const lab = sb.append("text").attr("x", W - 150 + d + 8).attr("y", H - 20).attr("fill", C.gold).style("font", `700 17px ${css("--f-ui")}`);
    lab.append("tspan").text("θ"); lab.append("tspan").attr("baseline-shift", "sub").style("font-size", "12px").text("hor"); lab.append("tspan").text(" ≈ 1.1°");
    const wrap = document.createElement("div");
    wrap.style.cssText = `position: relative; width: ${W}px; height: ${H}px; border-radius: 8px; overflow: hidden;`;
    wrap.append(map, svg.node());
    box.replaceChildren(wrap);
    if ("steps" in box.dataset) showSteps(box);
  },

  // the inflaton potential V(φ) = V0 (1 − (φ/φ0)⁴)², after Ryden Fig. 10.4: a broad, nearly flat plateau
  // (false vacuum) and a minimum at φ0 (true vacuum). The ball rolls slowly along the plateau
  // (inflation: the e-folding counter runs), falls, and oscillates about φ0 with a decaying amplitude
  // (reheating). Scripted, not solved. The PDF shows the ball on the plateau.
  inflaton: (box) => {
    box._stop?.();
    const C = colours(), W = +(box.dataset.w ?? 560), H = +(box.dataset.h ?? 340);
    const [cv, g] = canvas(W, H), font = (px, w = 600) => `${w} ${px}px ${css("--f-ui")}`;
    const x0 = 50, x1 = W - 20, yTop = 60, yBot = H - 60, f0 = 1, fMin = -0.08, fMax = 1.17;
    const V = (f) => (1 - (f / f0) ** 4) ** 2;
    const X = (f) => x0 + ((f - fMin) / (fMax - fMin)) * (x1 - x0), Y = (v) => yBot - v * (yBot - yTop);
    const rb = 10;
    // a ball resting on the curve at φ
    const ball = (f) => {
      const h = 1e-3, m = (Y(V(f + h)) - Y(V(f - h))) / (X(f + h) - X(f - h)), n = Math.hypot(1, m);
      return [X(f) + (m / n) * rb, Y(V(f)) - rb / n];
    };
    const T1 = 7, T2 = 1.2, T3 = 6, hold = 2; // slow roll, fall, oscillations, pause (s)
    const phi = (t) => {
      if (t < T1) return 0.02 + 0.6 * (t / T1) ** 3;
      if (t < T1 + T2) { const u = (t - T1) / T2; return 0.62 + (f0 - 0.62 + 0.12) * u * u; }
      const u = t - T1 - T2; return f0 + 0.12 * Math.exp(-u / 1.4) * Math.cos(2 * Math.PI * u / 0.9);
    };
    const draw = (t) => {
      g.clearRect(0, 0, W, H);
      // axes
      g.strokeStyle = C.ink; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x0, yTop - 30); g.lineTo(x0, yBot + 10); g.lineTo(x1, yBot + 10); g.stroke();
      g.fillStyle = C.ink; g.font = font(17); g.textAlign = "left";
      g.fillText("V(φ)", x0 + 8, yTop - 30);
      g.textAlign = "right"; g.fillText("inflaton field φ →", x1, H - 8);
      g.textAlign = "center"; g.fillStyle = C.ink_soft; g.font = font(15);
      g.fillText("0", X(0), yBot + 30); g.fillText("φ₀", X(f0), yBot + 30);
      g.textAlign = "right"; g.fillText("V₀", x0 - 8, Y(1) + 5);
      // the potential
      g.beginPath();
      for (let f = fMin; f <= fMax + 1e-9; f += 0.004) (f === fMin ? g.moveTo : g.lineTo).call(g, X(f), Y(V(f)));
      g.strokeStyle = C.accent; g.lineWidth = 3.5; g.stroke();
      // labels: under the plateau, and left of the falling curve
      g.font = font(16, 700); g.textAlign = "left";
      g.fillStyle = C.violet; g.fillText("plateau:", X(0.04), Y(1) + 34); g.fillText("slow roll, inflation", X(0.04), Y(1) + 54);
      g.textAlign = "right";
      g.fillStyle = C.good; g.fillText("valley at φ₀:", X(0.8), Y(0.24));
      g.fillStyle = C.hot; g.fillText("oscillations decay,", X(0.8), Y(0.24) + 20); g.fillText("reheating", X(0.8), Y(0.24) + 40);
      // the ball
      const f = phi(t), [bx, by] = ball(f);
      g.beginPath(); g.arc(bx, by, rb, 0, 2 * Math.PI); g.fillStyle = C.gold; g.fill();
      // e-foldings so far, then reheating
      const N = Math.min(65, Math.round(65 * Math.min(t / T1, 1) ** 0.7));
      g.font = font(17, 700); g.textAlign = "left";
      if (t < T1 + T2) { g.fillStyle = C.violet; g.fillText(`e-foldings so far: ${N}`, x0 + 4, H - 8); }
      else { g.fillStyle = C.hot; g.fillText("energy V₀ → particles: hot again", x0 + 4, H - 8); }
    };
    let raf, last, t = 0;
    const frame = (ms) => {
      raf = requestAnimationFrame(frame);
      if (pdf()) { if (!last) { draw(T1 * 0.75); last = 1; } return; }
      if (!box.closest("section").classList.contains("present")) { last = undefined; t = 0; return; }
      const dt = last ? Math.min((ms - last) / 1000, 0.05) : 0; last = ms; t = (t + dt) % (T1 + T2 + T3 + hold);
      draw(Math.min(t, T1 + T2 + T3));
    };
    box._stop = () => cancelAnimationFrame(raf);
    box.replaceChildren(cv);
    raf = requestAnimationFrame(frame);
  },
};

for (const box of document.querySelectorAll(".w-fig[data-widget]")) {
  if (!widgets[box.dataset.widget]) continue; // a figure of another lecture's widgets (Lecture 14 loads several)
  const section = box.closest("section");
  const inputs = [...section.querySelectorAll("[data-k]")];
  // the PDF shows the value in data-pdf (e.g. the solved case), the slides start from value
  if (pdf()) for (const el of inputs) if (el.dataset.pdf) el.value = el.dataset.pdf;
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
