"use client";

import { ArrowDownRight, ArrowLeft, ArrowRight, Check, Copy, ExternalLink, Search, ShieldCheck, X } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/button";

const WALLET = "u1zkk5sdqd2jxpfcwqdrvczz6cwsmx482jcch9nkarrssg4jjz9qpr9y5m5w4gn4ejhukneju97knu9hh43yddk7afd9rrv2gxkml7nfnu2mmqtr6dmfmqaqrs0xc7qlh0a04k69wug07tm7j9u7ngapgfglxjphvn256klrq6mq9nxzv0";
const SIGNAL = "@ghostDev.56";
const USD_PER_ZEC = 844.26;
type Artwork = { id: number; title: string; artist: string; medium: string; usd: number; kind: string; edition: string };
const works: Artwork[] = [
  { id: 1, title: "The quiet between", artist: "Mara Osei", medium: "Oil and graphite on linen", usd: 2800, kind: "painting", edition: "Unique work · 2024" },
  { id: 2, title: "Salt light, Lagos", artist: "Tunde Akinola", medium: "Archival pigment print", usd: 1250, kind: "photo", edition: "Edition of 8 · 2025" },
  { id: 3, title: "Soft geometry no. 6", artist: "Ife Okafor", medium: "Acrylic and sand on canvas", usd: 3400, kind: "abstract", edition: "Unique work · 2023" },
  { id: 4, title: "After the rain", artist: "Nneka Eze", medium: "Silver gelatin photograph", usd: 980, kind: "photo2", edition: "Edition of 12 · 2024" },
  { id: 5, title: "Held in blue", artist: "Mara Osei", medium: "Oil on cotton canvas", usd: 2200, kind: "blue", edition: "Unique work · 2025" },
  { id: 6, title: "A room for air", artist: "Kola Adebayo", medium: "C-type photographic print", usd: 1600, kind: "photo3", edition: "Edition of 6 · 2025" },
];
const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const zec = (n: number) => (n / USD_PER_ZEC).toFixed(4);

