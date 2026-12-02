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

const work = (
  n: number,
  aspect: GalleryArtwork["aspect"],
  imageAlt: string,
  featured = false,
): GalleryArtwork => ({
  id: String(n),
  title: String(n),
  priceZec: 1,
  image: `/gallery/${n}.jpg`,
  imageAlt,
  aspect,
  ...(featured ? { featured } : {}),
});

export const galleryCollection: GalleryArtwork[] = [
  work("Ad Astra", "portrait", "Soft orange and blue light blurred into abstract shapes"),
  work("Cabo blanco", "landscape", "Black and white sand dunes with rippled texture and a curved shadow"),
  work("Clouds", "landscape", "A dark bird in flight below a snow-capped peak rising from cloud"),
  work("Edmund Burke", "portrait", "Looking up into a blue domed ceiling with a white oculus"),
  work("Eye of Horus in the Roman Pantheon", "landscape", "Black and white coffered dome with a circular opening to the sky"),
  work("God is Good", "portrait", "Concrete cathedral interior with stained glass and a glowing cross", true),
  work("Vatican Dreams", "portrait", "A pink and blue window frame in a dark room"),
  work("Paisajes Ancestrales", "portrait", "Black and white water pouring through a rock gorge"),
  work("Sombra Pacífica", "portrait", "Sunlight on rippled water in a dark black and white frame"),
  work("Lima Luciente", "portrait", "Painted baroque dome ceiling with gilded frame"),
];
