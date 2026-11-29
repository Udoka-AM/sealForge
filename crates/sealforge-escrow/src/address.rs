//! Escrow viewing keys and address.
//!
//! Orchard full viewing key = `ak ‖ nk ‖ rivk`. `ak` is the FROST group key
//! (even Y). `nk` and `rivk` grant viewing power, not spending power. Both
//! come from the `sk` the trustees agree on during key generation, as ZIP 2005
//! requires ([`crate::zip2005`]): each trustee reports `nk` and `qk` when it
//! completes, and the coordinator builds the FVK with [`escrow_fvk_zip2005`]
//! once all three agree. The UFVK is stored encrypted
//! (`auctions.escrow_ufvk_enc`, `pgp_sym_encrypt` with `SF_DATA_KEY`).

use orchard::keys::{FullViewingKey, Scope};
use rand::{CryptoRng, RngCore};
use zcash_keys::{address::UnifiedAddress, keys::UnifiedFullViewingKey};
use zcash_protocol::consensus::{BlockHeight, NetworkType, NetworkUpgrade, Parameters};

/// Encoding parameters for a network. Address and key encodings depend only on
/// the network type, so activation heights are not needed here.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct EncodingParams(pub NetworkType);

impl Parameters for EncodingParams {
    fn network_type(&self) -> NetworkType {
        self.0
    }

    fn activation_height(&self, _nu: NetworkUpgrade) -> Option<BlockHeight> {
        None
    }
}

use crate::EscrowError;

/// A trusted dealer's escrow FVK: one party draws `sk` and derives the rest as
/// ZIP 2005 requires. Draft ZIP 312 allows this only with dealer key
/// generation (`sealforge escrow local-dkg`, and tests); key generation with
/// the trustees agrees on `sk` from their contributions instead
/// ([`crate::zip2005::EscrowSk::from_contributions`]). Returns `sk`, which the
/// trustees must keep: without it the escrow is not recoverable.
pub fn escrow_fvk<R: RngCore + CryptoRng>(
    ak: &[u8; 32],
    rng: &mut R,
) -> Result<(FullViewingKey, crate::zip2005::EscrowSk), EscrowError> {
    let sk = crate::zip2005::EscrowSk::random(rng);
    let fvk = escrow_fvk_zip2005(ak, &sk.view_parts())?;
    Ok((fvk, sk))
}

/// Build the escrow FVK from the group key and the trustees' ZIP 2005 view
/// parts (`nk` and `qk`, from the `sk` they agreed on). `rivk` is derived
/// from `qk`, `ak` and `nk`, so the escrow stays recoverable under the ZIP 2005
/// Recovery Protocol (see [`crate::zip2005`]).
pub fn escrow_fvk_zip2005(
    ak: &[u8; 32],
    parts: &crate::zip2005::ViewParts,
) -> Result<FullViewingKey, EscrowError> {
    FullViewingKey::from_bytes(&parts.fvk_bytes(ak)).ok_or(EscrowError::KeyDerivation)
}

/// The `nk ‖ rivk` half of an escrow FVK (64 bytes). Sealed to each trustee
/// so it can rebuild the FVK from its own copy of the group key and check the
/// escrow address before reporting ready. Viewing power only, like the FVK.
pub fn view_secret(fvk: &FullViewingKey) -> [u8; 64] {
    let bytes = fvk.to_bytes();
    let mut out = [0u8; 64];
    out.copy_from_slice(&bytes[32..]);
    out
}

/// Rebuild an escrow FVK from the group key `ak` and a [`view_secret`].
pub fn escrow_fvk_from_parts(
    ak: &[u8; 32],
    view_secret: &[u8; 64],
) -> Result<FullViewingKey, EscrowError> {
    let mut bytes = [0u8; 96];
    bytes[..32].copy_from_slice(ak);
    bytes[32..].copy_from_slice(view_secret);
    FullViewingKey::from_bytes(&bytes).ok_or(EscrowError::KeyDerivation)
}

/// The escrow Unified Address (Orchard receiver, used by the Ironwood pool).
pub fn escrow_address<P: Parameters>(
    fvk: &FullViewingKey,
    params: &P,
) -> Result<String, EscrowError> {
    let receiver = fvk.address_at(0u32, Scope::External);
    let ua = UnifiedAddress::from_receivers(Some(receiver), None, None, None, None)
        .ok_or_else(|| EscrowError::Encoding("no shielded receiver".into()))?;
    Ok(ua.encode(params))
}

/// UFVK (kept private until settlement) and UIVK (published at close so anyone
/// can audit incoming bids without seeing outgoing refunds).
pub fn escrow_view_keys<P: Parameters>(
    fvk: &FullViewingKey,
    params: &P,
) -> Result<(String, String), EscrowError> {
    let ufvk = UnifiedFullViewingKey::from_orchard_fvk(fvk.clone())
        .map_err(|e| EscrowError::Encoding(format!("{e:?}")))?;
    let ufvk_str = ufvk
        .encode(params)
        .map_err(|e| EscrowError::Encoding(format!("{e:?}")))?;
    let uivk_str = ufvk
        .to_unified_incoming_viewing_key()
        .encode(params)
        .map_err(|e| EscrowError::Encoding(format!("{e:?}")))?;
    Ok((ufvk_str, uivk_str))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{dkg, Threshold};
    use rand::rngs::OsRng;
    use zcash_protocol::consensus::NetworkType;

    #[test]
    fn the_escrow_address_rebuilds_from_the_group_key_and_view_secret() {
        let (_, pubkeys) = dkg::run_local(Threshold::default(), &mut OsRng).unwrap();
        let ak = dkg::group_key_bytes(&pubkeys).unwrap();
        let params = EncodingParams(NetworkType::Test);
        let (fvk, _) = escrow_fvk(&ak, &mut OsRng).unwrap();
        let ua = escrow_address(&fvk, &params).unwrap();

        let rebuilt = escrow_fvk_from_parts(&ak, &view_secret(&fvk)).unwrap();
        assert_eq!(escrow_address(&rebuilt, &params).unwrap(), ua);

        // Another group key with the same view secret gives a different address,
        // so a matching address proves the escrow is bound to this group key.
        let (_, other) = dkg::run_local(Threshold::default(), &mut OsRng).unwrap();
        let other_ak = dkg::group_key_bytes(&other).unwrap();
        if let Ok(fvk) = escrow_fvk_from_parts(&other_ak, &view_secret(&fvk)) {
            assert_ne!(escrow_address(&fvk, &params).unwrap(), ua);
        }
    }
}
