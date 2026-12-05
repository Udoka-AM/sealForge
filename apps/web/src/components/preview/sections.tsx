"use client";

import { Globe, ListChecks, Presentation } from "lucide-react";
import {
  type MotionValue,
  m,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { CountUp } from "@/components/motion/count-up";
import type { Section, Text } from "@/lib/preview/types";
import { Img, usePreview } from "./experience";

type Of<T extends Section["type"]> = Extract<Section, { type: T }>;

const EASE = [0.22, 1, 0.36, 1] as const;
const VIEW = { once: true, margin: "0px 0px -12% 0px" } as const;

/** True when the viewport is wide enough for the pinned, scroll-driven layouts. */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 861px)");
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide;
}

/** `*words*` in bundle copy become the emphasised phrase. */
function emphasis(text: string): ReactNode[] {
  return text.split("*").map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

/** A headline whose words rise into place, one after another, when it scrolls into view. */
function Rise({
  text,
  className,
  as = "h2",
  delay = 0,
}: {
  text: string;
  className: string;
  as?: "h1" | "h2";
  delay?: number;
}) {
  const Tag = as;
  const parts = text.split("*");
  let k = 0;
  return (
    <Tag className={className}>
      {parts.map((part, pi) =>
        part
          .split(/(\s+)/)
          .filter(Boolean)
          .map((w) => {
            if (/^\s+$/.test(w)) return " ";
            const i = k++;
            const inner = pi % 2 ? <em>{w}</em> : w;
            return (
              <span className="w" key={`${pi}-${i}`}>
                <m.span
                  style={{ display: "inline-block" }}
                  initial={{ y: "105%" }}
                  whileInView={{ y: "0%" }}
                  viewport={VIEW}
                  transition={{ duration: 0.8, ease: EASE, delay: delay + i * 0.045 }}
                >
                  {inner}
                </m.span>
              </span>
            );
          }),
      )}
    </Tag>
  );
}

function Fade({
  children,
  delay = 0,
  className,
  y = 18,
  style,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  y?: number;
  style?: CSSProperties;
}) {
  return (
    <m.div
      className={className}
      style={style}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEW}
      transition={{ duration: 0.7, ease: EASE, delay }}
    >
      {children}
    </m.div>
  );
}

function Head({ s, index }: { s: { title: Text; lead?: Text }; index?: number }) {
  const { t } = usePreview();
  return (
    <>
      {index ? (
        <Fade className="pv-idx">
          <span>{String(index).padStart(2, "0")}</span>
        </Fade>
      ) : null}
      <Rise text={t(s.title)} className="pv-title" />
      {s.lead ? (
        <Fade delay={0.2}>
          <p className="pv-lead">{emphasis(t(s.lead))}</p>
        </Fade>
      ) : null}
    </>
  );
}

function Note({ text }: { text?: Text }) {
  const { t } = usePreview();
  return text ? (
    <Fade>
      <p className="pv-note">{t(text)}</p>
    </Fade>
  ) : null;
}

function toneClass(tone: Section["tone"]): string {
  return tone === "dark" ? " pv-sec--dark" : tone === "primary" ? " pv-sec--wine" : "";
}

function Shell({
  s,
  children,
  className = "",
}: {
  s: Section;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={s.id} className={`pv-sec${toneClass(s.tone)} ${className}`}>
      <div className="pv-inner">{children}</div>
    </section>
  );
}

/* ---------------- Hero ---------------- */

