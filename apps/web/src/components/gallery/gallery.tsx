"use client";

import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  X,
} from "lucide-react";
import {
  AnimatePresence,
  m,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import Image from "next/image";
import QRCode from "qrcode";
import {
  type FormEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { type GalleryArtwork, galleryCollection } from "@/content/gallery-collection";
import { GALLERY_WALLET as WALLET, zecString } from "@/lib/gallery-pricing";
import "./gallery.css";

const CONTACT = "business@sealforge.auction";
const EASE = [0.22, 1, 0.36, 1] as const;

type Step = "detail" | "payment" | "details" | "received";

const zecLabel = (zec: number) => `${Number(zecString(zec))} ZEC`;
const usdLabel = (zec: number, rate: number | null) =>
  rate === null
    ? null
    : `≈ ${new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: zec * rate < 100 ? 2 : 0,
      }).format(zec * rate)}`;

function Price({
  zec,
  rate,
  size = "md",
}: {
  zec: number;
  rate: number | null;
  size?: "md" | "lg";
}) {
  const usd = usdLabel(zec, rate);
  return (
    <span className={`gx-price gx-price-${size}`}>
      <strong>{zecLabel(zec)}</strong>
      {usd && <span>{usd} USD</span>}
    </span>
  );
}

/** Splits a line into words that rise into place one after another. */
function RiseText({ children, delay = 0 }: { children: string; delay?: number }) {
  return (
    <>
      {children.split(" ").map((word, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed line of text; words never reorder
        <span className="gx-word" key={`${word}-${i}`}>
          <m.span
            initial={{ y: "110%" }}
            animate={{ y: "0%" }}
            transition={{ duration: 0.9, ease: EASE, delay: delay + i * 0.07 }}
          >
            {word}
          </m.span>{" "}
        </span>
      ))}
    </>
  );
}

export function Gallery({ usdPerZec }: { usdPerZec: number | null }) {
  const [selected, setSelected] = useState<GalleryArtwork | null>(null);
  const featured = galleryCollection.find((work) => work.featured) ?? galleryCollection[0];
  if (!featured) return null;
  const works = galleryCollection;

  return (
    <div className="gx -mx-4 -mt-8 md:-mx-8 md:-mt-12">
      <div className="gx-grain" aria-hidden="true" />
      <Hero featured={featured} rate={usdPerZec} onOpen={setSelected} />

      <div className="gx-marquee" aria-hidden="true">
        <div className="gx-marquee-track">
          {[0, 1].map((n) => (
            <span key={n}>
              {works.map((w) => (
                <span key={w.id}>
                  {w.title} <i>✦</i>{" "}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      <section id="collection" className="gx-collection" aria-labelledby="gx-collection-title">
        <header className="gx-section-head">
          <m.p
            className="gx-eyebrow"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
          >
            The collection · {String(works.length).padStart(2, "0")} works
          </m.p>
          <m.h2
            id="gx-collection-title"
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.9, ease: EASE }}
          >
            Each one printed once. <em>Open a work to read about it.</em>
          </m.h2>
        </header>
        <div className="gx-grid">
          {works.map((work, index) => (
            <Card
              key={work.id}
              work={work}
              index={index}
              rate={usdPerZec}
              onOpen={() => setSelected(work)}
            />
          ))}
        </div>
      </section>

      <section className="gx-how" aria-labelledby="gx-how-title">
        <h2 id="gx-how-title" className="gx-eyebrow">
          How buying works
        </h2>
        <ol>
          {[
            ["Choose", "Open a work and press Acquire."],
            ["Pay in ZEC", "Send the exact amount with the order memo from any Zcash wallet."],
            [
              "Send details",
              "Your delivery details go to the seller by email. The site keeps nothing.",
            ],
            ["Delivery", "The seller checks the payment in their wallet, then ships the work."],
          ].map(([title, body], i) => (
            <m.li
              key={title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, ease: EASE, delay: i * 0.08 }}
            >
              <span>{String(i + 1).padStart(2, "0")}</span>
              <strong>{title}</strong>
              <p>{body}</p>
            </m.li>
          ))}
        </ol>
        {usdPerZec !== null && (
          <p className="gx-note">
            USD amounts are an indicative conversion, refreshed every ten minutes. Prices are set
            and paid in ZEC.
          </p>
        )}
      </section>

      <footer className="gx-footer">
        <span>sealForge · The Gallery</span>
        <span>
          Questions about a work:{" "}
          <a href={`mailto:${CONTACT}`}>
            <b>{CONTACT}</b>
          </a>
        </span>
      </footer>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {selected && (
              <ArtworkDialog
                key={selected.id}
                work={selected}
                rate={usdPerZec}
                onClose={() => setSelected(null)}
              />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

function Hero({
  featured,
  rate,
  onOpen,
}: {
  featured: GalleryArtwork;
  rate: number | null;
  onOpen: (w: GalleryArtwork) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imageY = useTransform(scrollYProgress, [0, 1], ["0%", reduce ? "0%" : "18%"]);
  const imageScale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 1.12]);
  const copyY = useTransform(scrollYProgress, [0, 1], ["0%", reduce ? "0%" : "-30%"]);

  return (
    <section ref={ref} className="gx-hero" aria-labelledby="gx-title">
      <m.div className="gx-hero-copy" style={{ y: copyY }}>
        <m.p
          className="gx-eyebrow"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8 }}
        >
          sealForge · The Gallery · Volume 01
        </m.p>
        <h1 id="gx-title">
          <RiseText delay={0.15}>Light, kept</RiseText>
          <br />
          <em>
            <RiseText delay={0.4}>in the dark.</RiseText>
          </em>
        </h1>
        <m.p
          className="gx-lede"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: EASE, delay: 0.7 }}
        >
          {galleryCollection.length} original photographs. Each available once, paid privately in
          Zcash.
        </m.p>
        <m.a
          href="#collection"
          className="gx-enter"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9 }}
        >
          Enter the collection <ArrowDownRight size={17} aria-hidden="true" />
        </m.a>
      </m.div>

      <m.button
        type="button"
        className="gx-hero-art"
        onClick={() => onOpen(featured)}
        aria-label={`Open ${featured.title}`}
        initial={{ clipPath: "inset(100% 0% 0% 0%)" }}
        animate={{ clipPath: "inset(0% 0% 0% 0%)" }}
        transition={{ duration: 1.3, ease: EASE, delay: 0.2 }}
      >
        <m.span className="gx-hero-image" style={{ y: imageY, scale: imageScale }}>
          <Image
            src={featured.image}
            alt={featured.imageAlt}
            fill
            priority
            sizes="(max-width: 860px) 92vw, 46vw"
          />
        </m.span>
        <span className="gx-hero-caption">
          <span>
            <i>Featured</i>
            <strong>{featured.title}</strong>
          </span>
          <Price zec={featured.priceZec} rate={rate} />
        </span>
      </m.button>
    </section>
  );
}

function Card({
  work,
  index,
  rate,
  onOpen,
}: {
  work: GalleryArtwork;
  index: number;
  rate: number | null;
  onOpen: () => void;
}) {
  const reduce = useReducedMotion();
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const rotateX = useSpring(rx, { stiffness: 160, damping: 18 });
  const rotateY = useSpring(ry, { stiffness: 160, damping: 18 });

  const tilt = (event: MouseEvent<HTMLButtonElement>) => {
    if (reduce) return;
    const box = event.currentTarget.getBoundingClientRect();
    ry.set(((event.clientX - box.left) / box.width - 0.5) * 8);
    rx.set(-((event.clientY - box.top) / box.height - 0.5) * 8);
  };
  const reset = () => {
    rx.set(0);
    ry.set(0);
  };

  return (
    <m.button
      type="button"
      className={`gx-card gx-card-${work.aspect}`}
      onClick={onOpen}
      onMouseMove={tilt}
      onMouseLeave={reset}
      style={{ rotateX, rotateY }}
      initial={{ opacity: 0, y: 60 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, ease: EASE, delay: (index % 3) * 0.08 }}
    >
      <span className="gx-card-art">
        <m.span layoutId={`art-${work.id}`} className="gx-card-image">
          <Image src={work.image} alt={work.imageAlt} fill sizes="(max-width: 760px) 92vw, 33vw" />
        </m.span>
        <span className="gx-card-index">{String(index + 1).padStart(2, "0")}</span>
        <span className="gx-card-view">
          Read & acquire <ArrowUpRight size={15} aria-hidden="true" />
        </span>
      </span>
      <span className="gx-card-meta">
        <strong>{work.title}</strong>
        <Price zec={work.priceZec} rate={rate} />
      </span>
    </m.button>
  );
}

function Panel({ children, k }: { children: ReactNode; k: string }) {
  return (
    <m.div
      key={k}
      className="gx-panel"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -18, transition: { duration: 0.18 } }}
      transition={{ duration: 0.4, ease: EASE }}
    >
      {children}
    </m.div>
  );
}

