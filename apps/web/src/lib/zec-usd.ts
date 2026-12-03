/**
 * An indicative ZEC/USD rate for display only. Fetched on the server and
 * cached for ten minutes; returns null when the source is unreachable, and
 * the page then shows ZEC alone. Prices are set and paid in ZEC.
 */
export async function zecUsdRate(): Promise<number | null> {
  try {
    const response = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=zcash&vs_currencies=usd",
      { next: { revalidate: 600 }, signal: AbortSignal.timeout(4000) },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { zcash?: { usd?: unknown } };
    const usd = body.zcash?.usd;
    return typeof usd === "number" && Number.isFinite(usd) && usd > 0 ? usd : null;
  } catch {
    return null;
  }
}
