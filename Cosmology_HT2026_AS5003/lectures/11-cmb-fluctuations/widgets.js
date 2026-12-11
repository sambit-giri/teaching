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
const colours = () => Object.fromEntries(["ink", "ink-soft", "accent", "hot", "cool", "good", "gold", "violet", "pink", "edge", "bg"].map((k) => [k.replace("-", "_"), css(`--${k}`)]));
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
const lAxis = { type: "log", domain: [1, 2500], ticks: [1, 10, 100, 1000], tickFormat: (d) => String(d), label: "multipole l →", labelAnchor: "right", labelArrow: "none" };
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

// a Mollweide map W × H: the projection and the (x, y, θ, φ) of every 2 px pixel inside the sphere
const skyPixels = (W, H) => {
  const proj = d3.geoMollweide().fitExtent([[4, 4], [W - 4, H - 4]], { type: "Sphere" }), pts = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const p = proj.invert([x + 1, y + 1]);
    if (p && Math.abs(p[0]) <= 180 && proj(p) && Math.hypot(proj(p)[0] - x - 1, proj(p)[1] - y - 1) < 0.5) pts.push([x, y, (90 - p[1]) * Math.PI / 180, p[0] * Math.PI / 180]);
  }
  return { proj, pts };
};
// draw values in [−1, 1] at the pixels of skyPixels, with the graticule and the outline
const skyCanvas = (C, W, H, sky, vals, extra = 0) => {
  const [cv, g] = canvas(W, H + extra), col = diverging(C);
  sky.pts.forEach((p, i) => { g.fillStyle = col(vals[i]); g.fillRect(p[0], p[1], 2, 2); });
  const path = d3.geoPath(sky.proj, g);
  g.beginPath(); path(d3.geoGraticule10()); g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 1; g.stroke();
  g.beginPath(); path({ type: "Sphere" }); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke();
  return [cv, g];
};

// the opposite of showSteps: elements with class until-k fade out once k fragment groups are shown
const hideSteps = (box) => {
  const sec = box.closest("section");
  const update = () => {
    const shown = /print-pdf/.test(location.search) ? Infinity : new Set([...sec.querySelectorAll(".fragment.visible")].map((f) => f.dataset.fragmentIndex)).size;
    for (const g of box.querySelectorAll("[class*='until-']")) {
      const k = +[...g.classList].find((c) => c.startsWith("until-")).slice(6);
      g.style.opacity = shown < k ? 1 : 0;
    }
  };
  update();
  if (!box.dataset.boundHide) { box.dataset.boundHide = "1"; for (const ev of ["fragmentshown", "fragmenthidden", "slidechanged"]) Reveal.on(ev, update); }
};

// a sphere seen from longitude −20°, elevation 20°, as an SVG W × H, with its outline and equator; returns
// the SVG and drawing helpers in 3D: line, curve (dashed where behind the sphere), text, dot
function sphereView(C, W, H) {
  const R = Math.min(W, H) * 0.36, cx = W * 0.5, cy = H * 0.55, az = (-20 * Math.PI) / 180, el = (20 * Math.PI) / 180;
  // screen (X, Y) and depth (> 0: in front of the sphere)
  const pr = ([x, y, z]) => {
    const x1 = x * Math.cos(az) - y * Math.sin(az), y1 = x * Math.sin(az) + y * Math.cos(az);
    return { X: cx + R * y1, Y: cy - R * (z * Math.cos(el) - x1 * Math.sin(el)), d: x1 * Math.cos(el) + z * Math.sin(el) };
  };
  const sph = (t, f, r = 1) => [r * Math.sin(t) * Math.cos(f), r * Math.sin(t) * Math.sin(f), r * Math.cos(t)];
  const svg = d3.create("svg").attr("width", W).attr("height", H).style("font", `600 18px ${css("--f-ui")}`).style("overflow", "visible");
  const line = (pts, o) => { const p = pts.map(pr); svg.append("path").attr("d", d3.line().x((q) => q.X).y((q) => q.Y)(p)).attr("fill", "none").attr("stroke", o.c ?? C.ink).attr("stroke-width", o.w ?? 1.5).attr("stroke-dasharray", o.dash ?? null); };
  const curve = (pts, o) => { let run = [], front = null; for (const q of pts) { const f = pr(q).d >= -1e-9; if (front !== null && f !== front) { line(run, { ...o, dash: front ? null : "4 4" }); run = [run[run.length - 1]]; } run.push(q); front = f; } line(run, { ...o, dash: front ? null : "4 4" }); };
  const text = (q, t, c, dx = 0, dy = 0, anchor = "middle") => { const p = pr(q); svg.append("text").attr("x", p.X + dx).attr("y", p.Y + dy).attr("text-anchor", anchor).attr("fill", c).text(t); };
  const dot = (q, c) => { const p = pr(q); svg.append("circle").attr("cx", p.X).attr("cy", p.Y).attr("r", 6).attr("fill", c); };
  const ts = d3.range(0, 1.0001, 0.01);
  svg.append("circle").attr("cx", cx).attr("cy", cy).attr("r", R).attr("fill", C.cool).attr("fill-opacity", 0.06).attr("stroke", C.ink).attr("stroke-width", 1.5);
  curve(ts.map((u) => sph(Math.PI / 2, 2 * Math.PI * u)), { c: C.ink_soft, w: 1.2 }); // the equator
  return { svg, sph, line, curve, text, dot, ts };
}

