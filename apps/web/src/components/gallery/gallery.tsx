"use client";

import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { type GalleryArtwork, galleryCollection } from "@/content/gallery-collection";
import { GALLERY_WALLET as WALLET, zecString } from "@/lib/gallery-pricing";

const SIGNAL = "@ghostDev.56";

type Step = "detail" | "payment" | "details" | "received";

const zecLabel = (zec: number) => `${Number(zecString(zec))} ZEC`;

export function Gallery() {
  const [selected, setSelected] = useState<GalleryArtwork | null>(null);
  const [query, setQuery] = useState("");
  const works = useMemo(
    () =>
      galleryCollection.filter((work) =>
        work.title.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [query],
  );
  const featured = galleryCollection.find((work) => work.featured) ?? galleryCollection[0];
  if (!featured) return null;
  const count = String(galleryCollection.length).padStart(2, "0");

  return (
    <div className="gallery-shell gallery-dark -mx-4 -mt-8 md:-mx-8 md:-mt-12">
      <div className="gallery-ambient gallery-ambient-one" />
      <div className="gallery-ambient gallery-ambient-two" />
      <section className="gallery-hero" aria-labelledby="gallery-title">
        <div className="gallery-masthead">
          <span>SealForge gallery</span>
          <span>Volume 01</span>
        </div>
        <div className="gallery-hero-copy">
          <p className="gallery-kicker">
            <Sparkles size={13} aria-hidden="true" /> The private collection
          </p>
          <h1 id="gallery-title">
            Art, held
            <br />
            <em>closer.</em>
          </h1>
          <p className="gallery-hero-lede">
            {galleryCollection.length} photographs, each available once, for 1 ZEC.
          </p>
          <a href="#collection" className="gallery-discover">
            Enter the collection <ArrowDownRight size={17} aria-hidden="true" />
          </a>
        </div>
        <button
          className="gallery-hero-work"
          type="button"
          onClick={() => setSelected(featured)}
          aria-label={`View work ${featured.title}`}
        >
          <Image
            src={featured.image}
            alt={featured.imageAlt}
            fill
            priority
            sizes="(max-width: 760px) 92vw, 49vw"
            className="gallery-art-image"
          />
          <span className="gallery-hero-work-caption">
            <span>Featured work</span>
            <strong>{featured.title}</strong>
            <i>{zecLabel(featured.priceZec)}</i>
          </span>
          <span className="gallery-hero-work-action" aria-hidden="true">
            <ArrowUpRight size={18} />
          </span>
        </button>
        <div className="gallery-hero-footer" aria-hidden="true">
          <span>Photographs</span>
          <span>01 — {count}</span>
        </div>
      </section>

      <section id="collection" className="gallery-collection" aria-labelledby="collection-title">
        <header className="gallery-section-head">
          <div>
            <p className="gallery-kicker">
              Available now · {String(works.length).padStart(2, "0")} works
            </p>
            <h2 id="collection-title">
              A collection with
              <br />
              <em>room to breathe.</em>
            </h2>
          </div>
          <p>Select a work, pay discreetly in Zcash, and the seller prepares it for you.</p>
        </header>
        <div className="gallery-collection-toolbar">
          <label className="gallery-search">
            <Search size={15} aria-hidden="true" />
            <span className="sr-only">Search the collection</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a work"
              type="search"
            />
          </label>
        </div>
        <div className="gallery-grid">
          {works.map((work, index) => (
            <button
              key={work.id}
              type="button"
              className={`gallery-card gallery-card-${work.aspect} ${index === 0 ? "gallery-card-first" : ""}`}
              onClick={() => setSelected(work)}
            >
              <span className="gallery-card-art">
                <Image
                  src={work.image}
                  alt={work.imageAlt}
                  fill
                  sizes="(max-width: 760px) 92vw, 45vw"
                  className="gallery-art-image"
                />
                <span className="gallery-card-veil" />
                <span className="gallery-card-action">
                  View work <ArrowUpRight size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="gallery-card-meta">
                <span>
                  <strong>{work.title}</strong>
                </span>
                <span className="gallery-card-price">
                  <strong>{zecLabel(work.priceZec)}</strong>
                </span>
              </span>
            </button>
          ))}
        </div>
        {works.length === 0 && (
          <p className="gallery-empty">No work matches that search. Try another title.</p>
        )}
      </section>

      <section className="gallery-assurance" aria-label="How collection orders work">
        <span className="gallery-assurance-mark">S</span>
        <div>
          <p className="gallery-kicker">Private payment · considered transit</p>
          <h2>
            One work.
            <br />
            One considered journey.
          </h2>
        </div>
        <p>
          You pay in Zcash and send your delivery details. The seller confirms your payment in their
          wallet, then prepares the work and stays reachable on Signal.
        </p>
      </section>

      <footer className="gallery-footer">
        <span>SealForge × The Gallery</span>
        <span>
          For questions about a work, message the seller on Signal: <b>{SIGNAL}</b>
        </span>
      </footer>
      {selected && <ArtworkDialog work={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function ArtworkDialog({ work, onClose }: { work: GalleryArtwork; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState<Step>("detail");
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reference = useRef(crypto.randomUUID()).current;
  const amountZec = zecString(work.priceZec);
  const memo = `SF Gallery ${reference}`;
  const uri = `zcash:${WALLET}?amount=${amountZec}&memo=${encodeURIComponent(memo)}`;

  useEffect(() => closeRef.current?.focus(), []);

  const openPayment = async () => {
    setQr(
      await QRCode.toDataURL(uri, {
        width: 420,
        margin: 1,
        color: { dark: "#0a0b0d", light: "#e9e7df" },
      }),
    );
    setStep("payment");
  };

  const copyAddress = async () => {
    await navigator.clipboard.writeText(WALLET);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSending(true);
    setError(null);
    try {
      const response = await fetch("/api/gallery/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference,
          workId: work.id,
          name: form.get("name"),
          email: form.get("email"),
          delivery: form.get("delivery"),
          website: form.get("website"),
        }),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        setError(result.error ?? "We couldn't send your order. Please try again.");
        return;
      }
      setStep("received");
    } catch {
      setError("We couldn't send your order. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="gallery-dialog-backdrop" role="presentation">
      <section
        className="gallery-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
      >
        <button
          type="button"
          ref={closeRef}
          className="gallery-dialog-close"
          onClick={onClose}
          aria-label="Close artwork details"
        >
          <X size={19} aria-hidden="true" />
        </button>
        {step === "detail" && (
          <div className="gallery-detail">
            <div className="gallery-detail-image">
              <Image
                src={work.image}
                alt={work.imageAlt}
                fill
                sizes="(max-width: 760px) 100vw, 55vw"
                className="gallery-art-image"
              />
            </div>
            <div className="gallery-detail-copy">
              <p className="gallery-kicker">Photograph</p>
              <h2 id="dialog-title">{work.title}</h2>
              <div className="gallery-detail-price">
                <strong>{zecLabel(work.priceZec)}</strong>
              </div>
              <button
                type="button"
                className="gallery-primary-button"
                onClick={() => void openPayment()}
              >
                Acquire this work <ArrowUpRight size={17} aria-hidden="true" />
              </button>
              <p className="gallery-secure">
                <ShieldCheck size={15} aria-hidden="true" /> The seller confirms your Zcash payment
                before dispatch.
              </p>
            </div>
          </div>
        )}
        {step === "payment" && (
          <div className="gallery-payment">
            <button type="button" className="gallery-back" onClick={() => setStep("detail")}>
              <ArrowLeft size={16} aria-hidden="true" /> Work details
            </button>
            <p className="gallery-kicker">Private payment</p>
            <h2 id="dialog-title">A quiet exchange.</h2>
            <p>
              Send the exact amount to the gallery wallet. Keep the order reference in the memo so
              the seller can match your payment.
            </p>
            {qr && (
              <Image
                className="gallery-qr"
                src={qr}
                alt="QR code containing the Zcash address, amount, and order reference"
                width={210}
                height={210}
                unoptimized
              />
            )}
            <div className="gallery-pay-amount">
              <strong>{amountZec} ZEC</strong>
            </div>
            <div className="gallery-address">
              <code>
                {WALLET.slice(0, 18)}…{WALLET.slice(-14)}
              </code>
              <button type="button" onClick={() => void copyAddress()}>
                {copied ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Copy size={16} aria-hidden="true" />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="gallery-reference">
              Memo <code>{memo}</code>
            </p>
            <a className="gallery-wallet-link" href={uri}>
              Open in Zcash wallet <ExternalLink size={14} aria-hidden="true" />
            </a>
            <button type="button" className="gallery-paid" onClick={() => setStep("details")}>
              I’ve sent the payment <ArrowUpRight size={16} aria-hidden="true" />
            </button>
            <p className="gallery-payment-note">
              This does not approve an order. The seller ships once your payment shows in their
              wallet.
            </p>
          </div>
        )}
        {step === "details" && (
          <form
            className="gallery-payment gallery-order-form"
            onSubmit={(e) => void submitOrder(e)}
          >
            <button type="button" className="gallery-back" onClick={() => setStep("payment")}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to payment
            </button>
            <p className="gallery-kicker">Delivery</p>
            <h2 id="dialog-title">Where should it go?</h2>
            <p>
              The seller receives these details with your order. They are not stored on the site.
            </p>
            <label className="gallery-field">
              <span>Name</span>
              <input name="name" autoComplete="name" maxLength={120} />
            </label>
            <label className="gallery-field">
              <span>Email</span>
              <input name="email" type="email" required autoComplete="email" maxLength={320} />
            </label>
            <label className="gallery-field">
              <span>Delivery details</span>
              <textarea name="delivery" required rows={4} maxLength={1500} />
            </label>
            <input
              className="gallery-honeypot"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
            />
            {error && (
              <p className="gallery-form-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="gallery-paid" disabled={sending}>
              {sending ? "Sending…" : "Send my order"} <ArrowUpRight size={16} aria-hidden="true" />
            </button>
          </form>
        )}
        {step === "received" && (
          <div className="gallery-order-success">
            <div className="gallery-order-check">
              <Check size={27} aria-hidden="true" />
            </div>
            <p className="gallery-kicker">Order received · {reference.slice(0, 8).toUpperCase()}</p>
            <h2 id="dialog-title">Thank you.</h2>
            <p className="gallery-order-lead">
              Your order for work <em>{work.title}</em> has been sent to the seller.
            </p>
            <p className="gallery-order-body">
              The seller will confirm once your payment arrives in their wallet, then contact you at
              the email you gave. Keep the order reference above.
            </p>
            <div className="gallery-contact">
              <span>Seller enquiries</span>
              <strong>Signal {SIGNAL}</strong>
            </div>
            <button type="button" className="gallery-primary-button" onClick={onClose}>
              Return to the collection
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
