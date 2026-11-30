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

const widgets = {
  // the (Ωm,0, ΩΛ,0) plane of Lecture 7 with the Benchmark Model; data-cmb adds the band the CMB
  // allows (a schematic: close to flat), which cuts the supernova region at Ωm,0 ≈ 0.3
  plane: (box) => {
    const C = colours(), extra = [];
    if ("cmb" in box.dataset) extra.push(
      Plot.line([[0, 1], [1.5, -0.5]], { stroke: C.violet, strokeWidth: 12, strokeOpacity: 0.4 }),
      Plot.text([[0.95, 0.05]], { text: () => "CMB", fill: C.violet, fontWeight: 700, rotate: 38, dy: -14 }));
    extra.push(Plot.dot([[benchmark.Om, benchmark.OL]], { symbol: "star", r: 6.5, fill: C.gold, stroke: C.bg, strokeWidth: 1 }));
    box.replaceChildren(snPlane(C, { font: css("--f-ui"), width: +(box.dataset.w ?? 400), height: +(box.dataset.h ?? 440), extra }));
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

  // microlensing: a compact lens (mass data-k="lgM", log10 of M/M☉) passes in front of a star at
  // closest distance u0 (data-k="u0", in Einstein radii). Magnification A = (u² + 2)/(u √(u² + 4)); the
  // time to cross the Einstein radius is 90 days (M/M☉)^½ (Ryden eq. 7.47, halfway to the LMC, 200 km/s)
  microlens: (box, s) => {
    const C = colours(), M = 10 ** s.lgM, tE = 90 * Math.sqrt(M), u0 = s.u0;
    const A = (t) => { const u = Math.hypot(u0, t / tE); return (u * u + 2) / (u * Math.sqrt(u * u + 4)); };
    const ts = d3.range(-200, 200.001, 0.5);
    box.replaceChildren(Plot.plot(withAxes({
      width: +(box.dataset.w ?? 520), height: +(box.dataset.h ?? 340), marginLeft: 56, marginBottom: 46, marginTop: 32, marginRight: 20, style: style(C),
      x: { domain: [-200, 200], label: "time from closest approach (days) →", labelAnchor: "right", labelArrow: "none" },
      y: { domain: [0, 11], label: "↑ brightness of the star (× normal)", labelAnchor: "top", labelArrow: "none" },
      marks: [Plot.ruleY([1], { stroke: C.ink_soft, strokeDasharray: "4 4" }),
        Plot.line(ts, { x: (t) => t, y: (t) => Math.min(A(t), 11), stroke: C.accent, strokeWidth: 3, clip: true })],
    }, C.ink)));
    fill(box, { M: M >= 0.1 ? M.toFixed(M >= 1 ? 0 : 1) : M.toFixed(3), u0: u0.toFixed(2), peak: A(0).toFixed(1), days: (2 * tE).toFixed(0) });
  },

  // the matter census of this lecture as bars of Ω0, from the stars up to all the matter (Benchmark),
  // split into baryons and dark matter, and Λ. With data-steps, one row per click.
  census: (box) => {
    const C = colours(), steps = "steps" in box.dataset;
    const rows = [
      { y: "stars", parts: [[0, 0.003, C.gold]], text: "Ω★ ≈ 0.003" },
      { y: "baryons", parts: [[0, 0.048, C.gold]], text: "Ωbary ≈ 0.048" },
      { y: "clusters", parts: [[0, 0.2, C.cool]], text: "Ωclus ≳ 0.2" },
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
