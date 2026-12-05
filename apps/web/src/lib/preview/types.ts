/**
 * The shape of a preview bundle's `preview.json`. The repository holds only this schema and the
 * components that render it; every word, number and image comes from the private bundle.
 */

export type Lang = "es" | "en";
export const LANGS: Lang[] = ["es", "en"];

/** A string in one language for every locale, or one string for all. */
export type Text = string | Partial<Record<Lang, string>>;

export function tr(t: Text | undefined, lang: Lang): string {
  if (t === undefined) return "";
  if (typeof t === "string") return t;
  return t[lang] ?? t.es ?? t.en ?? "";
}

/** A file under the bundle's `media/` folder, with its pixel size. */
export type Media = { src: string; w: number; h: number };

export type Person = {
  id: string;
  name: string;
  /** Key into `countries`. */
  country: string;
  portrait: Media;
  work: Media;
  tag?: Text;
};

/** `tone` picks the section's ground: the bundle's paper (default), dark or primary colour. */
type Base = {
  id: string;
  title: Text;
  lead?: Text;
  note?: Text;
  tone?: "paper" | "dark" | "primary";
};
type Colored = { color: string; ink?: string };

export type Section =
  | (Base & { type: "hero"; eyebrow?: Text; date?: Text; mosaic: string[] })
  | (Base & {
      type: "disclosure";
      center: Text;
      left: { k: Text; v: Text };
      right: { k: Text; v: Text };
      points: Text[];
    })
  | (Base & {
      type: "network";
      stats: { value: number; label: Text }[];
      bars: { label: Text; value: number }[];
    })
  | (Base & { type: "facts"; items: { value: Text; text: Text }[] })
  | (Base & {
      type: "layers";
      items: ({ name: Text; role: Text; text: Text } & Colored)[];
      chip?: Text;
    })
  | (Base & {
      type: "chain";
      events: { name: Text; by: Text }[];
      levelsTitle: Text;
      levels: ({ name: Text } & Colored)[];
    })
  | (Base & {
      type: "flow";
      inputs: ({ name: Text; sub: Text } & Colored)[];
      center: Text;
      centerSub?: Text;
      outputs: ({ name: Text; sub: Text } & Colored)[];
      status?: Text;
    })
  | (Base & {
      type: "journey";
      image: Media;
      caption?: Text;
      steps: ({ name: Text; sub: Text } & Colored)[];
    })
  | (Base & {
      type: "compare";
      big: number;
      bigPrefix?: string;
      bigSuffix?: string;
      bigLabel: Text;
      total: number;
      rows: { label: Text; segments: ({ value: number; label?: Text } & Colored)[] }[];
      legend?: ({ label: Text } & Colored)[];
      tiles: { value: Text; text: Text }[];
    })
  | (Base & {
      type: "cards";
      items: { icon: "web" | "index" | "manage"; title: Text; text: Text }[];
      highlight?: { value: Text; text: Text };
    })
  | (Base & {
      type: "split";
      chartTitle: Text;
      chartText: Text;
      bars: ({ value: number; display: Text; label: Text } & Colored)[];
      items: { title: Text; text: Text }[];
    })
  | (Base & {
      type: "scenario";
      series: ({ label: Text } & Colored)[];
      columns: { label: Text; total: Text; values: number[] }[];
      headers: Text[];
      rows: Text[][];
    })
  | (Base & { type: "directory"; allLabel: Text })
  | (Base & { type: "wall"; hint?: Text; views?: { salon: Text; index: Text } })
  | (Base & { type: "list"; items: Text[] })
  | (Base & {
      type: "timeline";
      steps: { when: Text; text: Text }[];
      nextTitle?: Text;
      next?: Text[];
    })
  | (Base & { type: "close"; text?: Text });

export type PreviewManifest = {
  slug: string;
  /** Label of the nav tab shown to signed-in viewers. */
  nav: Text;
  title: Text;
  theme: {
    primary: string;
    secondary: string;
    tertiary: string;
    dark: string;
    paper: string;
    ink: string;
    muted: string;
  };
  brand: { name: string; logoWhite: Media; logoColor: Media };
  countries: Record<string, Text>;
  people: Person[];
  ui: {
    privateView: Text;
    close: Text;
    zoom: Text;
    previous: Text;
    next: Text;
    langLabel: Text;
    /** Alt text templates; `{name}` is replaced with the person's name. */
    portraitAlt?: Text;
    workAlt?: Text;
  };
  sections: Section[];
};
