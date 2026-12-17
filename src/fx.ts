// Sistema iPlay: interações visuais comuns (onda no clique e luz que segue o cursor nos cartões).
// Tudo por delegação no documento, então vale também para o que for desenhado depois.
import "./fx.css";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const RIPPLE = ".btn,a.tool,.chip,.nav button,.seg2 button,.mpill button,.tgl,.pill,.palbtn,nav.rail button";
const SPOT = "a.tool,.panel,.kpi,.tm,.card,.rc";
const noAfter = new WeakMap<Element, boolean>();

const positioned = (el: HTMLElement) => { if (getComputedStyle(el).position === "static") el.style.position = "relative"; };

document.addEventListener("pointerdown", e => {
  if (calm.matches || e.button > 0) return;
  const el = (e.target as Element).closest<HTMLElement>(RIPPLE);
  if (!el || el.matches(":disabled") || el.querySelector(":scope > .rip")) return;
  positioned(el);
  const r = el.getBoundingClientRect(), d = Math.max(r.width, r.height);
  const w = document.createElement("span"), x = document.createElement("span");
  w.className = "fx-rw"; x.className = "fx-rip";
  x.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  w.append(x); el.append(w);
  setTimeout(() => w.remove(), 650);
}, { passive: true });

let raf = 0, last: PointerEvent | null = null;
document.addEventListener("pointermove", e => {
  if (calm.matches || e.pointerType !== "mouse") return;
  last = e;
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const el = last && (last.target as Element).closest?.<HTMLElement>(SPOT);
    if (!el || !last) return;
    if (!noAfter.has(el)) noAfter.set(el, getComputedStyle(el, "::after").content === "none");
    if (!noAfter.get(el)) return;
    if (!el.classList.contains("fx-spot")) { positioned(el); el.classList.add("fx-spot"); }
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${last.clientX - r.left}px`);
    el.style.setProperty("--my", `${last.clientY - r.top}px`);
  });
}, { passive: true });
