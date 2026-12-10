/**
 * The collection is content-led: to change what the gallery shows, edit this
 * list and add the image under `public/gallery/`. Prices are in ZEC.
 */
export type GalleryArtwork = {
  id: string;
  title: string;
  /** Price in ZEC. */
  priceZec: number;
  image: string;
  imageAlt: string;
  aspect: "portrait" | "landscape" | "square";
  /** A short note shown when the work is opened. */
  description: string;
  featured?: boolean;
};

/** `file` is the photo's number: `public/gallery/<file>.jpg`. */
const work = (
  file: number,
  title: string,
  aspect: GalleryArtwork["aspect"],
  imageAlt: string,
  description: string,
  featured = false,
): GalleryArtwork => ({
  id: String(file),
  title,
  priceZec: 1,
  image: `/gallery/${file}.jpg`,
  imageAlt,
  aspect,
  description,
  ...(featured ? { featured } : {}),
});

export const galleryCollection: GalleryArtwork[] = [
  work(
    9,
    "Ad Astra",
    "portrait",
    "Soft orange and blue light blurred into abstract shapes",
    "Warm and cold light meet with no edge to hold them. Shot out of focus on purpose, it reads less like a place than a feeling of drifting upward.",
  ),
  work(
    10,
    "Cabo blanco",
    "landscape",
    "Black and white sand dunes with rippled texture and a curved shadow",
    "Wind-cut ripples run across a dune toward one long curve of shadow. Without colour, the sand becomes pure line and texture.",
  ),
  work(
    11,
    "Clouds",
    "landscape",
    "A dark bird in flight below a snow-capped peak rising from cloud",
    "A single bird crosses beneath a snow peak lifting out of the cloud. The scale between the two is the whole picture.",
  ),
  work(
    12,
    "Edmund Burke",
    "portrait",
    "Looking up into a blue domed ceiling with a white oculus",
    "Looking straight up into a blue dome toward its white oculus. Named for the philosopher of the sublime, it is about standing small under something vast.",
  ),
  work(
    13,
    "Eye of Horus in the Roman Pantheon",
    "landscape",
    "Black and white coffered dome with a circular opening to the sky",
    "The Pantheon's coffered dome closes around its open eye to the sky. An ancient symbol of watching, found in an ancient roof.",
  ),
  work(
    14,
    "God is Good",
    "portrait",
    "Concrete cathedral interior with stained glass and a glowing cross",
    "Raw concrete rises into stained glass and a cross lit from within. Heavy material, held up by light.",
    true,
  ),
  work(
    15,
    "Vatican Dreams",
    "portrait",
    "A pink and blue window frame in a dark room",
    "A window glows pink and blue in a dark room. Half architecture, half memory of it.",
  ),
  work(
    16,
    "Paisajes Ancestrales",
    "portrait",
    "Black and white water pouring through a rock gorge",
    "Water pours through a gorge it has been carving for longer than anyone has watched. A long exposure of a very old landscape.",
  ),
  work(
    17,
    "Sombra Pacífica",
    "portrait",
    "Sunlight on rippled water in a dark black and white frame",
    "Sun breaks into points of light across dark Pacific water. Quiet, close to abstract, and calm.",
  ),
  work(
    18,
    "Lima Luciente",
    "portrait",
    "Painted baroque dome ceiling with gilded frame",
    "A painted baroque dome in gilded frames, seen from below. Lima's colonial churches, glowing.",
  ),
];