function ArtworkDialog({
  work,
  rate,
  onClose,
}: {
  work: GalleryArtwork;
  rate: number | null;
  onClose: () => void;
}) {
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
  const usd = usdLabel(work.priceZec, rate);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const openPayment = async () => {
    setQr(
      await QRCode.toDataURL(uri, {
        width: 420,
        margin: 1,
        color: { dark: "#0a0b0d", light: "#ece8de" },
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
    <m.div
      className="gx-backdrop"
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
    >
      <section
        className="gx-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gx-dialog-title"
      >
        <button
          type="button"
          ref={closeRef}
          className="gx-close"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={19} aria-hidden="true" />
        </button>
        <m.div layoutId={`art-${work.id}`} className="gx-dialog-art">
          <Image src={work.image} alt={work.imageAlt} fill sizes="(max-width: 860px) 100vw, 55vw" />
        </m.div>

        <div className="gx-dialog-side">
          <AnimatePresence mode="wait" initial={false}>
            {step === "detail" && (
              <Panel k="detail">
                <p className="gx-eyebrow">Photograph · edition of one</p>
                <h2 id="gx-dialog-title">{work.title}</h2>
                <m.p
                  className="gx-description"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35, duration: 0.6, ease: EASE }}
                >
                  {work.description}
                </m.p>
                <Price zec={work.priceZec} rate={rate} size="lg" />
                <button type="button" className="gx-primary" onClick={() => void openPayment()}>
                  Acquire this work <ArrowUpRight size={17} aria-hidden="true" />
                </button>
                <p className="gx-fine">
                  The seller confirms your Zcash payment in their wallet before dispatch.
                </p>
              </Panel>
            )}
            {step === "payment" && (
              <Panel k="payment">
                <button type="button" className="gx-back" onClick={() => setStep("detail")}>
                  <ArrowLeft size={16} aria-hidden="true" /> About the work
                </button>
                <p className="gx-eyebrow">Payment</p>
                <h2 id="gx-dialog-title">Send {Number(amountZec)} ZEC</h2>
                <p className="gx-fine">
                  Scan or open in your wallet. Keep the memo: it's how the seller matches your
                  payment to this order.
                  {usd && ` ${usd} USD at the current indicative rate.`}
                </p>
                {qr && (
                  <Image
                    className="gx-qr"
                    src={qr}
                    alt="QR code with the Zcash address, amount and order memo"
                    width={190}
                    height={190}
                    unoptimized
                  />
                )}
                <div className="gx-address">
                  <code>
                    {WALLET.slice(0, 16)}…{WALLET.slice(-12)}
                  </code>
                  <button type="button" onClick={() => void copyAddress()}>
                    {copied ? (
                      <Check size={15} aria-hidden="true" />
                    ) : (
                      <Copy size={15} aria-hidden="true" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="gx-memo">
                  Memo <code>{memo}</code>
                </p>
                <a className="gx-link" href={uri}>
                  Open in Zcash wallet <ExternalLink size={14} aria-hidden="true" />
                </a>
                <button type="button" className="gx-primary" onClick={() => setStep("details")}>
                  I’ve sent the payment <ArrowUpRight size={16} aria-hidden="true" />
                </button>
                <p className="gx-fine">
                  This doesn't confirm the order. The seller ships once the payment shows in their
                  wallet.
                </p>
              </Panel>
            )}
            {step === "details" && (
              <Panel k="details">
                <form className="gx-form" onSubmit={(e) => void submitOrder(e)}>
                  <button type="button" className="gx-back" onClick={() => setStep("payment")}>
                    <ArrowLeft size={16} aria-hidden="true" /> Back to payment
                  </button>
                  <p className="gx-eyebrow">Delivery</p>
                  <h2 id="gx-dialog-title">Where should it go?</h2>
                  <p className="gx-fine">
                    These details go to the seller by email. They are not stored on the site.
                  </p>
                  <label className="gx-field">
                    <span>Name</span>
                    <input name="name" autoComplete="name" maxLength={120} />
                  </label>
                  <label className="gx-field">
                    <span>Email</span>
                    <input
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      maxLength={320}
                    />
                  </label>
                  <label className="gx-field">
                    <span>Delivery details</span>
                    <textarea name="delivery" required rows={4} maxLength={1500} />
                  </label>
                  <input
                    className="gx-honeypot"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                  />
                  {error && (
                    <p className="gx-error" role="alert">
                      {error}
                    </p>
                  )}
                  <button type="submit" className="gx-primary" disabled={sending}>
                    {sending ? "Sending…" : "Send my order"}{" "}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                </form>
              </Panel>
            )}
            {step === "received" && (
              <Panel k="received">
                <m.div
                  className="gx-check"
                  initial={{ scale: 0, rotate: -40 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 16 }}
                >
                  <Check size={26} aria-hidden="true" />
                </m.div>
                <p className="gx-eyebrow">Order {reference.slice(0, 8).toUpperCase()}</p>
                <h2 id="gx-dialog-title">Thank you.</h2>
                <p className="gx-description">
                  Your order for <em>{work.title}</em> has gone to the seller. They'll confirm once
                  your payment arrives, then write to the email you gave.
                </p>
                <p className="gx-fine">
                  Seller enquiries:{" "}
                  <a href={`mailto:${CONTACT}`}>
                    <b>{CONTACT}</b>
                  </a>
                </p>
                <button type="button" className="gx-primary" onClick={onClose}>
                  Back to the collection
                </button>
              </Panel>
            )}
          </AnimatePresence>
        </div>
      </section>
    </m.div>
  );
}
