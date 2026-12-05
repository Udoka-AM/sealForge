"use client";

import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import { AnimatePresence, m, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Person, Section } from "@/lib/preview/types";
import { Img, usePreview } from "./experience";

type Of<T extends Section["type"]> = Extract<Section, { type: T }>;
const EASE = [0.22, 1, 0.36, 1] as const;
const VIEW = { once: true, margin: "0px 0px -12% 0px" } as const;
/** Vertical scroll per pixel of wall: under 1, the room moves faster than the page. */
const WALL_PACE = 0.42;

function useAlt() {
  const { t, manifest } = usePreview();
  return {
    portrait: (p: Person) =>
      manifest.ui.portraitAlt ? t(manifest.ui.portraitAlt).replace("{name}", p.name) : p.name,
    work: (p: Person) =>
      manifest.ui.workAlt ? t(manifest.ui.workAlt).replace("{name}", p.name) : p.name,
  };
}

function SectionHead({ s, index }: { s: { title: string; lead?: string }; index: number }) {
  return (
    <>
      <m.div
        className="pv-idx"
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={VIEW}
        transition={{ duration: 0.6 }}
      >
        <span>{String(index).padStart(2, "0")}</span>
      </m.div>
      <m.h2
        className="pv-title"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={VIEW}
        transition={{ duration: 0.8, ease: EASE }}
      >
        {s.title.split("*").map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))}
      </m.h2>
      {s.lead ? (
        <m.p
          className="pv-lead"
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={VIEW}
          transition={{ duration: 0.7, ease: EASE, delay: 0.15 }}
        >
          {s.lead}
        </m.p>
      ) : null}
    </>
  );
}

/* ---------------- Directory: filter by country, cards turn from portrait to work ---------------- */

export function Directory({ s, index }: { s: Of<"directory">; index: number }) {
  const { t, manifest } = usePreview();
  const alt = useAlt();
  const [country, setCountry] = useState<string | null>(null);
  const [flipped, setFlipped] = useState<string | null>(null);
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const p of manifest.people) c.set(p.country, (c.get(p.country) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [manifest.people]);
  const shown = country ? manifest.people.filter((p) => p.country === country) : manifest.people;
  const chip = (key: string | null, label: string, n: number) => (
    <button
      key={key ?? "all"}
      type="button"
      className="pv-chipbtn"
      aria-pressed={country === key}
      onClick={() => setCountry(key)}
    >
      {country === key ? (
        <m.span layoutId="pv-chip" className="bg" transition={{ duration: 0.35, ease: EASE }} />
      ) : null}
      {label}
      <span className="ct pv-num">{n}</span>
    </button>
  );
  return (
    <section id={s.id} className={`pv-sec${s.tone === "dark" ? " pv-sec--dark" : ""}`}>
      <div className="pv-inner">
        <SectionHead
          s={{ title: t(s.title), lead: s.lead ? t(s.lead) : undefined }}
          index={index}
        />
        <div className="pv-chips">
          {chip(null, t(s.allLabel), manifest.people.length)}
          {counts.map(([c, n]) => chip(c, t(manifest.countries[c]) || c, n))}
        </div>
        <m.ul className="pv-grid" layout>
          <AnimatePresence mode="popLayout" initial={false}>
            {shown.map((p, i) => (
              <m.li
                key={p.id}
                layout
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.45, ease: EASE, delay: Math.min(i, 12) * 0.02 }}
              >
                <button
                  type="button"
                  className="pv-flip"
                  data-flipped={flipped === p.id}
                  aria-pressed={flipped === p.id}
                  onClick={() => setFlipped((f) => (f === p.id ? null : p.id))}
                >
                  <span className="pv-flip-inner" style={{ display: "block" }}>
                    <span className="pv-face pv-face--portrait" style={{ display: "block" }}>
                      <Img media={p.portrait} alt={alt.portrait(p)} />
                    </span>
                    <span className="pv-face pv-face--work" style={{ display: "block" }}>
                      <Img media={p.work} alt={alt.work(p)} />
                    </span>
                  </span>
                  <span className="pv-flip-meta" style={{ display: "block" }}>
                    <span className="n" style={{ display: "block" }}>
                      {p.name}
                      {p.tag ? <span className="pv-tag">{t(p.tag)}</span> : null}
                    </span>
                    <span className="c" style={{ display: "block" }}>
                      {t(manifest.countries[p.country]) || p.country}
                    </span>
                  </span>
                </button>
              </m.li>
            ))}
          </AnimatePresence>
        </m.ul>
        {s.note ? <p className="pv-note">{t(s.note)}</p> : null}
      </div>
    </section>
  );
}

/* ---------------- Wall (sala): a horizontal gallery driven by vertical scroll ---------------- */

