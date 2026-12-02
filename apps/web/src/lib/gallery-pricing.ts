import { galleryCollection } from "@/content/gallery-collection";

/** The gallery's shielded receiving address. A public address; never a key. */
export const GALLERY_WALLET =
  "u1zkk5sdqd2jxpfcwqdrvczz6cwsmx482jcch9nkarrssg4jjz9qpr9y5m5w4gn4ejhukneju97knu9hh43yddk7afd9rrv2gxkml7nfnu2mmqtr6dmfmqaqrs0xc7qlh0a04k69wug07tm7j9u7ngapgfglxjphvn256klrq6mq9nxzv0";

export const ZATOSHI_PER_ZEC = 100_000_000;

/** A work's price in zatoshi. */
export const zatoshiForZec = (zec: number) => Math.round(zec * ZATOSHI_PER_ZEC);

/** A ZEC amount as the 8-decimal string a ZIP 321 payment request uses. */
export const zecString = (zec: number) => (zatoshiForZec(zec) / ZATOSHI_PER_ZEC).toFixed(8);

export const findWork = (id: string) => galleryCollection.find((w) => w.id === id);
