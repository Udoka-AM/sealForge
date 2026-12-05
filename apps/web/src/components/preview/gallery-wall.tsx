"use client";

import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import {
  AnimatePresence,
  m,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Person, Section } from "@/lib/preview/types";
import { Img, usePreview } from "./experience";

type Of<T extends Section["type"]> = Extract<Section, { type: T }>;
const EASE = [0.22, 1, 0.36, 1] as const;
const VIEW = { once: true, margin: "0px 0px -12% 0px" } as const;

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

/** Column count for the salon hang at the current width. */
function useColumns(): number {
  const [n, setN] = useState(2);
  useEffect(() => {
    const qs = [window.matchMedia("(min-width: 1180px)"), window.matchMedia("(min-width: 861px)")];
    const on = () => setN(qs[0]?.matches ? 4 : qs[1]?.matches ? 3 : 2);
    on();
    for (const q of qs) q.addEventListener("change", on);
    return () => {
      for (const q of qs) q.removeEventListener("change", on);
    };
  }, []);
  return n;
}

/** Each column drifts at its own speed while the wall scrolls past (px each way). */
const DRIFT = [-36, 72, -12, 116] as const;
/** Staggered column tops, so the hang never reads as a grid. */
const STEP = [0, 72, 28, 112] as const;
/** Mat widths cycle so neighbouring frames differ. */
const MATS = [10, 18, 12, 24, 14] as const;

export function Wall({ s, index }: { s: Of<"wall">; index: number }) {
  const { t, manifest } = usePreview();
  const alt = useAlt();
  const reduce = useReducedMotion();
  const people = manifest.people;
  const cols = useColumns();
  const [view, setView] = useState<"salon" | "index">("salon");
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const wall = useRef<HTMLDivElement>(null);

  // Greedy hang: each work goes on the shortest column, so columns end level.
  const hang = useMemo(() => {
    const out: number[][] = Array.from({ length: cols }, () => []);
    const h = Array.from({ length: cols }, (_, c) => (STEP[c] ?? 0) / 300);
    people.forEach((p, i) => {
      let c = 0;
      for (let k = 1; k < cols; k++) if ((h[k] ?? 0) < (h[c] ?? 0)) c = k;
      out[c]?.push(i);
      h[c] = (h[c] ?? 0) + p.work.h / p.work.w + 0.35;
    });
    return out;
  }, [people, cols]);

  const { scrollYProgress } = useScroll({ target: wall, offset: ["start end", "end start"] });
  const y0 = useTransform(scrollYProgress, [0, 1], [DRIFT[0], -DRIFT[0]]);
  const y1 = useTransform(scrollYProgress, [0, 1], [DRIFT[1], -DRIFT[1]]);
  const y2 = useTransform(scrollYProgress, [0, 1], [DRIFT[2], -DRIFT[2]]);
  const y3 = useTransform(scrollYProgress, [0, 1], [DRIFT[3], -DRIFT[3]]);
  const drift = [y0, y1, y2, y3];

  // The hang leans a little with scroll speed, and settles when the page stops.
  const { scrollY } = useScroll();
  const speed = useVelocity(scrollY);
  const skew = useSpring(useTransform(speed, [-3000, 0, 3000], [2.5, 0, -2.5], { clamp: true }), {
    stiffness: 180,
    damping: 32,
  });

  // A warm gallery light follows the cursor across the wall.
  const light = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
    el.style.setProperty("--lit", "1");
  };

  const show = useCallback((i: number, from: HTMLElement) => {
    opener.current = from;
    setOpen(i);
  }, []);
  const close = useCallback(() => {
    setOpen(null);
    opener.current?.focus();
  }, []);

  const country = (p: Person) => t(manifest.countries[p.country]) || p.country;
  const labels = s.views
    ? { salon: t(s.views.salon), index: t(s.views.index) }
    : { salon: "Wall", index: "Index" };

  return (
    <section id={s.id} className="pv-wall pv-sec--dark" aria-label={t(s.title).replaceAll("*", "")}>
      <div className="pv-sec" style={{ paddingBottom: 32 }}>
        <div className="pv-inner pv-wall-head">
          <div>
            <SectionHead
              s={{ title: t(s.title), lead: s.lead ? t(s.lead) : undefined }}
              index={index}
            />
            {s.hint ? <p className="pv-note">{t(s.hint)}</p> : null}
          </div>
          <fieldset className="pv-views">
            <legend className="sr-only">
              {labels.salon} / {labels.index}
            </legend>
            {(["salon", "index"] as const).map((v) => (
              <button
                key={v}
                type="button"
                className="pv-view"
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {view === v ? (
                  <m.span
                    layoutId="pv-view"
                    className="pv-view-bg"
                    transition={{ duration: 0.35, ease: EASE }}
                  />
                ) : null}
                <span className="pv-view-l">{labels[v]}</span>
              </button>
            ))}
          </fieldset>
        </div>
      </div>

      <div ref={wall}>
        <AnimatePresence mode="wait" initial={false}>
          {view === "salon" ? (
            <m.div
              key="salon"
              className="pv-salon"
              style={{ ["--cols" as string]: cols, skewY: reduce ? 0 : skew }}
              onPointerMove={light}
              onPointerLeave={(e) => e.currentTarget.style.setProperty("--lit", "0")}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
            >
              {hang.map((col, c) => (
                <m.div
                  key={c}
                  className="pv-salon-col"
                  style={{ y: reduce ? 0 : drift[c], marginTop: STEP[c] ?? 0 }}
                >
                  {col.map((i, k) => {
                    const p = people[i];
                    return p ? (
                      <SalonItem
                        key={p.id}
                        p={p}
                        i={i}
                        order={c * 0.08 + (k % 3) * 0.05}
                        label={`${t(manifest.ui.zoom)}: ${p.name}`}
                        alt={alt.work(p)}
                        place={country(p)}
                        onOpen={show}
                      />
                    ) : null;
                  })}
                </m.div>
              ))}
            </m.div>
          ) : (
            <m.div
              key="index"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
            >
              <WorkIndex people={people} country={country} onOpen={show} />
            </m.div>
          )}
        </AnimatePresence>
      </div>
      <Lightbox people={people} index={open} onIndex={setOpen} onClose={close} />
    </section>
  );
}