export function Hero({ s }: { s: Of<"hero"> }) {
  const { t, manifest } = usePreview();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 140]);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const mosaicY = useTransform(scrollYProgress, [0, 1], [0, -120]);
  const cols = 6;
  const columns = Array.from({ length: cols }, (_, c) => s.mosaic.filter((_, i) => i % cols === c));
  return (
    <section ref={ref} id={s.id} className="pv-hero" aria-label={t(s.title).replaceAll("*", "")}>
      <m.div
        className="pv-mosaic"
        style={{ y: mosaicY, ["--cols" as string]: cols }}
        aria-hidden="true"
      >
        {columns.map((col, c) => (
          <div className="pv-mosaic-col" key={c} style={{ ["--dur" as string]: `${70 + c * 9}s` }}>
            {[...col, ...col].map((src, i) => (
              <Img key={`${src}-${i}`} media={{ src, w: 400, h: 533 }} alt="" eager={i < 3} />
            ))}
          </div>
        ))}
      </m.div>
      <m.div className="pv-hero-body" style={{ y, opacity: fade }}>
        <m.div
          initial={{ clipPath: "inset(0 0 100% 0)", opacity: 0 }}
          animate={{ clipPath: "inset(0 0 0% 0)", opacity: 1 }}
          transition={{ duration: 1.3, ease: EASE, delay: 0.15 }}
        >
          <Img
            media={manifest.brand.logoWhite}
            alt={manifest.brand.name}
            className="pv-hero-logo"
            eager
          />
        </m.div>
        {s.eyebrow ? (
          <m.p
            className="pv-hero-eyebrow"
            initial={{ opacity: 0, letterSpacing: "0.4em" }}
            animate={{ opacity: 1, letterSpacing: "0.14em" }}
            transition={{ duration: 1.2, ease: EASE, delay: 0.7 }}
          >
            {t(s.eyebrow)}
          </m.p>
        ) : null}
        <Rise text={t(s.title)} className="pv-hero-title" as="h1" delay={0.85} />
        {s.lead ? (
          <m.p
            className="pv-lead"
            style={{
              color: "color-mix(in oklab, var(--pv-paper) 78%, transparent)",
              marginInline: "auto",
            }}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: EASE, delay: 1.5 }}
          >
            {emphasis(t(s.lead))}
          </m.p>
        ) : null}
        {s.date ? (
          <m.p
            className="pv-hero-date"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.9, delay: 1.8 }}
          >
            {t(s.date)}
          </m.p>
        ) : null}
      </m.div>
      <span className="pv-cue" aria-hidden="true" />
    </section>
  );
}

/* ---------------- Disclosure ---------------- */

