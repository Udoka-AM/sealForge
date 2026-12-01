/**
 * The collection is intentionally content-led. To change the works shown in
 * the gallery, edit this file with the artwork details and a hosted image URL.
 * A future authenticated curator dashboard should write this same schema to
 * persistent storage; do not expose an unauthenticated upload endpoint.
 */
export type GalleryArtwork = {
  id: string;
  title: string;
  artist: string;
  medium: string;
  year: string;
  edition: string;
  category: "Painting" | "Photography";
  usd: number;
  image: string;
  imageAlt: string;
  story: string;
  aspect: "portrait" | "landscape" | "square";
  featured?: boolean;
};

export const galleryCollection: GalleryArtwork[] = [
  {
    id: "quiet-between",
    title: "The quiet between",
    artist: "Mara Osei",
    medium: "Oil and graphite on linen",
    year: "2024",
    edition: "Unique work",
    category: "Painting",
    usd: 2800,
    image:
      "https://images.unsplash.com/photo-1577083552431-6e5fd01aa342?auto=format&fit=crop&w=1800&q=90",
    imageAlt: "Large contemporary painting displayed in a gallery",
    story: "A held breath in pigment and graphite, made for the quietest room in a home.",
    aspect: "portrait",
    featured: true,
  },
  {
    id: "salt-light-lagos",
    title: "Salt light, Lagos",
    artist: "Tunde Akinola",
    medium: "Archival pigment print",
    year: "2025",
    edition: "Edition of 8",
    category: "Photography",
    usd: 1250,
    image:
      "https://images.unsplash.com/photo-1549490349-8643362247b5?auto=format&fit=crop&w=1500&q=90",
    imageAlt: "Framed artwork in a bright contemporary gallery",
    story: "A shoreline remembered through heat, haze, and a single disappearing line.",
    aspect: "landscape",
  },
  {
    id: "soft-geometry-six",
    title: "Soft geometry no. 6",
    artist: "Ife Okafor",
    medium: "Acrylic and sand on canvas",
    year: "2023",
    edition: "Unique work",
    category: "Painting",
    usd: 3400,
    image:
      "https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=1500&q=90",
    imageAlt: "Abstract artwork in warm colors",
    story:
      "Layered forms gather and release across a surface with the tactility of weathered stone.",
    aspect: "square",
  },
  {
    id: "after-the-rain",
    title: "After the rain",
    artist: "Nneka Eze",
    medium: "Silver gelatin photograph",
    year: "2024",
    edition: "Edition of 12",
    category: "Photography",
    usd: 980,
    image:
      "https://images.unsplash.com/photo-1561214115-f2f134cc4912?auto=format&fit=crop&w=1500&q=90",
    imageAlt: "Moody landscape photograph",
    story: "A study of water, shadow, and the sharp clarity that follows a storm.",
    aspect: "portrait",
  },
  {
    id: "held-in-blue",
    title: "Held in blue",
    artist: "Mara Osei",
    medium: "Oil on cotton canvas",
    year: "2025",
    edition: "Unique work",
    category: "Painting",
    usd: 2200,
    image:
      "https://images.unsplash.com/photo-1547891654-e66ed7ebb968?auto=format&fit=crop&w=1500&q=90",
    imageAlt: "Colorful abstract painting on a wall",
    story: "Blue becomes atmosphere here: deep, temperate, and changing with the light.",
    aspect: "landscape",
  },
];
