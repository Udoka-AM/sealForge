# Trustee onboarding kit

A sealForge auction's escrow is controlled by three trustees: any two of them must sign before a refund or the seller's payout can leave it. This page is what a prospective trustee needs to decide, and then to do the job. The step-by-step commands are in the [trustee guide](site/guides.mdx#trustee); the security model is in [THREAT-MODEL.md](THREAT-MODEL.md).

## What a trustee does, and doesn't

- **Holds one of three key shares** for each auction's escrow. One share can't move funds; two can. The coordinator (the sealForge service) holds none.
- **Checks every transaction before signing it.** The trustee software decodes each refund and payout itself and refuses anything not owed: a refund to an address other than the bid's own, an amount above what the bid is owed (the published result's refund, or the whole deposit of a bid that was never revealed), a payout to anyone but the seller, a fee paid twice. A trustee signs only what its software has accepted.
- **Doesn't hold or receive funds**, choose winners, or see bidders' identities. In deposit-mode auctions trustees, like the coordinator, can see bid amounts as they arrive; in sealed-reveal mode prices stay hidden until the reveal window.
- **Is independent.** The 2-of-3 rule only protects bidders if no party controls two seats, so each trustee comes from a different organisation, and none from the organiser or sealForge's team. A sponsor or organiser may hold one seat at most.

## What it takes

| When | What | Time |
|---|---|---|
| Once | Create a long-term trustee key (`sealforge trustee identity`) and publish it somewhere you control: your website, GitHub profile or social account. On mainnet an auction can't open until all three trustees have certified one | 10 minutes |
| Before each auction | Join with the invite code, run key generation with the other two trustees (asynchronous), compare the key fingerprint with them by voice or video, write down your backup string and keep it offline, check it | 30 minutes, within a day or two of the invite |
| While bidding is open | Nothing. Optionally, `sealforge trustee check` confirms the public auction page shows your key and the escrow address you signed | |
| After close | Review and sign refund and payout batches. Refunds go out in batches over a few hours to a few days (random delays of 10 to 240 minutes per note); any two of the three trustees can sign each batch | A few minutes per batch, over about three days |
| After settlement | Keep your backup string until the auction is settled and confirmed. It is no longer needed after that | |

You need a computer running macOS or Linux for the trustee command line (recommended), or a current browser for the trustee page, and a lightwallet server you trust for refund checks (a public one is fine).

## Security practices

1. Use a computer and user account you control, kept up to date. Don't sync the trustee directory (`~/.sealforge`) to a cloud drive.
2. Keep your backup string offline: on paper, or on an encrypted drive. Never send it by chat or email, and never photograph it. With one other trustee's string it can move the escrow's funds.
3. Compare key fingerprints with the other trustees by voice or video, never only through the sealForge service.
4. Never sign under pressure. If your software refuses a batch, don't work around it: tell the other trustees and the organiser. A refusal means the service showed you something it shouldn't have.
5. Never run two trustee seats on one machine.
6. If your machine or backup may be compromised, tell the organiser and the other trustees at once. The operator can pause every refund and payout immediately while it's resolved.

## If the service disappears

Two trustees can move the funds with their backup strings alone, with no sealForge service: agree a destination by voice (for example an address that refunds the bidders), then follow [If the coordinator is gone](site/guides.mdx#trustee). It is drilled on a local test chain.

## Before a mainnet auction: the rehearsal

The three trustees run the exact auction setup once on Zcash testnet first: key generation, backups, a few test bids, refunds, the payout, and one trustee deliberately unavailable. It takes about an hour of each trustee's time spread over a day, and it is the time to ask questions.

## Invitation template

> Subject: Trustee for [auction name] on sealForge
>
> Hi [name],
>
> We're running [auction name], a sealed-bid auction paid in shielded ZEC, on [date]. Bids are held in an escrow that needs two of three independent trustees to sign before any refund or payout can leave it, and we'd like you to be one of the three, for [organisation].
>
> What it involves: a long-term trustee key you publish once; about 30 minutes to set up the escrow with the other two trustees before the auction; and a few minutes at a time to review and sign refunds and the payout over about three days after it closes. Your software checks every transaction itself and refuses anything not owed. You never hold funds, and one trustee alone can't move anything.
>
> The other trustees are [name, organisation] and [name, organisation]. Before the real auction we'd run a one-hour rehearsal on testnet together.
>
> The details are here: https://github.com/Udoka-AM/sealForge/blob/main/docs/TRUSTEES.md
>
> Would you be willing?