export function Wall({ s, index }: { s: Of<"wall">; index: number }) {
  const { t, manifest } = usePreview();
  const alt = useAlt();
  const reduce = useReducedMotion();
  const people = manifest.people;
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const track = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState(0);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const q = window.matchMedia("(min-width: 861px)");
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  const pinned = wide && !reduce;

  useLayoutEffect(() => {
    if (!pinned) return;
    const el = row.current;
    if (!el) return;
    const measure = () => setSpan(Math.max(0, el.scrollWidth - window.innerWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [pinned]);

  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const x = useTransform(scrollYProgress, [0, 1], [0, -span]);

  const show = useCallback((i: number, from: HTMLElement) => {
    opener.current = from;
    setOpen(i);
  }, []);
  const close = useCallback(() => {
    setOpen(null);
    opener.current?.focus();
  }, []);

  const spot = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stick.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  const item = (p: Person, i: number) => (
    <button
      key={p.id}
      type="button"
      className="pv-wall-item"
      onClick={(e) => show(i, e.currentTarget)}
      aria-label={`${t(manifest.ui.zoom)}: ${p.name}`}
    >
      <span className="fr" style={{ display: "block" }}>
        <Img media={p.work} alt={alt.work(p)} />
      </span>
      <span className="cap" style={{ display: "block" }}>
        {p.name}
        <span>{t(manifest.countries[p.country]) || p.country}</span>
      </span>
    </button>
  );

  const head = (
    <div className="pv-wall-head">
      <SectionHead s={{ title: t(s.title), lead: s.lead ? t(s.lead) : undefined }} index={index} />
      {s.hint ? <p className="pv-note">{t(s.hint)}</p> : null}
    </div>
  );

  return (
    <section
      ref={track}
      id={s.id}
      className="pv-wall pv-sec--dark"
      aria-label={t(s.title).replaceAll("*", "")}
    >
      {pinned ? (
        <div
          className="pv-wall-track"
          style={{ ["--track-h" as string]: `calc(100svh + ${Math.round(span * WALL_PACE)}px)` }}
        >
          <div ref={stick} className="pv-wall-stick" onPointerMove={spot}>
            <m.div ref={row} className="pv-wall-row" style={{ x }}>
              {head}
              {people.map(item)}
            </m.div>
            <div className="pv-spot" aria-hidden="true" />
            <div className="pv-wall-progress" aria-hidden="true">
              <m.i style={{ scaleX: scrollYProgress }} />
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="pv-sec" style={{ paddingBottom: 40 }}>
            <div className="pv-inner">{head}</div>
          </div>
          <div className="pv-wall-grid">{people.map(item)}</div>
        </>
      )}
      <Lightbox people={people} index={open} onIndex={setOpen} onClose={close} />
    </section>
  );
}

/* ---------------- Lightbox ---------------- */

function Lightbox({
  people,
  index,
  onIndex,
  onClose,
}: {
  people: Person[];
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const { t, manifest, vars, fontClass, url } = usePreview();
  const alt = useAlt();
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const n = people.length;
  const go = useCallback(
    (d: number) => {
      if (index === null) return;
      setZoom(null);
      onIndex((index + d + n) % n);
    },
    [index, n, onIndex],
  );

  useEffect(() => {
    if (index === null) return;
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Tab" && dialog.current) {
        // Keep focus inside the dialog.
        const f = dialog.current.querySelectorAll<HTMLElement>("button");
        const first = f[0];
        const last = f[f.length - 1];
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [index, go, onClose]);

  if (typeof document === "undefined") return null;
  const p = index === null ? null : people[index];
  return createPortal(
    <AnimatePresence>
      {p ? (
        <m.div
          ref={dialog}
          key="lb"
          className={`pv-portal pv-lb ${fontClass}`}
          style={vars}
          role="dialog"
          aria-modal="true"
          aria-label={p.name}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          transition={{ duration: 0.3 }}
        >
          <div className="pv-lb-bar">
            <span
              className="pv-num"
              style={{ fontFamily: "var(--pv-mono)", fontSize: 12, opacity: 0.6 }}
            >
              {String((index ?? 0) + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
            </span>
            <span style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="pv-ctl"
                onClick={() => setZoom((z) => (z ? null : { x: 50, y: 50 }))}
                aria-pressed={zoom !== null}
              >
                <ZoomIn size={18} aria-hidden="true" />
                <span className="sr-only">{t(manifest.ui.zoom)}</span>
              </button>
              <button ref={closeRef} type="button" className="pv-ctl" onClick={onClose}>
                <X size={18} aria-hidden="true" />
                <span className="sr-only">{t(manifest.ui.close)}</span>
              </button>
            </span>
          </div>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the zoom button cover the keyboard. */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: a backdrop click closes, as the close button does. */}
          <div
            className="pv-lb-stage"
            data-zoom={zoom !== null}
            onClick={(e) => {
              const el = e.target as HTMLElement;
              if (el.tagName !== "IMG") return onClose();
              const r = el.getBoundingClientRect();
              setZoom((z) =>
                z
                  ? null
                  : {
                      x: ((e.clientX - r.left) / r.width) * 100,
                      y: ((e.clientY - r.top) / r.height) * 100,
                    },
              );
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={p.id}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15 } }}
                transition={{ duration: 0.35, ease: EASE }}
                style={{ display: "grid", placeItems: "center", height: "100%", width: "100%" }}
              >
                {/* biome-ignore lint/performance/noImgElement: private media must not pass through the image optimiser. */}
                <img
                  src={url(p.work.src)}
                  width={p.work.w}
                  height={p.work.h}
                  alt={alt.work(p)}
                  style={
                    zoom
                      ? { transform: "scale(2.2)", transformOrigin: `${zoom.x}% ${zoom.y}%` }
                      : { transform: "scale(1)" }
                  }
                />
              </m.div>
            </AnimatePresence>
          </div>
          <div
            className="pv-lb-cap"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <button type="button" className="pv-ctl" onClick={() => go(-1)}>
              <ChevronLeft size={18} aria-hidden="true" />
              <span className="sr-only">{t(manifest.ui.previous)}</span>
            </button>
            <div>
              <div className="n">{p.name}</div>
              <div className="c">{t(manifest.countries[p.country]) || p.country}</div>
            </div>
            <button type="button" className="pv-ctl" onClick={() => go(1)}>
              <ChevronRight size={18} aria-hidden="true" />
              <span className="sr-only">{t(manifest.ui.next)}</span>
            </button>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
