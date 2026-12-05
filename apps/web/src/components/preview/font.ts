import localFont from "next/font/local";

/** Display face for previews; a bundle's theme can lean on it through `--font-pv`. */
export const previewFont = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-latin-300-normal.woff2",
      weight: "300",
      style: "normal",
    },
    {
      path: "../../../node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-latin-300-italic.woff2",
      weight: "300",
      style: "italic",
    },
    {
      path: "../../../node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--font-pv",
  display: "swap",
});
