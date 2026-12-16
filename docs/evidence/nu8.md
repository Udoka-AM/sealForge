# NU8 on testnet

NU8 activated on testnet at block 4,726,000 on 2026-12-11. It activates on mainnet at block 3,685,000. Its consensus branch ID is `0x42E13092`. librustzcash still builds version 6 transactions under NU8; only the branch ID they commit to changes.

## Before the upgrade: refused

With `zcash_protocol` 0.11.0 (main at `0c44c83`), a transaction built for a height past activation carries NU7's branch ID. On 2026-12-16 the test wallet (`dev_wallet`, built from `0c44c83`) sent 10,000 zatoshis to its own address on testnet through `testnet.zec.rocks`. The node refused it:

```
broadcast failed (-25): failed to validate tx: WtxId("private"), error: transaction did not pass consensus validation: transaction uses an incorrect consensus branch id
```

Nothing was spent. The escrow wallet, the browser wallet and the CLI build their transactions with the same libraries, so from 2026-12-11 every refund, payout, consolidation and browser bid on testnet was refused the same way. No testnet auction tried to settle in that time: the coordinator's log shows no broadcast attempts after 2026-12-10.

## After the upgrade

AFTER_UPGRADE