// the angles θ (from the north pole) and φ (around the equator, from the x axis) of a point on a sphere;
// θ in the accent colour, φ in violet
function sphereAngles(C, W, H) {
  const { svg, sph, line, curve, text, dot, ts } = sphereView(C, W, H), th = (55 * Math.PI) / 180, ph = (75 * Math.PI) / 180;
  line([[0, 0, 0], [0, 0, 1.35]], { c: C.ink_soft }); text([0, 0, 1.35], "north pole", C.ink_soft, 0, -8);
  line([[0, 0, 0], [1.45, 0, 0]], { c: C.ink_soft, dash: "4 4" }); text([1.45, 0, 0], "φ = 0", C.ink_soft, -6, 20);
  curve(ts.map((u) => sph(Math.PI * u, ph)), { c: C.ink_soft, w: 1.2 }); // the meridian of the point
  line([[0, 0, 0], sph(Math.PI / 2, ph)], { c: C.ink_soft, dash: "4 4" });
  line([[0, 0, 0], sph(th, ph)], { c: C.ink, w: 2 });
  dot(sph(th, ph), C.hot);
  text(sph(th, ph), "(θ, φ)", C.ink, 14, -10, "start");
  curve(ts.map((u) => sph(th * u, ph, 0.45)), { c: C.accent, w: 3 }); text(sph(th / 2, ph, 0.62), "θ", C.accent, 0, 6);
  curve(ts.map((u) => sph(Math.PI / 2, ph * u, 0.5)), { c: C.violet, w: 3 }); text(sph(Math.PI / 2, ph / 2, 0.5), "φ", C.violet, 0, 24);
  return svg.node();
}

// two directions n̂ and n̂' on the sky, separated by the angle θ (gold): at the centre and along the sky
// the two directions as (θ, φ) in degrees, on the sphere and on the map below it
const pair = [[35, -35], [80, 55]];
function sphereSeparation(C, W, H) {
  const { svg, sph, line, curve, text, dot, ts } = sphereView(C, W, H), rad = Math.PI / 180;
  const [a, b] = pair.map(([t, f]) => sph(t * rad, f * rad));
  const ang = Math.acos(d3.sum(a, (v, k) => v * b[k]));
  // the point a fraction u of the way from a to b along the great circle, at radius r
  const slerp = (u, r = 1) => a.map((v, k) => (r * (Math.sin((1 - u) * ang) * v + Math.sin(u * ang) * b[k])) / Math.sin(ang));
  curve(ts.map((u) => slerp(u)), { c: C.gold, w: 2 }); // the separation along the sky
  line([[0, 0, 0], a], { c: C.ink, w: 2 }); line([[0, 0, 0], b], { c: C.ink, w: 2 });
  curve(ts.map((u) => slerp(u, 0.45)), { c: C.gold, w: 3 }); text(slerp(0.5, 0.3), "θ", C.gold, 0, 6);
  dot(a, C.hot); dot(b, C.hot);
  // n with a hat drawn as a separate character (combining accents render poorly in SVG)
  const hat = (q, prime, dx, dy) => { text(q, prime ? "n′" : "n", C.ink, dx, dy, "start"); text(q, "^", C.ink, dx + 1, dy - 9, "start"); };
  hat(a, false, -24, -8); hat(b, true, 10, 24);
  return svg.node();
}

// the wiggly 1D signal of the waves and corr1d widgets: wave number i, amplitude A, phase phi
const wiggle = [{ i: 1, A: 1, phi: 0.4 }, { i: 3, A: 0.55, phi: 2.1 }, { i: 9, A: 0.3, phi: 0.9 }];
const waveColours = (C) => [C.accent, C.violet, C.pink];
const wiggleAt = (x) => d3.sum(wiggle, (w) => w.A * Math.sin(2 * Math.PI * w.i * x - w.phi));