export function Gallery() {
  const [selected, setSelected] = useState<Artwork | null>(null);
  const [category, setCategory] = useState("All works");
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => works.filter((w) => (category === "All works" || (category === "Photography" ? w.kind.startsWith("photo") : !w.kind.startsWith("photo"))) && `${w.title} ${w.artist}`.toLowerCase().includes(query.toLowerCase())), [category, query]);
  return <div className="gallery-shell -mx-4 -mt-8 md:-mx-8 md:-mt-12">
    <div className="gallery-topline"><span>SEALFORGE PRESENTS</span><span>AN OPEN COLLECTION <i>·</i> VOL. 01</span></div>
    <section className="gallery-hero" aria-labelledby="gallery-title">
      <div className="gallery-hero-copy"><div className="gallery-kicker"><span className="gallery-seal">S</span> A private collection, shared</div>
        <h1 id="gallery-title">Art that<br/><em>stays with you.</em></h1>
        <p>Original works and considered editions from artists shaping how we see the world.</p>
        <a href="#collection" className="gallery-discover">Discover the collection <ArrowDownRight size={16}/></a>
      </div>
      <div className="gallery-hero-art"><ArtworkImage kind="painting" label="Featured work, The quiet between"/><div className="gallery-feature-note"><span>01 / 06</span><span>THE QUIET BETWEEN<br/><small>MARA OSEI · 2024</small></span></div><div className="gallery-hero-index">FEATURED WORK</div></div>
      <div className="gallery-hero-caption"><span>Independent artists. Thoughtful ownership.</span><span>Scroll to explore&nbsp; ↓</span></div>
    </section>
    <section id="collection" className="gallery-collection">
      <div className="gallery-section-head"><div><p className="gallery-kicker">THE COLLECTION <span className="gallery-count">0{filtered.length}</span></p><h2>Selected works</h2></div><p className="gallery-intro">A small collection, chosen with care.<br/>Each piece is ready for a new home.</p></div>
      <p className="gallery-rate-note">ZEC equivalents use a temporary reference rate of $844.26 per ZEC (Dec 1, 2026). Confirm the current amount with the seller before sending.</p>
      <div className="gallery-controls"><fieldset className="gallery-tabs" aria-label="Filter works">{["All works", "Painting", "Photography"].map((x) => <button type="button" key={x} onClick={() => setCategory(x)} aria-pressed={category === x}>{x}</button>)}</fieldset><label className="gallery-search"><span className="sr-only">Search artists and works</span><Search size={14}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a work or artist"/></label></div>
      <div className="gallery-grid">{filtered.map((work, i) => <button type="button" className={`gallery-card ${i === 0 ? "gallery-card-feature" : ""}`} key={work.id} onClick={() => setSelected(work)} aria-label={`View ${work.title} by ${work.artist}`}><div className="gallery-card-image"><ArtworkImage kind={work.kind} label={work.title}/><span className="gallery-card-open"><ArrowRight size={18}/></span></div><div className="gallery-card-meta"><div><h3>{work.title}</h3><p>{work.artist} <span>·</span> {work.medium}</p></div><div className="gallery-card-price"><strong>{money(work.usd)}</strong><span>{zec(work.usd)} ZEC</span></div></div><div className="gallery-card-edition">{work.edition}<span>VIEW WORK ↗</span></div></button>)}</div>
      {filtered.length === 0 && <p className="gallery-empty">No works found. Try another artist or title.</p>}
    </section>
    <section className="gallery-note"><div className="gallery-note-mark">S</div><div><p className="gallery-kicker">A MORE CONSIDERED EXCHANGE</p><h2>Good art deserves<br/>a thoughtful journey.</h2><p>From the artist’s studio to your space, every order is handled with care. Your payment is sent directly in Zcash.</p></div><div className="gallery-note-aside"><span>001 — 006</span><span>THE SEALFORGE COLLECTION<br/>LAGOS · EVERYWHERE</span></div></section>
    <footer className="gallery-footer"><span>SEALFORGE <i>×</i> THE GALLERY</span><span>For questions about a work, contact the seller on Signal: <b>{SIGNAL}</b></span></footer>
    {selected && <ArtworkDialog work={selected} onClose={() => setSelected(null)}/>}
  </div>;
}

