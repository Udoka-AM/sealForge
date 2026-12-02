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
  work(9, "portrait", "Soft orange and blue light blurred into abstract shapes"),
  work(10, "landscape", "Black and white sand dunes with rippled texture and a curved shadow"),
  work(11, "landscape", "A dark bird in flight below a snow-capped peak rising from cloud"),
  work(12, "portrait", "Looking up into a blue domed ceiling with a white oculus"),
  work(13, "landscape", "Black and white coffered dome with a circular opening to the sky"),
  work(14, "portrait", "Concrete cathedral interior with stained glass and a glowing cross", true),
  work(15, "portrait", "A pink and blue window frame in a dark room"),
  work(16, "portrait", "Black and white water pouring through a rock gorge"),
  work(17, "portrait", "Sunlight on rippled water in a dark black and white frame"),
  work(18, "portrait", "Painted baroque dome ceiling with gilded frame"),
];
