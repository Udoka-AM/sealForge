# Gallery operations

The collection shown at `/gallery` lives in `apps/web/src/content/gallery-collection.ts`.
Each work has an id, a title, a price in ZEC, an image and its alt text. To add or change a
work, put the image in `apps/web/public/gallery/` and edit the list.

## How an order works

The gallery is a temporary storefront and doesn't verify payments on chain. A shielded
payment can only be seen with the wallet's viewing key, and the site has none.

1. The buyer picks a work and gets a ZIP 321 request: the gallery address, the price and a
   memo `SF Gallery <order reference>`.
2. After paying, they click "I've sent the payment" and enter an email and delivery details.
3. `POST /api/gallery/orders` emails the seller (through Resend) the work, the amount to look
   for, the memo and the buyer's details. The email says the payment is **not verified**.
4. The seller checks their wallet for a payment with that memo and amount, then replies to
   the buyer (the email's reply-to) and ships.

Nothing is stored on the server: the order exists only in the seller's inbox. Requests are
limited to 5 per client per 10 minutes, and a hidden form field catches simple bots.

## Configuration (`/opt/sealforge/.env` on the VPS)

| Variable | Purpose |
|---|---|
| `EMAIL_API` | Resend API key. Without it, the order form reports that orders aren't open. |
| `GALLERY_ORDER_EMAIL_TO` | Where orders go. Default `business.sealforge@gmail.com`. |
| `GALLERY_ORDER_EMAIL_FROM` | Sender. Default `SealForge Gallery <onboarding@resend.dev>`, which Resend only delivers to the account owner's own address. To send to any address, verify a domain in Resend and set this to an address on it. |

## Later: automatic verification

To confirm payments automatically, run a private verifier that scans the gallery wallet with
its incoming viewing key and matches the memo and amount. Never put a spending key or viewing
key in browser code, a public environment variable or this repository.
