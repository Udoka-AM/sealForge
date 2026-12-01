import { galleryCollection } from "@/content/gallery-collection";

/** The gallery's shielded receiving address. A public address; never a key. */
export const GALLERY_WALLET =
  "u1zkk5sdqd2jxpfcwqdrvczz6cwsmx482jcch9nkarrssg4jjz9qpr9y5m5w4gn4ejhukneju97knu9hh43yddk7afd9rrv2gxkml7nfnu2mmqtr6dmfmqaqrs0xc7qlh0a04k69wug07tm7j9u7ngapgfglxjphvn256klrq6mq9nxzv0";

/** Reference rate used to show ZEC prices. */
export const USD_PER_ZEC = 844.26;
export const ZATOSHI_PER_ZEC = 100_000_000;

/** The amount in zatoshi a work costs. Computed from the price, never taken from a request. */
export const zatoshiFor = (usd: number) => Math.round((usd / USD_PER_ZEC) * ZATOSHI_PER_ZEC);

export const zecFor = (usd: number) => (zatoshiFor(usd) / ZATOSHI_PER_ZEC).toFixed(8);

/** Price of a work by id, in zatoshi, or `undefined` for an unknown work. */
export function priceZatForWork(workId: string): number | undefined {
  const work = galleryCollection.find((w) => w.id === workId);
  return work ? zatoshiFor(work.usd) : undefined;
}