const widgets = {
  // the Planck temperature power spectrum ΔT(l) with the CAMB model of the Planck best fit. data-marks
  // lists extra marks: "scales" (the angles θ ≈ 180°/l), "horizon" (lhor ≈ 160), "plateau" (the
  // Sachs–Wolfe plateau), "peaks" and "harmonics" (the peaks one by one, with well sizes), each as name:k to show it after k groups of clicks (with data-steps)
  spectrum: (box) => {
    const C = colours(), steps = "steps" in box.dataset;
    const at = Object.fromEntries((box.dataset.marks ?? "").split(",").filter(Boolean).map((m) => [m.split(":")[0], +(m.split(":")[1] ?? 0)]));
    const list = Object.keys(at), step = (name) => `step-${steps ? at[name] : 0}`;
    const extra = {
      scales: () => [
        Plot.text([[10, 88], [100, 88], [1000, 88]], { text: (d) => `θ ≈ ${+(180 / d[0]).toPrecision(2)}°`, fill: C.gold, className: step("scales") }),
        Plot.text([[1.15, 97]], { text: () => "← larger spots", fill: C.ink, fontWeight: 700, textAnchor: "start", className: step("scales") }),
        Plot.text([[2400, 97]], { text: () => "smaller spots →", fill: C.ink, fontWeight: 700, textAnchor: "end", className: step("scales") }),
      ],
      horizon: () => [
        Plot.ruleX([160], { y1: 0, y2: 80, stroke: C.ink_soft, strokeWidth: 2, strokeDasharray: "3 5", className: step("horizon") }),
        Plot.text([[160, 6]], { text: () => "horizon at last scattering, l ≈ 160", fill: C.ink_soft, fontWeight: 700, textAnchor: "end", dx: -8, className: step("horizon") }),
      ],
      plateau: () => [
        Plot.ruleY([30], { x1: 2, x2: 40, stroke: C.accent, strokeWidth: 4, className: step("plateau") }),
        Plot.text([[1.15, 58]], { text: () => "Sachs–Wolfe plateau", fill: C.accent, fontWeight: 700, textAnchor: "start", className: step("plateau") }),
      ],
      // the peaks as harmonics: peak i appears at step k + i, labelled with its well size and state
      harmonics: () => [
        // [label, colour, label position (l, ΔT), text anchor]: 1st above its peak, 2nd below left, 3rd above right
        ["dₛ: compressed", C.hot, null, "middle"], ["dₛ/2: rarefied", C.cool, [540, 24], "end"], ["dₛ/3: compressed", C.hot, [810, 70], "start"],
      ].flatMap(([text, fill, pos, textAnchor], i) => {
        const cls = `step-${steps ? at.harmonics + i : 0}`, p = peaks[i], below = pos && pos[1] < p[1];
        const at_ = pos ?? p, dy = pos ? (below ? [0, 18] : [-18, 0]) : [-36, -18], dx = { start: -8, end: 8 }[textAnchor] ?? 0;
        return [
          ...(pos ? [Plot.link([[p, pos]], { x1: (d) => d[0][0], y1: (d) => d[0][1] + (below ? -3 : 3), x2: (d) => d[1][0], y2: (d) => d[1][1] + (below ? 5 : -5), stroke: C.gold, strokeWidth: 1.5, className: cls })] : []),
          Plot.dot([p], { r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1.5, className: cls }),
          Plot.text([at_], { text: () => `${["1st", "2nd", "3rd"][i]} peak`, textAnchor, dx, dy: dy[0], fill: C.gold, fontWeight: 700, className: cls }),
          Plot.text([at_], { text: () => text, textAnchor, dx, dy: dy[1], fill, fontWeight: 700, className: cls }),
        ];
      }),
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
      x: lAxis,
      y: { ...dTAxis(100), ticks: [0, 20, 40, 60, 80, 100] }, marks,
    }, C.ink)));
    fill(box, { eta: e.toFixed(1), Ob: (e * 3.651e-3 / 0.68 ** 2).toFixed(3) });
  },

  // the (Ωm,0, ΩΛ,0) plane of Lecture 7 with the supernovae, plus an illustrative 95% region for the CMB
  // peaks: χ² = ((Sκ(r)/Sκ,fit − 1)/σD)² + ((Ωm,0 − Ωm,fit)/σm)², with Ωm,0 h² = 0.143 fixed by the
  // heights of the peaks. The first term is the ruler (a thin band along Ωm,0 + ΩΛ,0 ≈ 1); the second
  // stands in for the rest of the spectrum, which closes the band into a long thin ellipse (as in Ryden
  // Fig. 8.7). With data-steps: the CMB region, then the Benchmark Model, one per click.
  plane: (box) => {
    const C = colours(), steps = "steps" in box.dataset;
    const cm = [0, 1], cl = [0, 1.2], nx = 201, ny = 241, sD = 0.006, sm = 0.12;
    widgets.cmbGrid ??= (() => {
      const D0 = DM(fit.Om, 1 - fit.Om - Orad(fit.h), fit.h), v = new Float64Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const Om = Math.max(cm[0] + ((cm[1] - cm[0]) * i) / (nx - 1), 0.005), OL = cl[0] + ((cl[1] - cl[0]) * j) / (ny - 1);
        const d = DM(Om, OL, Math.sqrt(0.143 / Om));
        v[j * nx + i] = isFinite(d) ? -(((d / D0 - 1) / sD) ** 2 + ((Om - fit.Om) / sm) ** 2) : -1e3;
      }
      return Array.from(v);
    })();
    const s1 = steps ? "step-1" : "step-0", s2 = steps ? "step-2" : "step-0";
    const extra = [
      Plot.contour(widgets.cmbGrid, { width: nx, height: ny, x1: cm[0], x2: cm[1], y1: cl[0], y2: cl[1], thresholds: [-5.99], fill: C.hot, fillOpacity: 0.6, stroke: C.hot, strokeWidth: 1.5, className: s1 }),
      Plot.text([[0.6, 0.35]], { text: () => "CMB peaks", fill: C.hot, fontWeight: 700, textAnchor: "end", className: s1 }),
      Plot.dot([[0.31, 0.69]], { symbol: "star", r: 7, fill: C.gold, stroke: C.bg, strokeWidth: 1, className: s2 }),
      Plot.link([[0.33, 0.71, 0.6, 0.92]], { x1: "0", y1: "1", x2: "2", y2: "3", stroke: C.gold, strokeWidth: 1.5, className: s2 }),
      Plot.text([[0.6, 0.92]], { text: () => "Benchmark", fill: C.gold, fontWeight: 700, textAnchor: "start", dx: 4, stroke: C.bg, strokeWidth: 5, paintOrder: "stroke", className: s2 }),
    ];
    box.replaceChildren(snPlane(C, { font: css("--f-ui"), width: +(box.dataset.w ?? 420), height: +(box.dataset.h ?? 460), extra }));
    if (steps) showSteps(box);
  },

  waves: (box) => {
    // one wiggly signal (top, with the position axis), then (step 1) the three sine waves it is the sum
    // of: a long, a medium and a short one, each in its own small panel
    const C = colours(), W = +(box.dataset.w ?? 520), H = +(box.dataset.h ?? 440);
    const comps = wiggle.map((w, k) => ({ ...w, c: waveColours(C)[k], text: `${k ? "+" : "="} wave ${w.i}: wavelength L${w.i > 1 ? "/" + w.i : ""}` }));
    const xs = d3.range(0, 1.0001, 0.002);
    const wave = (w, x) => w.A * Math.sin(2 * Math.PI * w.i * x - w.phi);
    const sum = (x) => d3.sum(comps, (w) => wave(w, x));
    const hTop = Math.round(H * 0.34), hc = Math.floor((H - hTop) / 3);
    const panel = (h, axis, marks, ymax) => Plot.plot(withAxes({
      width: W, height: h + (axis ? 30 : 0), marginLeft: 20, marginRight: 16, marginTop: 24, marginBottom: axis ? 34 : 4, style: style(C),
      x: axis ? { domain: [0, 1], ticks: [], label: "position x →", labelAnchor: "right", labelArrow: "none" } : { domain: [0, 1], axis: null },
      y: { domain: [-ymax, ymax], axis: null },
      marks,
    }, C.ink));
    const top = panel(hTop, true, [
      Plot.ruleY([0], { stroke: C.edge }),
      Plot.line(xs, { x: (x) => x, y: sum, stroke: C.hot, strokeWidth: 3 }),
      Plot.text([[0, 1.85]], { text: () => "a wiggly signal", textAnchor: "start", fill: C.hot, fontWeight: 700, fontSize: 17 }),
    ], 1.95);
    const rows = comps.map((w) => {
      const p = panel(hc, false, [
        Plot.ruleY([0], { stroke: C.edge }),
        Plot.line(xs, { x: (x) => x, y: (x) => wave(w, x), stroke: w.c, strokeWidth: 3 }),
        Plot.text([[0, 1.6]], { text: () => w.text, textAnchor: "start", fill: w.c, fontWeight: 700, fontSize: 17 }),
      ], 1.7);
      p.classList.add("step-1");
      return p;
    });
    const wrap = document.createElement("div");
    wrap.append(top, ...rows);
    box.replaceChildren(wrap);
    showSteps(box);
  },

  // the correlation function of the wiggle: pairs of points a distance r = data-r (in units of L) apart
  // on the signal (top), and ξ(r) = ⟨S(x) S(x + r)⟩, averaged over x (periodic), below; step 1: what
  // each wave adds, ½A² cos(2πir/L); step 2: ξ(0) = rms² and the negative part
  corr1d: (box) => {
    const C = colours(), W = +(box.dataset.w ?? 540), H = +(box.dataset.h ?? 420), r = +(box.dataset.r ?? 0.1), wc = waveColours(C);
    const xs = d3.range(0, 1.0001, 0.002), grid = d3.range(0, 1, 0.001);
    const xi = (r) => d3.mean(grid, (x) => wiggleAt(x) * wiggleAt((x + r) % 1));
    // what wave w adds to ξ(r): ½ A² cos(2π i r)
    const part = (w, r) => 0.5 * w.A ** 2 * Math.cos(2 * Math.PI * w.i * r);
    const pairs = d3.range(6).map((k) => 0.04 + k * 0.16).map((x) => [x, (x + r) % 1]);
    const top = Plot.plot(withAxes({
      width: W, height: Math.round(H * 0.45), marginLeft: 20, marginRight: 16, marginTop: 24, marginBottom: 34, style: style(C),
      x: { domain: [0, 1], ticks: [], label: "position x →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [-2.1, 2.1], axis: null },
      marks: [
        Plot.ruleY([0], { stroke: C.edge }),
        Plot.line(xs, { x: (x) => x, y: wiggleAt, stroke: C.hot, strokeWidth: 3 }),
        Plot.link(pairs.filter(([a, b]) => b > a), { x1: (d) => d[0], x2: (d) => d[1], y1: -1.95, y2: -1.95, stroke: C.gold, strokeWidth: 2.5 }),
        Plot.ruleX(pairs.flat(), { y1: -1.95, y2: wiggleAt, stroke: C.gold, strokeOpacity: 0.6 }),
        Plot.dot(pairs.flat(), { x: (x) => x, y: wiggleAt, r: 5, fill: C.gold, stroke: C.bg }),
        Plot.text([[0, 2.0]], { text: () => "pairs of points a distance r apart", textAnchor: "start", fill: C.gold, fontWeight: 700, fontSize: 17 }),
      ],
    }, C.ink));
    const rs = d3.range(0, 0.5001, 0.0025), x0 = xi(0), xr = xi(r);
    const s1 = { className: "step-1" };
    const bottom = Plot.plot(withAxes({
      width: W, height: H - Math.round(H * 0.45), marginLeft: 50, marginRight: 16, marginTop: 30, marginBottom: 40, style: style(C),
      x: { domain: [0, 0.5], ticks: [0, 0.25, 0.5], label: "separation r / L →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [-0.85, 0.95], ticks: [0], tickFormat: () => "0", label: "↑ ξ(r)", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.ruleY([0], { stroke: C.edge }),
        // step 1: each wave's ½A² cos(2πir/L); ξ is their sum
        ...wiggle.map((w, k) => Plot.line(rs, { x: (d) => d, y: (d) => part(w, d), stroke: wc[k], strokeWidth: 2, strokeDasharray: "5 3", ...s1 })),
        ...wiggle.map((w, k) => Plot.text([[0.5, 0.95 - 0.24 * k]], { text: () => `- - wave ${w.i}: ½A${"₁₃₉"[k]}² cos(2π${w.i > 1 ? w.i : ""}r/L)`, textAnchor: "end", fill: wc[k], fontWeight: 700, ...s1 })),
        Plot.line(rs, { x: (d) => d, y: xi, stroke: C.ink, strokeWidth: 2.5 }),
        Plot.ruleX([r], { y1: -0.85, y2: xr, stroke: C.gold, strokeDasharray: "4 3" }),
        Plot.dot([[r, xr]], { x: (d) => d[0], y: (d) => d[1], r: 6, fill: C.gold, stroke: C.bg }),
        Plot.dot([[0, x0]], { x: (d) => d[0], y: (d) => d[1], r: 5, fill: C.good, className: "step-2" }),
        Plot.text([[0, x0]], { text: () => "ξ(0) = ⟨S²⟩ = rms²", textAnchor: "start", dx: 10, dy: -16, fill: C.good, fontWeight: 700, className: "step-2" }),
        Plot.text([[0.16, -0.62]], { text: () => "ξ < 0: opposite signs", textAnchor: "start", fill: C.ink_soft, fontWeight: 700, className: "step-2" }),
      ],
    }, C.ink));
    const wrap = document.createElement("div");
    wrap.append(top, bottom);
    box.replaceChildren(wrap);
    showSteps(box);
  },

  // the same statistics two ways: ξ(r) against the separation (left) and the power spectrum
  // P_i = ½A_i² against the wave number i (right), a Fourier pair
  pair1d: (box) => {
    const C = colours(), W = +(box.dataset.w ?? 440), H = +(box.dataset.h ?? 260), wc = waveColours(C);
    const grid = d3.range(0, 1, 0.001), rs = d3.range(0, 0.5001, 0.0025);
    const xi = (r) => d3.mean(grid, (x) => wiggleAt(x) * wiggleAt((x + r) % 1));
    const left = Plot.plot(withAxes({
      width: W, height: H, marginLeft: 50, marginRight: 16, marginTop: 30, marginBottom: 40, style: style(C),
      x: { domain: [0, 0.5], ticks: [0, 0.25, 0.5], label: "separation r / L →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [-0.85, 0.95], ticks: [0], tickFormat: () => "0", label: "↑ ξ(r): correlation function", labelAnchor: "top", labelArrow: "none" },
      marks: [Plot.ruleY([0], { stroke: C.edge }), Plot.line(rs, { x: (d) => d, y: xi, stroke: C.ink, strokeWidth: 2.5 })],
    }, C.ink));
    const P = d3.range(1, 13).map((i) => { const k = wiggle.findIndex((w) => w.i === i); return { i, P: k < 0 ? 0 : 0.5 * wiggle[k].A ** 2, c: k < 0 ? C.ink_soft : wc[k] }; });
    const right = Plot.plot(withAxes({
      width: W, height: H, marginLeft: 50, marginRight: 16, marginTop: 30, marginBottom: 40, style: style(C),
      x: { domain: [0, 12.5], ticks: [1, 3, 6, 9, 12], label: "wave number i →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 0.6], ticks: [0], tickFormat: () => "0", label: "↑ Pᵢ = ½Aᵢ²: power spectrum", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.ruleY([0], { stroke: C.edge }),
        Plot.ruleX(P, { x: "i", y1: 0, y2: "P", stroke: (d) => d.c, strokeWidth: 3 }),
        Plot.dot(P, { x: "i", y: "P", r: 5, fill: (d) => d.c }),
        Plot.text(P.filter((d) => d.P), { x: "i", y: "P", text: (d) => `½A${"₁₃₉"[wiggle.findIndex((w) => w.i === d.i)]}²`, dy: -14, fill: (d) => d.c, fontWeight: 700 }),
      ],
    }, C.ink));
    const mid = document.createElement("div");
    mid.innerHTML = "⇄<div style='font-size: 15px; line-height: 1.2'>Fourier<br>pair</div>";
    mid.style.cssText = `font: 700 34px ${css("--f-ui")}; color: ${C.accent}; text-align: center; line-height: 1.1;`;
    const wrap = document.createElement("div");
    wrap.style.cssText = "display: flex; gap: 18px; align-items: center;";
    wrap.append(left, mid, right);
    box.replaceChildren(wrap);
  },

  // the 1D waves in two dimensions, on a flat square map of side L: a map of hot and cold spots (left),
  // then (step 1) the three 2D waves it is the sum of, each with (i, j) wavelengths along x and y:
  // stripes across the direction (i, j), with wavelength L/√(i² + j²). Hot above zero, cool below.
  // a flat map of hot and cold spots, then (step 1) the three 2D waves (i, j) it is the sum of
  waves2d: (box) => {
    const C = colours(), P = +(box.dataset.p ?? 280), p = Math.round(P * 0.58), n = 120, col = diverging(C);
    const waves = [[1, 1, 1, 0.3], [-2, 3, 0.65, 1.7], [6, 2, 0.4, 0.9]]; // i, j, amplitude, phase
    const wave = ([i, j, A, ph], x, y) => A * Math.sin((2 * Math.PI * (i * (x + 0.5) + j * (y + 0.5))) / n - ph);
    const total = d3.sum(waves, (w) => w[2]);
    const font = `600 16px ${css("--f-ui")}`;
    const panel = (S, f, label) => {
      const [cv, g] = canvas(S, S + 26), px = S / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = col(f(x, y)); g.fillRect(x * px, y * px, px + 0.5, px + 0.5); }
      g.strokeStyle = C.ink; g.lineWidth = 1.5; g.strokeRect(0, 0, S, S);
      g.fillStyle = C.ink; g.font = font; g.textAlign = "center"; g.fillText(label, S / 2, S + 19);
      return cv;
    };
    const op = (t) => { const e = document.createElement("span"); e.textContent = t; e.style.cssText = `font: 700 30px ${css("--f-ui")}; color: ${C.ink}; align-self: center; margin-bottom: 26px;`; return e; };
    const map = panel(P, (x, y) => d3.sum(waves, (w) => wave(w, x, y)) / total, "a map of hot and cold spots");
    const parts = document.createElement("div");
    parts.className = "step-1";
    parts.style.cssText = "display: flex; gap: 10px; align-items: flex-end;";
    waves.forEach((w, k) => {
      parts.append(op(k ? "+" : "="), panel(p, (x, y) => wave(w, x, y) / waves[0][2], `(${String(w[0]).replace("-", "−")}, ${w[1]}): L/${+Math.hypot(w[0], w[1]).toFixed(1)}`));
    });
    const wrap = document.createElement("div");
    wrap.style.cssText = "display: flex; gap: 14px; align-items: flex-end;";
    wrap.append(map, parts);
    box.replaceChildren(wrap);
    showSteps(box);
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
    if (!box._sky || box._sky.W !== W) box._sky = { W, ...skyPixels(W, H) };
    const vals = box._sky.pts.map((p) => ylm(l, m, p[2], p[3])), max = d3.max(vals, Math.abs) || 1;
    const [cv] = skyCanvas(C, W, H, box._sky, vals.map((v) => v / max));
    box.replaceChildren(cv);
    fill(box, { l, m, theta: l === 0 ? "the whole sky" : `about ${Math.round(180 / l)}°` });
  },

  // two directions separated by an angle θ, for the correlation function
  // below it, the Planck map (Mollweide, 1600 × 800 with the sky in x 28–1572, y 15–784) with the same
  // two directions and the great circle between them
  // Legendre polynomials P_0..P_3 against the separation θ (pop-up on the correlation slide)
  legendre: (box) => {
    const C = colours(), W = +box.dataset.w, H = +box.dataset.h;
    const P = [(x) => 1, (x) => x, (x) => 0.5 * (3 * x * x - 1), (x) => 0.5 * (5 * x ** 3 - 3 * x)];
    const col = [C.ink_soft, C.hot, C.pink, C.accent];
    const th = d3.range(0, 180.5, 1);
    const rows = P.flatMap((f, l) => th.map((t) => ({ l, t, y: f(Math.cos((t * Math.PI) / 180)) })));
    const ends = [[0, 1, 170, 1.12], [1, 1, 150, -0.72], [2, 1, 100, -0.42], [3, 1, 60, -0.3]];
    box.replaceChildren(Plot.plot({
      width: W, height: H, marginLeft: 36, marginBottom: 34, style: style(C, "14px"),
      x: { domain: [0, 180], ticks: [0, 45, 90, 135, 180], tickFormat: (d) => `${d}°`, label: "θ →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [-1.05, 1.25], ticks: [-1, 0, 1], tickFormat: (d) => String(d), label: null },
      color: { domain: [0, 1, 2, 3], range: col },
      marks: [
        Plot.ruleY([0], { stroke: C.edge }),
        Plot.line(rows, { x: "t", y: "y", z: "l", stroke: "l", strokeWidth: 2.2 }),
        Plot.text(ends, { x: (d) => d[2], y: (d) => d[3], text: (d) => `P${"₀₁₂₃"[d[0]]}`, fill: (d) => col[d[0]], fontWeight: 700, fontSize: 15 }),
      ],
    }));
    const sec = box.closest("section");
    if (!sec._pop) {
      sec._pop = true;
      const pop = sec.querySelector(".popover");
      sec.addEventListener("click", (e) => {
        if (e.target.closest(".pop-link")) pop.classList.toggle("open");
        else if (e.target.closest(".popover")) pop.classList.remove("open");
      });
      Reveal.on("slidechanged", () => pop.classList.remove("open"));
    }
  },

  // reminder of the angular-diameter distance: a spot of size ℓ on the last scattering surface,
  // a distance d_A away, spans the angle δθ (drawn much larger than it is). With data-swap="k" the
  // labels become θ_hor and d_hor(t_ls) once k fragment groups are shown (the horizon slide).
  // Letters in the KaTeX math font, as in the text.
  angsize: (box) => {
    const C = colours(), W = +(box.dataset.w ?? 360), H = +(box.dataset.h ?? 170), swap = box.dataset.swap;
    const ox = 26, oy = H / 2, R = W - 130, a = 0.2, rx = (r, t) => ox + r * Math.cos(t), ry = (r, t) => oy - r * Math.sin(t);
    const svg = d3.create("svg").attr("width", W).attr("height", H).style("font", `600 18px ${css("--f-ui")}`).style("overflow", "visible");
    const arc = (r, t0, t1) => d3.line()(d3.range(0, 1.0001, 0.02).map((u) => [rx(r, t0 + (t1 - t0) * u), ry(r, t0 + (t1 - t0) * u)]));
    const path = (d, c, w, dash) => svg.append("path").attr("d", d).attr("fill", "none").attr("stroke", c).attr("stroke-width", w).attr("stroke-dasharray", dash ?? null);
    const text = (x, y, t, c, anchor = "middle", size) => svg.append("text").attr("x", x).attr("y", y).attr("text-anchor", anchor).attr("fill", c).style("font-size", size ?? null).text(t);
    // a maths label: [text, italic?, subscript?] pieces in the KaTeX fonts
    const math = (x, y, parts, c, anchor = "start", cls) => {
      const t = svg.append("text").attr("x", x).attr("y", y).attr("text-anchor", anchor).attr("fill", c).attr("class", cls ?? null).style("font-weight", 400);
      for (const [str, it, sub] of parts) {
        t.append("tspan").text(str).style("font-family", it ? "KaTeX_Math" : "KaTeX_Main").style("font-style", it ? "italic" : "normal")
          .style("font-size", sub ? "15px" : "23px").attr("dy", sub === 1 ? 5 : sub === -1 ? -5 : null);
      }
      return t;
    };
    path(arc(R, -0.3, 0.3), C.ink_soft, 1.5, "5 4"); // the last scattering surface
    text(rx(R, 0.3) - 8, ry(R, 0.3) + 4, "last scattering", C.ink_soft, "end", "14px");
    for (const t of [a, -a]) path(d3.line()([[ox, oy], [rx(R, t), ry(R, t)]]), C.ink_soft, 1.3);
    path(arc(R, -a, a), C.hot, 5); // the spot
    path(arc(60, -a, a), C.gold, 2.5);
    const before = swap ? `until-${swap}` : null, after = swap ? `step-${swap}` : null;
    math(ox + 68, oy + 7, [["δθ", true]], C.gold, "start", before);
    math(rx(R, 0) + 14, oy + 7, [["ℓ", false]], C.hot, "start", before);
    if (swap) {
      math(ox + 68, oy + 7, [["θ", true], ["hor", false, 1]], C.gold, "start", after);
      math(rx(R, 0) + 14, oy + 7, [["d", true], ["hor", false, 1], ["(", false, -1], ["t", true], ["ls", false, 1], [")", false, -1]], C.hot, "start", after);
    }
    math(rx(R * 0.6, a), ry(R * 0.6, a) - 12, [["d", true], ["A", true, 1]], C.ink, "middle");
    svg.append("circle").attr("cx", ox).attr("cy", oy).attr("r", 5).attr("fill", C.ink);
    text(ox, oy + 24, "us", C.ink, "middle", "14px");
    box.replaceChildren(svg.node());
    if (swap) { showSteps(box); hideSteps(box); }
  },

  separation: (box) => {
    const C = colours(), W = +(box.dataset.w ?? 280), H = +(box.dataset.h ?? 260), mw = W, mh = mw / 2, k = mw / 1600;
    const map = document.createElement("div");
    map.style.cssText = `position: relative; width: ${mw}px; height: ${mh}px;`;
    const img = document.createElement("img");
    img.src = "../../figures/planck-cmb-map.jpg"; img.alt = "The Planck map of the CMB with the two directions marked";
    img.style.cssText = `width: ${mw}px; height: ${mh}px; display: block; margin: 0; border-radius: 4px;`;
    const proj = d3.geoMollweide().fitExtent([[28 * k, 15 * k], [1572 * k, 785 * k]], { type: "Sphere" });
    const ll = ([t, f]) => [f, 90 - t]; // (θ, φ) to (longitude, latitude)
    const svg = d3.create("svg").attr("width", mw).attr("height", mh).style("position", "absolute").style("left", 0).style("top", 0).style("overflow", "visible").style("font", `700 16px ${css("--f-ui")}`);
    const arc = d3.geoPath(proj)({ type: "LineString", coordinates: pair.map(ll) });
    svg.append("path").attr("d", arc).attr("fill", "none").attr("stroke", "#000").attr("stroke-width", 5.5);
    svg.append("path").attr("d", arc).attr("fill", "none").attr("stroke", C.gold).attr("stroke-width", 3);
    // n̂ to the left of its point, n̂′ below right; the hat as a separate character
    const label = (x, y, t) => {
      for (const [dy, s] of [[0, t], [-9, "^"]]) svg.append("text").attr("x", x + (s === "^" ? 1 : 0)).attr("y", y + dy).attr("fill", "#fff").attr("stroke", "#000").attr("stroke-width", 3).attr("paint-order", "stroke").text(s);
    };
    pair.forEach((d, i) => {
      const [x, y] = proj(ll(d));
      svg.append("circle").attr("cx", x).attr("cy", y).attr("r", 5).attr("fill", "#fff").attr("stroke", "#000").attr("stroke-width", 2);
      if (i) label(x + 8, y + 20, "n′"); else label(x - 20, y + 6, "n");
    });
    map.append(img, svg.node());
    const wrap = document.createElement("div");
    wrap.style.cssText = "display: flex; flex-direction: column; align-items: center; gap: 6px;";
    wrap.append(sphereSeparation(C, W, H), map);
    box.replaceChildren(wrap);
  },

  // a sky map of hot and cold spots, then (step 1) the three spherical harmonics Ylm it is the sum of
  sky: async (box) => {
    const C = colours(), W = +(box.dataset.w ?? 400), H = W / 2, w = Math.round(W * 0.45), h = w / 2;
    const comps = [[2, 1, 1], [5, -3, 0.6], [12, 8, 0.4]]; // l, m, amplitude
    const font = `600 16px ${css("--f-ui")}`;
    // each Ylm scaled to a maximum of 1, times its amplitude
    const values = (sky, [l, m, A]) => { const v = sky.pts.map((p) => ylm(l, m, p[2], p[3])), max = d3.max(v, Math.abs) || 1; return v.map((x) => (A * x) / max); };
    const panel = (W, H, sky, vals, label) => {
      const [cv, g] = skyCanvas(C, W, H, sky, vals, 26);
      g.fillStyle = C.ink;
      // the letters l and m in the KaTeX math font, as in the text; the rest in the figure font
      const pieces = label.split(/(?<![A-Za-z])([lm])(?![A-Za-z])/).map((t, k) => [t, k % 2 ? "italic 400 19px KaTeX_Math" : font]);
      const width = d3.sum(pieces, ([t, f]) => { g.font = f; return g.measureText(t).width; });
      let x = W / 2 - width / 2;
      g.textAlign = "left";
      for (const [t, f] of pieces) { g.font = f; g.fillText(t, x, H + 19); x += g.measureText(t).width; }
      return cv;
    };
    await document.fonts.load("italic 19px KaTeX_Math");
    const big = skyPixels(W, H), small = skyPixels(w, h), total = d3.sum(comps, (c) => c[2]);
    const parts = comps.map((c) => values(big, c));
    const map = panel(W, H, big, big.pts.map((_, i) => d3.sum(parts, (v) => v[i]) / total), "a sky of hot and cold spots");
    const op = (t) => { const e = document.createElement("span"); e.textContent = t; e.style.cssText = `font: 700 30px ${css("--f-ui")}; color: ${C.ink}; align-self: center; margin-bottom: 26px;`; return e; };
    const row = document.createElement("div");
    row.className = "step-1";
    row.style.cssText = "display: flex; gap: 10px; align-items: flex-end;";
    comps.forEach((c, k) => row.append(op(k ? "+" : "="), panel(w, h, small, values(small, c).map((x) => x / comps[0][2]), `l = ${c[0]}, m = ${String(c[1]).replace("-", "−")}: ${Math.round(180 / c[0])}°`)));
    // before the decomposition: the angles θ, φ on a sphere, in the same place
    const coords = sphereAngles(C, 3 * w, 240);
    coords.classList.add("until-1");
    const right = document.createElement("div");
    right.style.cssText = "display: grid; align-items: center; justify-items: center;";
    for (const e of [coords, row]) { e.style.gridArea = "1 / 1"; e.style.transition = "opacity 0.3s"; }
    right.append(coords, row);
    const wrap = document.createElement("div");
    wrap.style.cssText = "display: flex; gap: 14px; align-items: center;";
    wrap.append(map, right);
    box.replaceChildren(wrap);
    showSteps(box);
    hideSteps(box);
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

  // acoustic oscillations in one dark-matter potential well, seen from the side (after the classic
  // "fluid oscillations in a potential well" picture, own drawing). Two balls: the baryons' mass, which
  // gravity pulls into the well. The spring between them: the photons' pressure, which pushes back.
  // The fluid swings between maximum compression (hot) and maximum rarefaction (cool). The PDF shows a
  // moment mid-swing, with the gravity arrows.
  acoustic: (box) => {
    box._stop?.();
    const C = colours(), W = +(box.dataset.w ?? 560), H = +(box.dataset.h ?? 340), pdf = /print-pdf/.test(location.search);
    const [cv, g] = canvas(W, H), font = (px, w = 600) => `${w} ${px}px ${css("--f-ui")}`;
    const cx = W / 2, y0 = 62, D = 180, sw = 130, rb = 13;
    const well = (x) => y0 + D * Math.exp(-(((x - cx) / sw) ** 2));
    const slope = (x) => (well(x + 0.5) - well(x - 0.5));
    const heat = d3.interpolateRgb(C.cool, C.hot);
    const Xmin = 28, Xmax = 150;
    const arrow = (x0, y0_, x1, y1, col, w = 3) => {
      const a = Math.atan2(y1 - y0_, x1 - x0), h = 10;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w; g.lineCap = "round";
      g.beginPath(); g.moveTo(x0, y0_); g.lineTo(x1 - h * 0.6 * Math.cos(a), y1 - h * 0.6 * Math.sin(a)); g.stroke();
      g.beginPath(); g.moveTo(x1, y1);
      g.lineTo(x1 - h * Math.cos(a - 0.45), y1 - h * Math.sin(a - 0.45));
      g.lineTo(x1 - h * Math.cos(a + 0.45), y1 - h * Math.sin(a + 0.45)); g.closePath(); g.fill();
    };
    // the centre of a ball resting on the curve at x
    const ball = (x) => { const m = slope(x), n = Math.hypot(1, m); return [x + (m / n) * rb, well(x) - rb / n]; };
    const draw = (X) => {
      g.clearRect(0, 0, W, H);
      const f = (Xmax - X) / (Xmax - Xmin); // 1: compressed, 0: rarefied
      // the well
      g.beginPath();
      for (let x = 10; x <= W - 10; x += 2) (x === 10 ? g.moveTo : g.lineTo).call(g, x, well(x));
      g.strokeStyle = C.accent; g.lineWidth = 3.5; g.stroke();
      g.textAlign = "right"; g.fillStyle = C.accent; g.font = font(16);
      g.fillText("dark-matter", cx - 95, well(cx) - 34); g.fillText("potential well", cx - 95, well(cx) - 14);
      // static marks: the two extremes
      g.textAlign = "center"; g.font = font(16, 700);
      g.fillStyle = C.hot; g.fillText("maximum compression: hot", cx, well(cx) + 30);
      g.fillStyle = C.cool; g.fillText("maximum rarefaction: cool", cx, 18);
      for (const sgn of [-1, 1]) {
        const [bx, by] = ball(cx + sgn * Xmax);
        g.setLineDash([4, 4]); g.strokeStyle = C.cool; g.lineWidth = 1.5;
        g.beginPath(); g.arc(bx, by, rb, 0, 2 * Math.PI); g.stroke();
        g.beginPath(); g.moveTo(cx + sgn * 40, 26); g.lineTo(bx - sgn * 4, by - rb - 4); g.stroke(); g.setLineDash([]);
      }
      // the two baryon balls and the photon spring between them
      const [ax, ay] = ball(cx - X), [bx, by] = ball(cx + X);
      const coils = 9, amp = 11, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
      g.beginPath(); g.moveTo(ax + ux * rb, ay + uy * rb);
      const n = coils * 2;
      for (let k = 1; k < n; k++) {
        const t = rb + ((L - 2 * rb) * k) / n, o = (k % 2 ? 1 : -1) * amp;
        g.lineTo(ax + ux * t - uy * o, ay + uy * t + ux * o);
      }
      g.lineTo(bx - ux * rb, by - uy * rb);
      g.strokeStyle = heat(f); g.lineWidth = 2.5; g.lineJoin = "round"; g.stroke();
      for (const [x, y] of [[ax, ay], [bx, by]]) {
        g.beginPath(); g.arc(x, y, rb, 0, 2 * Math.PI); g.fillStyle = C.gold; g.fill();
      }
      // gravity: pulls each ball down the slope, into the well (an arrow on the uphill side of each ball)
      if (X > 45) for (const sgn of [-1, 1]) {
        const [x0, y0_] = ball(cx + sgn * (X + 52)), [x1, y1] = ball(cx + sgn * (X + 16));
        arrow(x0, y0_, x1, y1, C.accent, 3);
      }
      // legend
      const ly = H - 34;
      g.font = font(15); g.textAlign = "left";
      g.beginPath(); g.arc(40, ly - 5, 9, 0, 2 * Math.PI); g.fillStyle = C.gold; g.fill();
      g.fillStyle = C.ink; g.fillText("baryons: mass, pulled in by gravity", 58, ly);
      g.beginPath(); g.moveTo(26, ly + 22);
      for (let k = 1; k < 8; k++) g.lineTo(26 + k * 4, ly + 22 + (k % 2 ? -6 : 6));
      g.lineTo(58, ly + 22); g.strokeStyle = C.ink_soft; g.lineWidth = 2; g.stroke();
      g.fillText("photons: pressure, pushes back out (spring)", 64, ly + 27);
    };
    let raf, last, t = 0;
    const period = 4;
    const frame = (ms) => {
      raf = requestAnimationFrame(frame);
      if (pdf) { if (!last) { draw(100); last = 1; } return; }
      if (!box.closest("section").classList.contains("present")) { last = undefined; t = 0; return; }
      const dt = last ? Math.min((ms - last) / 1000, 0.05) : 0; last = ms; t += dt;
      draw(Xmin + ((Xmax - Xmin) * (1 + Math.cos((2 * Math.PI * t) / period))) / 2);
    };
    box._stop = () => cancelAnimationFrame(raf);
    box.replaceChildren(cv);
    raf = requestAnimationFrame(frame);
  },
};

// the multipole l in figure text: in the KaTeX math font, as in the slide text (not the sans l)
const mathL = (box) => {
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) { const n = walk.currentNode; if (/(^|[^A-Za-z])l(?![A-Za-z])/.test(n.data) && !n.parentNode.closest(".katex, .mf")) nodes.push(n); }
  for (const n of nodes) {
    const svgNS = n.parentNode.namespaceURI === "http://www.w3.org/2000/svg";
    const frag = document.createDocumentFragment();
    n.data.split(/(?<![A-Za-z])(l)(?![A-Za-z])/).forEach((part, k) => {
      if (k % 2 === 0) { if (part) frag.append(part); return; }
      const e = svgNS ? document.createElementNS("http://www.w3.org/2000/svg", "tspan") : document.createElement("span");
      e.setAttribute("class", "mf");
      e.style.cssText = "font-family: KaTeX_Math; font-style: italic; font-weight: 400; font-size: 1.2em;";
      e.textContent = "l";
      frag.append(e);
    });
    n.replaceWith(frag);
  }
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
    Promise.resolve().then(() => widgets[box.dataset.widget](box, s)).then(() => mathL(box))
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