function ArtworkImage({ kind, label }: { kind: string; label: string }) {
  return <div className={`artwork-image art-${kind}`} role="img" aria-label={label}>
    {kind === "painting" && <svg viewBox="0 0 700 740" aria-hidden="true"><defs><linearGradient id="p-bg" x2=".8" y2="1"><stop stopColor="#b9a78c"/><stop offset="1" stopColor="#615747"/></linearGradient><linearGradient id="p-cloth" x2="1" y2="1"><stop stopColor="#d4c2a0"/><stop offset="1" stopColor="#8c7659"/></linearGradient><filter id="grain"><feTurbulence baseFrequency=".7" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values=".12 0 0 0 .7 .12 0 0 0 .6 .12 0 0 0 .4 0 0 0 .13 0"/></filter></defs><rect width="700" height="740" fill="url(#p-bg)"/><path fill="#3d4741" d="M0 470Q210 360 405 460T700 405V740H0Z"/><path fill="#c9b49a" d="M121 640Q159 446 330 397Q470 432 514 640Z"/><path fill="url(#p-cloth)" d="M180 520Q228 430 320 421Q420 429 455 535L422 740H178Z"/><path fill="#3e493f" d="M234 480Q300 410 373 460L412 529Q343 556 258 526Z"/><ellipse cx="321" cy="332" rx="83" ry="112" fill="#6f4d3c"/><path fill="#211f1b" d="M238 333Q235 202 331 216Q413 233 404 343Q378 285 323 278Q285 288 238 333Z"/><path d="M84 87Q250 44 431 77M55 119Q270 84 515 108" fill="none" stroke="#ebd9bb" strokeOpacity=".25" strokeWidth="2"/><rect width="700" height="740" filter="url(#grain)" opacity=".32"/></svg>}
    {kind === "photo" && <svg viewBox="0 0 700 600" aria-hidden="true"><defs><linearGradient id="sea" y2="1"><stop stopColor="#d9aa6f"/><stop offset=".46" stopColor="#cc805a"/><stop offset=".47" stopColor="#384d50"/><stop offset="1" stopColor="#152d36"/></linearGradient></defs><rect width="700" height="600" fill="url(#sea)"/><circle cx="504" cy="189" r="67" fill="#f5dca8" opacity=".83"/><path d="M0 349Q136 322 280 350T700 335V386Q528 418 360 380T0 412Z" fill="#d9bd8a" opacity=".62"/><path d="M0 436Q178 392 331 438T700 425V600H0Z" fill="#142c35"/><path d="M61 0V600M240 0V600M485 0V600" stroke="#ffdfa9" strokeOpacity=".08"/></svg>}
    {kind === "abstract" && <svg viewBox="0 0 700 600" aria-hidden="true"><rect width="700" height="600" fill="#d4cbb6"/><circle cx="360" cy="287" r="185" fill="#b14e37"/><circle cx="360" cy="287" r="126" fill="#d29157"/><circle cx="360" cy="287" r="69" fill="#273b3a"/><path d="M0 420Q153 319 270 439T700 400V600H0Z" fill="#415354"/><path d="M0 95H700M0 116H700" stroke="#31403c" strokeOpacity=".5"/></svg>}
    {kind === "photo2" && <svg viewBox="0 0 700 600" aria-hidden="true"><defs><linearGradient id="rain" y2="1"><stop stopColor="#8b9a92"/><stop offset="1" stopColor="#303e3b"/></linearGradient></defs><rect width="700" height="600" fill="url(#rain)"/><path d="M0 379L169 198l139 180 99-122 293 231v113H0Z" fill="#303a35"/><path d="M0 442Q132 393 273 433T700 421V600H0Z" fill="#182825"/><path d="M78 80V420M172 38V419M554 25V414" stroke="#d8d8c4" strokeOpacity=".24" strokeWidth="12"/><circle cx="458" cy="136" r="48" fill="#d4d2bd" opacity=".72"/></svg>}
    {kind === "blue" && <svg viewBox="0 0 700 600" aria-hidden="true"><rect width="700" height="600" fill="#c2b4a0"/><path d="M96 0H600V600H96Z" fill="#263c50"/><path d="M191 53H504V600H191Z" fill="#d5c2a0"/><path d="M267 0H700V367H267Z" fill="#315269"/><path d="M0 450Q151 371 293 466T700 397V600H0Z" fill="#a66c53"/><circle cx="398" cy="270" r="92" fill="#ceb894" opacity=".9"/></svg>}
    {kind === "photo3" && <svg viewBox="0 0 700 600" aria-hidden="true"><rect width="700" height="600" fill="#a9a18f"/><path d="M0 0H222V600H0Z" fill="#534c41"/><path d="M259 0H700V600H259Z" fill="#d0c7b4"/><path d="M314 0V414Q405 371 504 418V0" fill="#72786a"/><path d="M268 450Q407 372 700 460V600H268Z" fill="#4d5c51"/><circle cx="512" cy="178" r="69" fill="#e3dcc8"/></svg>}
  </div>;
}

