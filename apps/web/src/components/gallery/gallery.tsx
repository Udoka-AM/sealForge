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
  TimerReset,
  X,
} from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { type GalleryArtwork, galleryCollection } from "@/content/gallery-collection";
import { USD_PER_ZEC, GALLERY_WALLET as WALLET, zatoshiFor, zecFor } from "@/lib/gallery-pricing";

const SIGNAL = "@ghostDev.56";

type Step = "detail" | "payment" | "awaiting" | "confirmed";
type PaymentState = "idle" | "checking" | "awaiting" | "unavailable" | "verified";

const money = (amount: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);

export function Gallery() {
  const [selected, setSelected] = useState<GalleryArtwork | null>(null);
  const [filter, setFilter] = useState<"All" | GalleryArtwork["category"]>("All");
  const [query, setQuery] = useState("");
  const works = useMemo(
    () =>
      galleryCollection.filter((work) => {
        const matchesFilter = filter === "All" || work.category === filter;
        const haystack = `${work.title} ${work.artist} ${work.medium}`.toLowerCase();
        return matchesFilter && haystack.includes(query.trim().toLowerCase());
      }),
    [filter, query],
  );
  const featured = galleryCollection.find((work) => work.featured) ?? galleryCollection[0];
  if (!featured) return null;

  return (
    <div className="gallery-shell gallery-dark -mx-4 -mt-8 md:-mx-8 md:-mt-12">
      <div className="gallery-ambient gallery-ambient-one" />
      <div className="gallery-ambient gallery-ambient-two" />
      <section className="gallery-hero" aria-labelledby="gallery-title">
        <div className="gallery-masthead">
          <span>SealForge gallery</span>
          <span>Volume 01 · Lagos / Everywhere</span>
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
            Five original works and editions selected for the spaces people make their own.
          </p>
          <a href="#collection" className="gallery-discover">
            Enter the collection <ArrowDownRight size={17} aria-hidden="true" />
          </a>
        </div>
        <button
          className="gallery-hero-work"
          type="button"
          onClick={() => setSelected(featured)}
          aria-label={`View ${featured.title} by ${featured.artist}`}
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
            <i>
              {featured.artist} · {featured.year}
            </i>
          </span>
          <span className="gallery-hero-work-action" aria-hidden="true">
            <ArrowUpRight size={18} />
          </span>
        </button>
        <div className="gallery-hero-footer" aria-hidden="true">
          <span>Originals &amp; editions</span>
          <span>01 — 05</span>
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
          <p>
            Ownership is simple: select a work, pay discreetly in Zcash, and we prepare its journey.
          </p>
        </header>
        <div className="gallery-collection-toolbar">
          <fieldset className="gallery-tabs" aria-label="Filter collection">
            {(["All", "Painting", "Photography"] as const).map((category) => (
              <button
                type="button"
                key={category}
                onClick={() => setFilter(category)}
                aria-pressed={filter === category}
              >
                {category}
              </button>
            ))}
          </fieldset>
          <label className="gallery-search">
            <Search size={15} aria-hidden="true" />
            <span className="sr-only">Search the collection</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find an artist or work"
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
                  <small>
                    {work.artist} · {work.year}
                  </small>
                </span>
                <span className="gallery-card-price">
                  <strong>{money(work.usd)}</strong>
                  <small>{zecFor(work.usd)} ZEC</small>
                </span>
              </span>
            </button>
          ))}
        </div>
        {works.length === 0 && (
          <p className="gallery-empty">
            No work matches that search. Try an artist name or clear the filter.
          </p>
        )}
        <p className="gallery-rate-note">
          ZEC estimates use a reference rate of ${USD_PER_ZEC.toFixed(2)}. The exact ZEC amount is
          fixed when you open a work.
        </p>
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
          SealForge verifies the Zcash payment before a work is released. The seller prepares it
          with care and remains reachable on Signal.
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
  const [paymentState, setPaymentState] = useState<PaymentState>("idle");
  const reference = useRef(crypto.randomUUID()).current;
  const amountZec = zecFor(work.usd);
  const uri = `zcash:${WALLET}?amount=${amountZec}&memo=${encodeURIComponent(`SF Gallery ${reference}`)}`;

  useEffect(() => closeRef.current?.focus(), []);

  useEffect(() => {
    if (step !== "awaiting") return;
    let live = true;
    const verify = async () => {
      if (!live) return;
      setPaymentState("checking");
      try {
        const response = await fetch(
          `/api/gallery/payments/${reference}?work=${encodeURIComponent(work.id)}`,
          { cache: "no-store" },
        );
        const result = (await response.json()) as { status?: string; configured?: boolean };
        if (!live) return;
        if (result.status === "verified") {
          setPaymentState("verified");
          setStep("confirmed");
          return;
        }
        setPaymentState(result.configured === false ? "unavailable" : "awaiting");
      } catch {
        if (live) setPaymentState("awaiting");
      }
    };
    void verify();
    const interval = window.setInterval(() => void verify(), 20_000);
    return () => {
      live = false;
      window.clearInterval(interval);
    };
  }, [work.id, reference, step]);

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
              <p className="gallery-kicker">
                {work.edition} · {work.year}
              </p>
              <h2 id="dialog-title">{work.title}</h2>
              <p className="gallery-detail-artist">{work.artist}</p>
              <p className="gallery-detail-medium">
                {work.medium}
                <br />
                Ships worldwide from the gallery.
              </p>
              <p className="gallery-detail-story">{work.story}</p>
              <div className="gallery-detail-price">
                <strong>{money(work.usd)}</strong>
                <span>{amountZec} ZEC</span>
              </div>
              <button
                type="button"
                className="gallery-primary-button"
                onClick={() => void openPayment()}
              >
                Acquire this work <ArrowUpRight size={17} aria-hidden="true" />
              </button>
              <p className="gallery-secure">
                <ShieldCheck size={15} aria-hidden="true" /> Zcash payment is checked on-chain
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
              the payment can be verified.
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
              <span>{money(work.usd)} USD reference</span>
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
              Order reference <code>{reference}</code>
            </p>
            <a className="gallery-wallet-link" href={uri}>
              Open in Zcash wallet <ExternalLink size={14} aria-hidden="true" />
            </a>
            <button type="button" className="gallery-paid" onClick={() => setStep("awaiting")}>
              I’ve sent the payment <ArrowUpRight size={16} aria-hidden="true" />
            </button>
            <p className="gallery-payment-note">
              This does not approve an order. SealForge proceeds only after the payment is confirmed
              on-chain.
            </p>
          </div>
        )}
        {step === "awaiting" && (
          <div className="gallery-awaiting">
            <span className="gallery-verification-orbit" aria-hidden="true">
              <TimerReset size={25} />
            </span>
            <p className="gallery-kicker">Payment verification</p>
            <h2 id="dialog-title">Looking for your payment.</h2>
            <p>
              SealForge is checking the Zcash chain for the exact amount and order reference. This
              page cannot approve a payment itself.
            </p>
            <div className="gallery-verification-status" aria-live="polite">
              <span className={`gallery-status-dot gallery-status-${paymentState}`} />
              {paymentState === "unavailable"
                ? "Verification service is being configured. Your order cannot be approved yet."
                : "Awaiting an on-chain confirmation"}
            </div>
            <button
              type="button"
              className="gallery-back gallery-back-centered"
              onClick={() => setStep("payment")}
            >
              <ArrowLeft size={16} aria-hidden="true" /> Back to payment
            </button>
          </div>
        )}
        {step === "confirmed" && (
          <div className="gallery-order-success">
            <div className="gallery-order-check">
              <Check size={27} aria-hidden="true" />
            </div>
            <p className="gallery-kicker">
              Payment confirmed · order {reference.slice(0, 8).toUpperCase()}
            </p>
            <h2 id="dialog-title">Your work is being prepared.</h2>
            <p className="gallery-order-lead">
              <em>{work.title}</em> is now being prepared for transit.
            </p>
            <p className="gallery-order-body">
              SealForge will ensure the package gets to you. For delivery details or questions about
              the work, contact the seller on Signal.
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
