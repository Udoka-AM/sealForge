import type { Metadata } from "next";
import { Gallery } from "@/components/gallery/gallery";
import { zecUsdRate } from "@/lib/zec-usd";

export const metadata: Metadata = {
  title: "The Gallery",
  description: "Original photographs, each available once, paid in Zcash.",
};

export const revalidate = 600;

export default async function GalleryPage() {
  return <Gallery usdPerZec={await zecUsdRate()} />;
}
