# Gallery operations

The collection shown at `/gallery` lives in `apps/web/src/content/gallery-collection.ts`.
Each entry holds the public details, USD price, category and image URL for one work. The
gallery calculates the displayed ZEC amount from its configured reference rate and puts a
per-order reference in the Zcash payment memo.

## Updating the collection

Edit the `galleryCollection` array to add, remove or revise a work. Images currently use
hosted Unsplash URLs so the deployed site stays fast without storing media in the repository.
For the permanent collection, replace each `image` URL with a URL from the gallery's approved
image host. Keep the `imageAlt` text descriptive.

Do not add an unauthenticated browser upload endpoint. A curator upload tool needs an
authenticated account, private media storage and an image-processing pipeline before it can
be made public.

## Payment verification

The gallery does not treat a buyer's click as evidence of payment. The client calls:

```
GET /api/gallery/payments/<order-reference>?work=<work-id>
```

Set `GALLERY_PAYMENT_VERIFIER_URL` to a private verifier service before opening the collection
for orders. The web server looks the amount up from the work's price (a buyer cannot choose it) and
sends the service a JSON body containing `reference`, `workId`, `amountZat` and
`recipient`, and must return one of these responses:

```json
{ "status": "awaiting" }
{ "status": "verified", "confirmations": 1 }
```

The verifier must scan the gallery wallet with an incoming viewing key and match the shielded
recipient, payment memo reference and exact zatoshi amount. It must not accept a wallet address,
buyer assertion or transaction ID alone as confirmation. If the service is protected, set
`GALLERY_PAYMENT_VERIFIER_TOKEN`; the web server passes it to the verifier as a bearer token.

On the VPS, keep both variables in `/opt/sealforge/.env`; the Docker Compose web service passes
them only to the server-side Next.js process.

Never put a spending key or incoming viewing key in browser code, a public environment variable,
or this repository.