export function Disclosure({ s, index }: { s: Of<"disclosure">; index: number }) {
  const { t } = usePreview();
  const line = (from: number) => (
    <svg className="pv-disc-mid" viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true">
      <m.line
        x1={from ? 100 : 0}
        y1="1"
        x2={from ? 0 : 100}
        y2="1"
        stroke="currentColor"
        strokeOpacity="0.4"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={VIEW}
        transition={{ duration: 1, ease: EASE, delay: 0.3 }}
      />
    </svg>
  );
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-disc">
        <Fade className="pv-disc-card">
          <div className="k">{t(s.left.k)}</div>
          <div className="v">{t(s.left.v)}</div>
        </Fade>
        <div style={{ display: "flex", alignItems: "center" }}>
          {line(0)}
          <m.div
            className="pv-disc-node"
            initial={{ scale: 0.6, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={VIEW}
            transition={{ duration: 0.7, ease: EASE, delay: 0.9 }}
          >
            {t(s.center)}
          </m.div>
          {line(1)}
        </div>
        <Fade className="pv-disc-card" delay={0.15}>
          <div className="k">{t(s.right.k)}</div>
          <div className="v">{t(s.right.v)}</div>
        </Fade>
      </div>
      <ul className="pv-points">
        {s.points.map((p, i) => (
          <m.li
            key={i}
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={VIEW}
            transition={{ duration: 0.6, ease: EASE, delay: 0.1 * i }}
          >
            {t(p)}
          </m.li>
        ))}
      </ul>
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Network ---------------- */

export function Network({ s, index }: { s: Of<"network">; index: number }) {
  const grow = useRef<HTMLUListElement>(null);
  const seen = useInView(grow, VIEW);
  const { t } = usePreview();
  const max = Math.max(...s.bars.map((b) => b.value), 1);
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-net">
        <div className="pv-stats">
          {s.stats.map((st, i) => (
            <Fade key={i} delay={i * 0.1} className="pv-stat">
              <div className="n pv-num">
                <CountUp value={st.value} duration={1.6} />
              </div>
              <div className="l">{t(st.label)}</div>
            </Fade>
          ))}
        </div>
        <ul ref={grow} className="pv-bars">
          {s.bars.map((b, i) => (
            <li className="pv-bar" key={i}>
              <span>{t(b.label)}</span>
              <span className="pv-bar-track">
                <m.span
                  className="pv-bar-fill"
                  style={{
                    display: "block",
                    width: `${(b.value / max) * 100}%`,
                    opacity: i < 3 ? 1 : 0.55,
                  }}
                  initial={{ scaleX: 0 }}
                  animate={seen ? { scaleX: 1 } : undefined}
                  transition={{ duration: 1.1, ease: EASE, delay: 0.05 * i }}
                />
              </span>
              <span className="c pv-num">{b.value}</span>
            </li>
          ))}
        </ul>
      </div>
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Facts ---------------- */

export function Facts({ s, index }: { s: Of<"facts">; index: number }) {
  const { t } = usePreview();
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-facts">
        {s.items.map((f, i) => (
          <Fade key={i} delay={i * 0.12} className="pv-fact">
            <div className="v pv-num">{t(f.value)}</div>
            <p className="t">{t(f.text)}</p>
          </Fade>
        ))}
      </div>
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Layers: four planes assemble as you scroll ---------------- */

function Plate({
  item,
  i,
  n,
  progress,
  pinned,
}: {
  item: Of<"layers">["items"][number];
  i: number;
  n: number;
  progress: MotionValue<number>;
  pinned: boolean;
}) {
  const { t } = usePreview();
  const start = (i / n) * 0.75;
  const y = useTransform(progress, [start, start + 0.22], [420, 0]);
  const rotateX = useTransform(progress, [start, start + 0.22], [38, 0]);
  const opacity = useTransform(progress, [start, start + 0.12], [0, 1]);
  const body = (
    <>
      <span className="r">
        {String(i + 1).padStart(2, "0")} · {t(item.role)}
      </span>
      <span className="n">{t(item.name)}</span>
      <span className="t">{t(item.text)}</span>
    </>
  );
  const style = { background: item.color, color: item.ink ?? "#fff" };
  if (!pinned) {
    return (
      <Fade className="pv-plate" delay={i * 0.08} style={style}>
        {body}
      </Fade>
    );
  }
  return (
    <m.div
      className="pv-plate"
      style={{
        ...style,
        top: `${i * (77 / Math.max(n - 1, 1))}%`,
        left: `${i * 4}%`,
        right: `${(n - 1 - i) * 4}%`,
        y,
        rotateX,
        opacity,
      }}
    >
      {body}
    </m.div>
  );
}

export function Layers({ s, index }: { s: Of<"layers">; index: number }) {
  const { t } = usePreview();
  const wide = useWide();
  const reduce = useReducedMotion();
  const pinned = wide && !reduce;
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  return (
    <section
      id={s.id}
      className={`pv-sec${toneClass(s.tone)}`}
      style={pinned ? { paddingBlock: 0 } : undefined}
    >
      <div ref={ref} className={pinned ? "pv-layers" : ""}>
        <div className="pv-layers-stick">
          <div>
            <Head s={s} index={index} />
            {s.chip ? (
              <Fade delay={0.3} className="pv-chip">
                {t(s.chip)}
              </Fade>
            ) : null}
            <Note text={s.note} />
          </div>
          <div className="pv-stack">
            {s.items.map((it, i) => (
              <Plate
                key={i}
                item={it}
                i={i}
                n={s.items.length}
                progress={scrollYProgress}
                pinned={pinned}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Chain of events ---------------- */

export function Chain({ s, index }: { s: Of<"chain">; index: number }) {
  const grow = useRef<HTMLDivElement>(null);
  const seen = useInView(grow, VIEW);
  const { t } = usePreview();
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div ref={grow} className="pv-chain" style={{ ["--n" as string]: s.events.length }}>
        <m.span
          className="pv-chain-line"
          aria-hidden="true"
          initial={{ scaleX: 0 }}
          animate={seen ? { scaleX: 1 } : undefined}
          transition={{ duration: 1.6, ease: EASE }}
        />
        {s.events.map((e, i) => (
          <Fade key={i} delay={0.25 + i * 0.22} className="pv-chain-ev">
            <div className="n">{t(e.name)}</div>
            <div className="b">{t(e.by)}</div>
          </Fade>
        ))}
      </div>
      <div className="pv-levels">
        <h3>{t(s.levelsTitle)}</h3>
        <div className="pv-levels-row">
          {s.levels.map((l, i) => (
            <m.span
              key={i}
              className="pv-level"
              style={{ background: l.color, color: l.ink ?? "#fff" }}
              initial={{ opacity: 0, scale: 0.85 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={VIEW}
              transition={{ duration: 0.5, ease: EASE, delay: 0.6 + i * 0.15 }}
            >
              {t(l.name)}
            </m.span>
          ))}
        </div>
      </div>
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Flow: inputs → one transaction → outputs ---------------- */

export function Flow({ s, index }: { s: Of<"flow">; index: number }) {
  const { t } = usePreview();
  const ni = s.inputs.length;
  const no = s.outputs.length;
  const path = (k: number, n: number, out: boolean) => {
    const yy = ((k + 0.5) / n) * 100;
    return out ? `M50 50 C 72 50, 78 ${yy}, 100 ${yy}` : `M0 ${yy} C 22 ${yy}, 28 50, 50 50`;
  };
  const item = (x: Of<"flow">["inputs"][number], i: number, d: number) => (
    <Fade key={i} delay={d} className="pv-flow-item">
      <div style={{ ["--c" as string]: x.color }} className="pv-flow-item-inner">
        <div className="n">{t(x.name)}</div>
        <div className="s">{t(x.sub)}</div>
      </div>
    </Fade>
  );
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-flow">
        <div className="pv-flow-col">{s.inputs.map((x, i) => item(x, i, i * 0.1))}</div>
        <div className="pv-flow-mid">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {s.inputs.map((x, k) => (
              <m.path
                key={`i${k}`}
                d={path(k, ni, false)}
                fill="none"
                stroke={x.color}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                initial={{ pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={VIEW}
                transition={{ duration: 1, ease: EASE, delay: 0.3 + k * 0.1 }}
              />
            ))}
            {s.outputs.map((x, k) => (
              <m.path
                key={`o${k}`}
                d={path(k, no, true)}
                fill="none"
                stroke={x.color}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                initial={{ pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={VIEW}
                transition={{ duration: 1, ease: EASE, delay: 1.2 + k * 0.1 }}
              />
            ))}
          </svg>
          <m.div
            className="pv-flow-core"
            initial={{ scale: 0.5, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={VIEW}
            transition={{ duration: 0.8, ease: EASE, delay: 0.9 }}
          >
            <div className="n">{t(s.center)}</div>
            {s.centerSub ? <div className="s">{t(s.centerSub)}</div> : null}
          </m.div>
        </div>
        <div className="pv-flow-col">{s.outputs.map((x, i) => item(x, i, 1.3 + i * 0.12))}</div>
      </div>
      {s.status ? <p className="pv-status">{t(s.status)}</p> : null}
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Journey: a ring that fills as you scroll ---------------- */

export function Journey({ s, index }: { s: Of<"journey">; index: number }) {
  const { t } = usePreview();
  const wide = useWide();
  const reduce = useReducedMotion();
  const pinned = wide && !reduce;
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const n = s.steps.length;
  const [active, setActive] = useState(pinned ? 0 : n - 1);
  useEffect(() => setActive(pinned ? 0 : n - 1), [pinned, n]);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (pinned) setActive(Math.min(n - 1, Math.floor(v * n * 1.05)));
  });
  const ring = useTransform(scrollYProgress, [0, 0.95], [0, 1]);
  const full = useMotionValue(1);
  const R = 46;
  return (
    <section
      id={s.id}
      className={`pv-sec${toneClass(s.tone)}`}
      style={pinned ? { paddingBlock: 0 } : undefined}
    >
      <div ref={ref} className={pinned ? "pv-journey" : ""}>
        <div className="pv-journey-stick">
          <div>
            <Head s={s} index={index} />
            <ol className="pv-steps">
              {s.steps.map((st, i) => (
                <li
                  key={i}
                  className="pv-step"
                  style={{ opacity: i <= active ? 1 : 0.32 }}
                  aria-current={i === active ? "step" : undefined}
                >
                  <span className="i" style={{ color: st.color }}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    <span className="n" style={{ display: "block" }}>
                      {t(st.name)}
                    </span>
                    <span className="s" style={{ display: "block" }}>
                      {t(st.sub)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <div className="pv-ring">
              <div className="pv-ring-img">
                <Img media={s.image} alt={t(s.caption)} />
              </div>
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.18"
                  strokeWidth="0.6"
                />
                <m.circle
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke="var(--pv-primary)"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  transform="rotate(-90 50 50)"
                  style={{ pathLength: pinned ? ring : full }}
                />
              </svg>
              {s.steps.map((st, i) => {
                const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
                return (
                  <span
                    key={i}
                    className="pv-ring-dot"
                    style={{
                      left: `${50 + R * Math.cos(a)}%`,
                      top: `${50 + R * Math.sin(a)}%`,
                      background:
                        i <= active
                          ? st.color
                          : "color-mix(in oklab, currentColor 25%, transparent)",
                      transform: `scale(${i === active ? 1.35 : 1})`,
                      transition: "transform .4s var(--ease-out), background .4s var(--ease-out)",
                    }}
                  />
                );
              })}
            </div>
            {s.caption ? <p className="pv-caption">{t(s.caption)}</p> : null}
          </div>
        </div>
      </div>
      {s.note ? (
        <div className="pv-inner" style={{ paddingBottom: pinned ? 64 : 0 }}>
          <Note text={s.note} />
        </div>
      ) : null}
    </section>
  );
}

/* ---------------- Compare: where each dollar goes ---------------- */

export function Compare({ s, index }: { s: Of<"compare">; index: number }) {
  const grow = useRef<HTMLDivElement>(null);
  const seen = useInView(grow, VIEW);
  const { t } = usePreview();
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-compare">
        <div>
          <div className="pv-big pv-num">
            {s.bigPrefix}
            <CountUp value={s.big} duration={1.8} />
            {s.bigSuffix}
          </div>
          <Fade delay={0.3}>
            <p className="pv-big-l">{t(s.bigLabel)}</p>
          </Fade>
        </div>
        <div ref={grow} className="pv-cbars">
          {s.rows.map((r, ri) => (
            <div className="pv-crow" key={ri}>
              <div className="l">{t(r.label)}</div>
              <div className="pv-ctrack">
                {r.segments.map((seg, si) => (
                  <m.div
                    key={si}
                    className="pv-cseg"
                    style={{
                      width: `${(seg.value / s.total) * 100}%`,
                      background: seg.color,
                      color: seg.ink ?? "#fff",
                    }}
                    initial={{ scaleX: 0, opacity: 0 }}
                    animate={seen ? { scaleX: 1, opacity: 1 } : undefined}
                    transition={{ duration: 0.9, ease: EASE, delay: 0.2 + ri * 0.35 + si * 0.25 }}
                    title={seg.label ? t(seg.label) : undefined}
                  >
                    {seg.label ? t(seg.label) : null}
                  </m.div>
                ))}
              </div>
              <ul className="pv-ckey">
                {r.segments
                  .filter((seg) => seg.label)
                  .map((seg, si) => (
                    <li key={si}>
                      <i style={{ background: seg.color }} />
                      {seg.label ? t(seg.label) : null}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {s.legend ? (
            <div className="pv-legend">
              {s.legend.map((l, i) => (
                <span key={i}>
                  <i style={{ background: l.color }} />
                  {t(l.label)}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="pv-tiles">
        {s.tiles.map((x, i) => (
          <Fade key={i} delay={i * 0.1} className="pv-tile">
            <div className="v pv-num">{t(x.value)}</div>
            <p className="t">{t(x.text)}</p>
          </Fade>
        ))}
      </div>
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Cards ---------------- */

const ICONS = { web: Globe, index: ListChecks, manage: Presentation } as const;

export function Cards({ s, index }: { s: Of<"cards">; index: number }) {
  const { t } = usePreview();
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-cards">
        {s.items.map((c, i) => {
          const Icon = ICONS[c.icon];
          return (
            <m.article
              key={i}
              className="pv-card"
              initial={{ opacity: 0, y: 40, rotate: -1.5 + i * 1.5 }}
              whileInView={{ opacity: 1, y: 0, rotate: 0 }}
              whileHover={{ y: -6 }}
              viewport={VIEW}
              transition={{ duration: 0.8, ease: EASE, delay: i * 0.12 }}
            >
              <span className="pv-card-ic">
                <Icon size={22} strokeWidth={1.6} aria-hidden="true" />
              </span>
              <h3>{t(c.title)}</h3>
              <p>{t(c.text)}</p>
            </m.article>
          );
        })}
      </div>
      {s.highlight ? (
        <Fade delay={0.3} className="pv-highlight">
          <span className="v pv-num">{t(s.highlight.value)}</span>
          <span>{t(s.highlight.text)}</span>
        </Fade>
      ) : null}
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Split: a bar chart beside its reasons ---------------- */

export function Split({ s, index }: { s: Of<"split">; index: number }) {
  const grow = useRef<HTMLDivElement>(null);
  const seen = useInView(grow, VIEW);
  const { t } = usePreview();
  const max = Math.max(...s.bars.map((b) => b.value), 1);
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-split">
        <div>
          <Fade>
            <h3 style={{ fontSize: 22 }}>{t(s.chartTitle)}</h3>
            <p className="pv-lead" style={{ marginTop: 8, fontSize: 16 }}>
              {t(s.chartText)}
            </p>
          </Fade>
          <div ref={grow} className="pv-vbars" style={{ marginTop: 28 }}>
            {s.bars.map((b, i) => (
              <div className="pv-vbar" key={i}>
                <Fade delay={0.6 + i * 0.2} y={8}>
                  <div className="d pv-num">{t(b.display)}</div>
                </Fade>
                <m.div
                  className="f"
                  style={{ height: `${(b.value / max) * 82}%`, background: b.color }}
                  initial={{ scaleY: 0 }}
                  animate={seen ? { scaleY: 1 } : undefined}
                  transition={{ duration: 1.1, ease: EASE, delay: 0.2 + i * 0.2 }}
                />
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: "clamp(12px, 3vw, 36px)" }}>
            {s.bars.map((b, i) => (
              <p key={i} className="pv-vbar-l" style={{ flex: 1 }}>
                {t(b.label)}
              </p>
            ))}
          </div>
        </div>
        <div className="pv-split-items">
          {s.items.map((x, i) => (
            <Fade key={i} delay={i * 0.1}>
              <h3>{t(x.title)}</h3>
              <p>{t(x.text)}</p>
            </Fade>
          ))}
        </div>
      </div>
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- Scenario: stacked columns and the table behind them ---------------- */

export function Scenario({ s, index }: { s: Of<"scenario">; index: number }) {
  const grow = useRef<HTMLDivElement>(null);
  const seen = useInView(grow, VIEW);
  const { t } = usePreview();
  const sums = s.columns.map((c) => c.values.reduce((a, b) => a + b, 0));
  const max = Math.max(...sums, 1);
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div className="pv-scn">
        <div>
          <div ref={grow} className="pv-cols">
            {s.columns.map((c, ci) => (
              <div className="pv-col" key={ci}>
                <Fade delay={0.8 + ci * 0.2} y={8}>
                  <div className="tot pv-num">{t(c.total)}</div>
                </Fade>
                <m.div
                  className="stack"
                  style={{ height: `${((sums[ci] ?? 0) / max) * 84}%` }}
                  initial={{ scaleY: 0 }}
                  animate={seen ? { scaleY: 1 } : undefined}
                  transition={{ duration: 1.2, ease: EASE, delay: 0.2 + ci * 0.25 }}
                >
                  {c.values.map((v, vi) => (
                    <div
                      key={vi}
                      style={{
                        flex: `${v} 0 0`,
                        background: s.series[vi]?.color,
                        minHeight: v > 0 ? 3 : 0,
                      }}
                    />
                  ))}
                </m.div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: "clamp(16px, 4vw, 48px)" }}>
            {s.columns.map((c, ci) => (
              <p key={ci} className="pv-vbar-l" style={{ flex: 1 }}>
                {t(c.label)}
              </p>
            ))}
          </div>
          <div className="pv-legend" style={{ marginTop: 18 }}>
            {s.series.map((x, i) => (
              <span key={i}>
                <i style={{ background: x.color }} />
                {t(x.label)}
              </span>
            ))}
          </div>
        </div>
        <Fade delay={0.2}>
          <table className="pv-table">
            <thead>
              <tr>
                {s.headers.map((h, i) => (
                  <th key={i} scope="col">
                    {t(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) =>
                    ci === 0 ? (
                      <th
                        key={ci}
                        scope="row"
                        style={{
                          textAlign: "left",
                          fontFamily: "inherit",
                          fontSize: 14,
                          color: "inherit",
                          padding: "11px 0",
                          borderTop: "1px solid var(--pv-line)",
                        }}
                      >
                        {t(c)}
                      </th>
                    ) : (
                      <td key={ci}>{t(c)}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Fade>
      </div>
      <Note text={s.note} />
    </Shell>
  );
}

/* ---------------- List, timeline, close ---------------- */

export function List({ s, index }: { s: Of<"list">; index: number }) {
  const { t } = usePreview();
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <ol className="pv-list">
        {s.items.map((x, i) => (
          <m.li
            key={i}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEW}
            transition={{
              duration: 0.6,
              ease: EASE,
              delay: (i % 2) * 0.08 + Math.floor(i / 2) * 0.06,
            }}
          >
            <span>{t(x)}</span>
          </m.li>
        ))}
      </ol>
      <Note text={s.note} />
    </Shell>
  );
}

export function Timeline({ s, index }: { s: Of<"timeline">; index: number }) {
  const { t } = usePreview();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, VIEW);
  return (
    <Shell s={s}>
      <Head s={s} index={index} />
      <div ref={ref} className="pv-tl" style={{ ["--n" as string]: s.steps.length }}>
        <m.span
          className="pv-tl-line"
          aria-hidden="true"
          initial={{ scaleX: 0 }}
          animate={seen ? { scaleX: 1 } : undefined}
          transition={{ duration: 1.8, ease: EASE }}
        />
        {s.steps.map((st, i) => (
          <m.div
            key={i}
            className="pv-tl-step"
            initial={{ opacity: 0, y: 16 }}
            animate={seen ? { opacity: 1, y: 0 } : undefined}
            transition={{ duration: 0.6, ease: EASE, delay: 0.2 + i * 0.3 }}
          >
            <div className="w">{t(st.when)}</div>
            <p className="t">{t(st.text)}</p>
          </m.div>
        ))}
      </div>
      {s.next?.length ? (
        <div className="pv-next">
          {s.nextTitle ? (
            <Fade>
              <h3>{t(s.nextTitle)}</h3>
            </Fade>
          ) : null}
          <ol className="pv-list" style={{ marginTop: 18 }}>
            {s.next.map((x, i) => (
              <m.li
                key={i}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={VIEW}
                transition={{ duration: 0.6, ease: EASE, delay: i * 0.1 }}
              >
                <span>{t(x)}</span>
              </m.li>
            ))}
          </ol>
        </div>
      ) : null}
      <Note text={s.note} />
    </Shell>
  );
}

export function Close({ s }: { s: Of<"close"> }) {
  const { t, manifest } = usePreview();
  return (
    <section id={s.id} className={`pv-sec pv-close${toneClass(s.tone ?? "dark")}`}>
      <m.div
        initial={{ opacity: 0, scale: 0.9 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={VIEW}
        transition={{ duration: 1, ease: EASE }}
      >
        <Img media={manifest.brand.logoWhite} alt={manifest.brand.name} />
      </m.div>
      <Rise text={t(s.title)} className="pv-title" />
      {s.text ? (
        <Fade delay={0.3}>
          <p className="pv-lead">{emphasis(t(s.text))}</p>
        </Fade>
      ) : null}
    </section>
  );
}
