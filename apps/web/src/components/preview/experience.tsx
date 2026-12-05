"use client";

import { m, useScroll, useSpring } from "motion/react";
import Link from "next/link";
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  LANGS,
  type Lang,
  type Media,
  type PreviewManifest,
  type Section,
  type Text,
  tr,
} from "@/lib/preview/types";
import { Directory, Wall } from "./gallery-wall";
import * as S from "./sections";

type Ctx = {
  manifest: PreviewManifest;
  lang: Lang;
  t: (x: Text | undefined) => string;
  url: (src: string) => string;
  vars: CSSProperties;
  fontClass: string;
};

const PreviewCtx = createContext<Ctx | null>(null);

export function usePreview(): Ctx {
  const c = useContext(PreviewCtx);
  if (!c) throw new Error("usePreview outside PreviewExperience");
  return c;
}

/** An image from the bundle, served by the session-checked media route. */
export function Img({
  media,
  alt,
  className,
  eager,
}: {
  media: Media;
  alt: string;
  className?: string;
  eager?: boolean;
}) {
  const { url } = usePreview();
  return (
    // biome-ignore lint/performance/noImgElement: private media must not pass through the image optimiser.
    <img
      src={url(media.src)}
      width={media.w}
      height={media.h}
      alt={alt}
      className={className}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
    />
  );
}

function themeVars(theme: PreviewManifest["theme"]): CSSProperties {
  return {
    "--pv-primary": theme.primary,
    "--pv-secondary": theme.secondary,
    "--pv-tertiary": theme.tertiary,
    "--pv-dark": theme.dark,
    "--pv-paper": theme.paper,
    "--pv-ink": theme.ink,
    "--pv-muted": theme.muted,
  } as CSSProperties;
}

function renderSection(sec: Section, index: number): ReactNode {
  switch (sec.type) {
    case "hero":
      return <S.Hero s={sec} />;
    case "disclosure":
      return <S.Disclosure s={sec} index={index} />;
    case "network":
      return <S.Network s={sec} index={index} />;
    case "facts":
      return <S.Facts s={sec} index={index} />;
    case "layers":
      return <S.Layers s={sec} index={index} />;
    case "chain":
      return <S.Chain s={sec} index={index} />;
    case "flow":
      return <S.Flow s={sec} index={index} />;
    case "journey":
      return <S.Journey s={sec} index={index} />;
    case "compare":
      return <S.Compare s={sec} index={index} />;
    case "cards":
      return <S.Cards s={sec} index={index} />;
    case "split":
      return <S.Split s={sec} index={index} />;
    case "scenario":
      return <S.Scenario s={sec} index={index} />;
    case "directory":
      return <Directory s={sec} index={index} />;
    case "wall":
      return <Wall s={sec} index={index} />;
    case "list":
      return <S.List s={sec} index={index} />;
    case "timeline":
      return <S.Timeline s={sec} index={index} />;
    case "close":
      return <S.Close s={sec} />;
  }
}

/** The private-view pill (viewer label and language switch) and the reading-progress hairline. */
function Chrome({ viewer }: { viewer: string }) {
  const { manifest, lang, t, vars, fontClass } = usePreview();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <div className={`pv-portal ${fontClass}`} style={vars}>
      <m.div className="pv-prog" style={{ scaleX }} aria-hidden="true" />
      <nav className="pv-pill" aria-label={t(manifest.ui.langLabel)}>
        <span className="lbl">
          {t(manifest.ui.privateView)} · <b>{viewer}</b>
        </span>
        {LANGS.map((l) => (
          <Link
            key={l}
            href={l === "es" ? `/${manifest.slug}` : `/${manifest.slug}?lang=${l}`}
            scroll={false}
            replace
            aria-current={l === lang ? "true" : undefined}
            lang={l}
          >
            {l === lang ? (
              <m.span
                layoutId="pv-lang"
                className="bg"
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              />
            ) : null}
            {l.toUpperCase()}
          </Link>
        ))}
      </nav>
    </div>,
    document.body,
  );
}

export function PreviewExperience({
  manifest,
  lang,
  viewer,
  fontClass,
}: {
  manifest: PreviewManifest;
  lang: Lang;
  viewer: string;
  fontClass: string;
}) {
  const vars = useMemo(() => themeVars(manifest.theme), [manifest.theme]);
  const ctx = useMemo<Ctx>(
    () => ({
      manifest,
      lang,
      t: (x) => tr(x, lang),
      url: (src) =>
        `/api/preview/media/${manifest.slug}/${src.split("/").map(encodeURIComponent).join("/")}`,
      vars,
      fontClass,
    }),
    [manifest, lang, vars, fontClass],
  );
  // Numbered sections skip the hero and the closing panel.
  let n = 0;
  return (
    <PreviewCtx.Provider value={ctx}>
      <div className={`pv full-bleed ${fontClass}`} style={vars} lang={lang}>
        {manifest.sections.map((sec) => {
          const numbered = sec.type !== "hero" && sec.type !== "close";
          if (numbered) n += 1;
          return <div key={sec.id}>{renderSection(sec, n)}</div>;
        })}
      </div>
      <Chrome viewer={viewer} />
    </PreviewCtx.Provider>
  );
}