/** One framed work: it drops onto its nail and swings still, the image is unveiled, and the
 * frame tilts toward the cursor with a moving glare. */
function SalonItem({
  p,
  i,
  order,
  label,
  alt,
  place,
  onOpen,
}: {
  p: Person;
  i: number;
  order: number;
  label: string;
  alt: string;
  place: string;
  onOpen: (i: number, from: HTMLElement) => void;
}) {
  const reduce = useReducedMotion();
  const tilt = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (reduce || e.pointerType !== "mouse") return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    el.style.setProperty("--ry", `${((nx - 0.5) * 12).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${((0.5 - ny) * 10).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${(nx * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${(ny * 100).toFixed(1)}%`);
  };
  const rest = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  };
  const swing = i % 2 ? 6 : -6;
  return (
    <m.button
      type="button"
      className="pv-salon-item"
      onClick={(e) => onOpen(i, e.currentTarget)}
      onPointerMove={tilt}
      onPointerLeave={rest}
      aria-label={label}
      style={{ transformOrigin: "50% 0%" }}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -70, rotate: swing }}
      whileInView={{ opacity: 1, y: 0, rotate: 0 }}
      viewport={{ once: true, margin: "0px 0px -6% 0px" }}
      transition={
        reduce
          ? { duration: 0.4 }
          : {
              opacity: { duration: 0.5, delay: order },
              y: { type: "spring", stiffness: 120, damping: 16, delay: order },
              rotate: { type: "spring", stiffness: 70, damping: 6, delay: order },
            }
      }
    >
      <span className="fr" style={{ padding: MATS[i % MATS.length] }}>
        <m.span
          className="pic"
          initial={reduce ? false : { clipPath: "inset(0% 0% 100% 0%)" }}
          whileInView={{ clipPath: "inset(0% 0% 0% 0%)" }}
          viewport={{ once: true, margin: "0px 0px -6% 0px" }}
          transition={{ duration: 1.1, ease: EASE, delay: order + 0.25 }}
        >
          <Img media={p.work} alt={alt} />
        </m.span>
      </span>
      <span className="cap">
        <b>{p.name}</b>
        <span>{place}</span>
      </span>
    </m.button>
  );
}

/** A catalogue-style index: every name in one list, the work follows the cursor. */
function WorkIndex({
  people,
  country,
  onOpen,
}: {
  people: Person[];
  country: (p: Person) => string;
  onOpen: (i: number, from: HTMLElement) => void;
}) {
  const { t, manifest } = usePreview();
  const alt = useAlt();
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState<number | null>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 260, damping: 30, mass: 0.6 });
  const y = useSpring(my, { stiffness: 260, damping: 30, mass: 0.6 });

  const track = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    mx.set(e.clientX - r.left);
    my.set(e.clientY - r.top);
  };
  const p = hot === null ? undefined : people[hot];

  return (
    <div ref={box} className="pv-index" onPointerMove={track} onPointerLeave={() => setHot(null)}>
      <ol className="pv-index-list">
        {people.map((q, i) => (
          <li key={q.id}>
            <button
              type="button"
              className="pv-index-row"
              data-hot={hot === i ? "true" : undefined}
              onPointerEnter={(e) => e.pointerType === "mouse" && setHot(i)}
              onFocus={() => setHot(i)}
              onClick={(e) => onOpen(i, e.currentTarget)}
              aria-label={`${t(manifest.ui.zoom)}: ${q.name}`}
            >
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              <span className="th" aria-hidden="true">
                <Img media={q.work} alt="" />
              </span>
              <span className="nm">{q.name}</span>
              <span className="ct">{country(q)}</span>
            </button>
          </li>
        ))}
      </ol>
      <m.div className="pv-index-peek" style={{ x, y }} aria-hidden="true">
        <AnimatePresence mode="popLayout">
          {p ? (
            <m.div
              key={p.id}
              className="pv-index-peek-in"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92, rotate: -2 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.3, ease: EASE }}
            >
              <Img media={p.work} alt={alt.work(p)} eager />
            </m.div>
          ) : null}
        </AnimatePresence>
      </m.div>
    </div>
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
