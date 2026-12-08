// Lecture 13 widgets. Each slide with a widget has a figure box <div class="w-fig" data-widget="name">
// and inputs with a data-k="name" attribute; the widget redraws when an input changes and when the
// light/dark theme is switched. Charts use Observable Plot and d3 (from the CDN).
import { showSteps } from "../../_shared/models.js";
import { withAxes } from "../../_shared/plot.js";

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

const widgets = {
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
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 560), height: +(box.dataset.h ?? 360), marginLeft: 62, marginBottom: 46, marginTop: 28, marginRight: 16, style: style(C),
      x: logT, y: { domain: [yBot, yTop], ticks: [-60, -40, -20, 0], tickFormat: (d) => pow10(d), label: "↑ scale factor a", labelAnchor: "top", labelArrow: "none" },
      marks: [
        Plot.rectX([0], { x1: Math.log10(ti), x2: Math.log10(m.tf), y1: yBot, y2: yTop, fill: C.violet, fillOpacity: 0.12 }),
        Plot.line(L(m0.a), { stroke: C.ink_soft, strokeWidth: 2, strokeDasharray: "5 5" }),
        Plot.line(L(m.a), { stroke: C.accent, strokeWidth: 3.5 }),
        Plot.text([[-38, -4]], { text: () => `${N} e-foldings: a grows by e${sup(N)} ≈ ${pow10(Math.round(N / Math.LN10))}`, fill: C.violet, fontWeight: 700, textAnchor: "start" }),
        Plot.text([[-12, Math.log10(m.a(1e-12)) + 4]], { text: () => "a ∝ t½", fill: C.accent, fontWeight: 700, textAnchor: "middle" }),
      ],
    }, C.ink)));
    fill(box, { N });
  },

  // a patch of a CMB-like sky, 30° × 18°, with circles the size of the horizon at last scattering
  // (θhor ≈ 1.1°) on the next click. The field is a sum of random waves (wavelengths of about 0.5°–8°),
  // only to look like the CMB; the colours are exaggerated about 10⁵ times.
  patches: (box) => {
    const C = colours(), W = +(box.dataset.w ?? 560), H = +(box.dataset.h ?? 336), degW = 30, px = W / degW;
    const rng = d3.randomLcg(11), K = 90;
    const waves = d3.range(K).map(() => {
      const lam = 0.5 * 16 ** rng(), th = 2 * Math.PI * rng();
      return { kx: (2 * Math.PI / lam) * Math.cos(th), ky: (2 * Math.PI / lam) * Math.sin(th), ph: 2 * Math.PI * rng(), amp: lam ** 0.5 };
    });
    const norm = Math.sqrt(d3.sum(waves, (w) => w.amp ** 2) / 2);
    const lo = d3.interpolateRgb(C.cool, "#f4f1ea"), hi = d3.interpolateRgb("#f4f1ea", C.hot);
    const col = (v) => (v < 0 ? lo(1 + Math.max(v, -1)) : hi(Math.min(v, 1)));
    const [cv, g] = canvas(W, H), b = 2;
    for (let y = 0; y < H; y += b) for (let x = 0; x < W; x += b) {
      const X = x / px, Y = y / px;
      let v = 0;
      for (const w of waves) v += w.amp * Math.cos(w.kx * X + w.ky * Y + w.ph);
      g.fillStyle = col(v / norm / 2.2); g.fillRect(x, y, b, b);
    }
    // the circles: 1.1° across, on a hexagonal grid
    const svg = d3.create("svg").attr("width", W).attr("height", H).style("position", "absolute").style("left", 0).style("top", 0);
    const grp = svg.append("g").attr("class", "step-1");
    const d = 1.1 * px;
    for (let j = 0, y = d / 2; y < H; j++, y += d * 0.866) for (let x = d / 2 + (j % 2) * d / 2; x < W; x += d)
      grp.append("circle").attr("cx", x).attr("cy", y).attr("r", d / 2 - 0.6).attr("fill", "none").attr("stroke", C.ink).attr("stroke-width", 1).attr("stroke-opacity", 0.5);
    // a scale bar
    const sb = svg.append("g").attr("class", "step-1");
    sb.append("rect").attr("x", W - 160).attr("y", H - 42).attr("width", 150).attr("height", 32).attr("rx", 6).attr("fill", C.bg).attr("fill-opacity", 0.9);
    sb.append("line").attr("x1", W - 150).attr("x2", W - 150 + d).attr("y1", H - 26).attr("y2", H - 26).attr("stroke", C.gold).attr("stroke-width", 4);
    const lab = sb.append("text").attr("x", W - 150 + d + 8).attr("y", H - 20).attr("fill", C.gold).style("font", `700 17px ${css("--f-ui")}`);
    lab.append("tspan").text("θ"); lab.append("tspan").attr("baseline-shift", "sub").style("font-size", "12px").text("hor"); lab.append("tspan").text(" ≈ 1.1°");
    const wrap = document.createElement("div");
    wrap.style.cssText = `position: relative; width: ${W}px; height: ${H}px; border-radius: 8px; overflow: hidden;`;
    wrap.append(cv, svg.node());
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
      g.fillStyle = C.violet; g.fillText("false vacuum:", X(0.04), Y(1) + 34); g.fillText("slow roll, inflation", X(0.04), Y(1) + 54);
      g.textAlign = "right";
      g.fillStyle = C.good; g.fillText("true vacuum at φ₀:", X(0.8), Y(0.24));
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
