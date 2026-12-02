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
  featured?: boolean;
};

/** `file` is the photo's number: `public/gallery/<file>.jpg`. */
const work = (
  file: number,
  title: string,
  aspect: GalleryArtwork["aspect"],
  imageAlt: string,
  featured = false,
): GalleryArtwork => ({
  id: String(file),
  title,
  priceZec: 1,
  image: `/gallery/${file}.jpg`,
  imageAlt,
  aspect,
  ...(featured ? { featured } : {}),
});

export const galleryCollection: GalleryArtwork[] = [
  work(9, "Ad Astra", "portrait", "Soft orange and blue light blurred into abstract shapes"),
  work(
    10,
    "Cabo blanco",
    "landscape",
    "Black and white sand dunes with rippled texture and a curved shadow",
  ),
  work(
    11,
    "Clouds",
    "landscape",
    "A dark bird in flight below a snow-capped peak rising from cloud",
  ),
  work(12, "Edmund Burke", "portrait", "Looking up into a blue domed ceiling with a white oculus"),
  work(
    13,
    "Eye of Horus in the Roman Pantheon",
    "landscape",
    "Black and white coffered dome with a circular opening to the sky",
  ),
  work(
    14,
    "God is Good",
    "portrait",
    "Concrete cathedral interior with stained glass and a glowing cross",
    true,
  ),
  work(15, "Vatican Dreams", "portrait", "A pink and blue window frame in a dark room"),
  work(
    16,
    "Paisajes Ancestrales",
    "portrait",
    "Black and white water pouring through a rock gorge",
  ),
  work(
    17,
    "Sombra Pacífica",
    "portrait",
    "Sunlight on rippled water in a dark black and white frame",
  ),
  work(18, "Lima Luciente", "portrait", "Painted baroque dome ceiling with gilded frame"),
];