function ArtworkDialog({ work, onClose }: { work: Artwork; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState<"detail" | "shipping" | "payment" | "order">("detail");
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState("");
  const [ship, setShip] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const amount = zec(work.usd);
  const uri = `zcash:${WALLET}?amount=${amount}&memo=${encodeURIComponent(`Gallery order: ${work.title}`)}`;
  useEffect(() => closeRef.current?.focus(), []);
  const beginPayment = async () => { setQr(await QRCode.toDataURL(uri, { width: 240, margin: 2, color: { dark: "#20231f", light: "#f4f0e7" } })); setStep("payment"); };
  const copyAddress = async () => { await navigator.clipboard.writeText(WALLET); setCopied(true); setTimeout(() => setCopied(false), 1800); };
  return <div className="gallery-dialog-backdrop"><section className="gallery-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}><button type="button" ref={closeRef} className="gallery-dialog-close" onClick={onClose} aria-label="Close"><X size={18}/></button>
    {step === "detail" && <div className="gallery-detail"><div className="gallery-detail-image"><ArtworkImage kind={work.kind} label={work.title}/></div><div className="gallery-detail-copy"><p className="gallery-kicker">{work.edition}</p><h2 id="dialog-title">{work.title}</h2><p className="gallery-detail-artist">By {work.artist}</p><p className="gallery-detail-medium">{work.medium}<br/>Unframed · Ships worldwide</p><p className="gallery-detail-story">A study in stillness and the moments that ask us to look a little longer. Selected by the SealForge curatorial team for its quiet, enduring presence.</p><div className="gallery-detail-price"><strong>{money(work.usd)}</strong><span>≈ {amount} ZEC</span></div><Button size="lg" className="w-full" onClick={() => setStep("shipping")}>Acquire this work <ArrowRight size={17}/></Button><p className="gallery-secure"><ShieldCheck size={14}/> Private Zcash payment · one-of-a-kind artwork</p></div></div>}
    {step === "shipping" && <div className="gallery-checkout"><button type="button" className="gallery-back" onClick={() => setStep("detail")}><ArrowLeft size={15}/> Work details</button><p className="gallery-kicker">YOUR ACQUISITION · 01 / 02</p><h2 id="dialog-title">Where should it go?</h2><p className="gallery-checkout-intro">We’ll share these details with the seller to arrange delivery.</p><form onSubmit={(e) => { e.preventDefault(); void beginPayment(); }}><label>Your name<input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name"/></label><label>Delivery address<textarea required rows={3} value={ship} onChange={(e) => setShip(e.target.value)} autoComplete="street-address"/></label><div className="gallery-order-line"><span>{work.title} · {work.artist}</span><strong>{money(work.usd)} <small>· {amount} ZEC</small></strong></div><Button size="lg" className="w-full" type="submit">Continue to payment <ArrowRight size={17}/></Button><p className="gallery-secure"><ShieldCheck size={14}/> Address is used only to coordinate this order.</p></form></div>}
    {step === "payment" && <div className="gallery-payment"><button type="button" className="gallery-back" onClick={() => setStep("shipping")}><ArrowLeft size={15}/> Delivery details</button><p className="gallery-kicker">YOUR ACQUISITION · 02 / 02</p><h2 id="dialog-title">Complete your order</h2><p>Send the exact amount below to the gallery’s Zcash address.</p>{qr && <Image className="gallery-qr" src={qr} alt="QR code for the Zcash payment" width={196} height={196} unoptimized/>}<div className="gallery-pay-amount"><strong>{amount} ZEC</strong><span>{money(work.usd)} USD · indicative conversion</span></div><div className="gallery-address"><code>{WALLET.slice(0, 20)}…{WALLET.slice(-14)}</code><button type="button" onClick={() => void copyAddress()} aria-label="Copy Zcash address">{copied ? <Check size={16}/> : <Copy size={16}/>}{copied ? "Copied" : "Copy"}</button></div><a className="gallery-wallet-link" href={uri}>Open in Zcash wallet <ExternalLink size={14}/></a><button type="button" className="gallery-paid" onClick={() => setStep("order")}>I’ve sent the payment <ArrowRight size={16}/></button><p className="gallery-payment-note">Payment is not confirmed by this page. We’ll verify receipt before dispatching the artwork.</p></div>}
    {step === "order" && <div className="gallery-order-success"><div className="gallery-order-check"><Check size={28}/></div><p className="gallery-kicker">ORDER SF-{String(work.id).padStart(3, "0")}</p><h2 id="dialog-title">A beautiful choice.</h2><p className="gallery-order-lead">We’re preparing <em>{work.title}</em> for transit.</p><p className="gallery-order-body">SealForge will coordinate the package’s journey to you and share delivery updates. We’ll confirm payment before the artwork leaves the studio.</p><div className="gallery-contact"><span>Questions about your artwork?</span><div>Message the seller on Signal <b>{SIGNAL}</b></div></div><p className="gallery-order-name">{name} · Delivery details received</p><Button size="lg" className="w-full" onClick={onClose}>Return to the collection</Button></div>}
  </section></div>;
}
