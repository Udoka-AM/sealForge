import type { Metadata } from "next";
import { Gallery } from "@/components/gallery/gallery";

export const metadata: Metadata = {
  title: "The Gallery",
  description: "A considered collection of original artwork and photography.",
};

export default function GalleryPage() {
  return <Gallery />;
}
