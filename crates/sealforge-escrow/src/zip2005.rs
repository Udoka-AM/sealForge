//! Escrow key components under ZIP 2005 (Ironwood Quantum Recoverability).
//!
//! FROST key generation gives the trustees the Spend validating key `ak` and
//! a share each of its secret. The rest of the escrow's Orchard key tree
//! comes from a 32-byte value `sk` that the trustees agree on privately, as
//! [ZIP 2005 § Usage with FROST] requires:
//!
//! ```text
//! nk   = ToBase(PRF^expand_sk([0x07]))
//! qsk  = truncate_32(PRF^expand_sk([0x0C]))
//! qk   = BLAKE3.derive_key("Zcash ZIP 2005 qk-derivation v1", qsk)
//! rivk = ToScalar(PRF^expand_qk([0x0D] ‖ I2LEOSP_256(ak) ‖ I2LEOSP_256(nk)))
//! ```
//!
//! `qsk` is what the ZIP 2005 Recovery Protocol needs, alongside a signature
//! under `ak`, if the current Orchard spend path is ever disabled. `sk` gives
//! `qsk`, so each trustee keeps `sk` as carefully as its signing share. The
//! coordinator only needs `nk` and `qk` to build the viewing key, and never
//! sees `sk` or `qsk`.
//!
//! The trustees agree on `sk` with the contributory method of draft ZIP 312
//! ("Contributory Generation of sk", zcash/zips#895 at `4a58cbdd`): each
//! trustee draws a 32-byte contribution and sends it, sealed, to the others;
//! `sk` is the hash of all contributions in identifier order; and each
//! trustee publishes a commitment to `sk` so all can check they agree
//! without revealing it.
//!
//! [ZIP 2005 § Usage with FROST]: https://zips.z.cash/zip-2005#usage-with-frost

use std::collections::BTreeMap;

use pasta_curves::{
    group::ff::{FromUniformBytes, PrimeField},
    pallas,
};
use rand::{CryptoRng, RngCore};
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::EscrowError;

/// Length of one trustee's contribution to `sk`, and of `sk` itself.
pub const CONTRIBUTION_LEN: usize = 32;

/// `H_sk` personalization, draft ZIP 312.
const SK_PERSONAL: &[u8; 16] = b"ZcashFROST_sk_v1";
/// `H_commit` personalization, draft ZIP 312.
const SK_COMMIT_PERSONAL: &[u8; 16] = b"ZcashFROST_skcmt";
/// `PRF^expand` personalization, protocol specification § 5.4.2.
const EXPAND_PERSONAL: &[u8; 16] = b"Zcash_ExpandSeed";
/// `H^qk` context string, ZIP 2005 § 4.2.3.
const QK_CONTEXT: &str = "Zcash ZIP 2005 qk-derivation v1";

/// One trustee's random contribution to `sk`.
pub fn contribution<R: RngCore + CryptoRng>(rng: &mut R) -> Zeroizing<[u8; CONTRIBUTION_LEN]> {
    let mut c = Zeroizing::new([0u8; CONTRIBUTION_LEN]);
    rng.fill_bytes(c.as_mut());
    c
}

/// The escrow's shared `sk`: secret, held by every trustee and no one else.
#[derive(Clone, Zeroize, ZeroizeOnDrop)]
pub struct EscrowSk([u8; CONTRIBUTION_LEN]);

impl EscrowSk {
    /// `sk = H_sk(contrib_1 ‖ … ‖ contrib_n)`. `contributions` maps each FROST
    /// identifier to its contribution and must hold exactly identifiers 1 to n.
    pub fn from_contributions(
        contributions: &BTreeMap<u16, [u8; CONTRIBUTION_LEN]>,
    ) -> Result<Self, EscrowError> {
        let contiguous = contributions
            .keys()
            .copied()
            .eq(1..=contributions.len() as u16);
        if contributions.is_empty() || !contiguous {
            return Err(EscrowError::KeyDerivation);
        }
        let mut h = blake2b(32, SK_PERSONAL);
        for c in contributions.values() {
            h.update(c);
        }
        Ok(Self(h.finalize().as_bytes().try_into().expect("32 bytes")))
    }

    /// A random `sk` drawn by one party. Draft ZIP 312 allows this only with
    /// trusted-dealer key generation (`sealforge escrow local-dkg`); a DKG uses
    /// [`EscrowSk::from_contributions`].
    pub fn random<R: RngCore + CryptoRng>(rng: &mut R) -> Self {
        Self(*contribution(rng))
    }

    /// Restore from the 32 bytes of a backup.
    pub fn from_bytes(bytes: [u8; CONTRIBUTION_LEN]) -> Self {
        Self(bytes)
    }

    pub fn to_bytes(&self) -> Zeroizing<[u8; CONTRIBUTION_LEN]> {
        Zeroizing::new(self.0)
    }

    /// `H_commit(sk)`: published so every trustee can check that all derived
    /// the same `sk`. Reveals nothing about `sk`, which has 256 bits of entropy.
    pub fn commitment(&self) -> [u8; 32] {
        let mut h = blake2b(32, SK_COMMIT_PERSONAL);
        h.update(&self.0);
        h.finalize().as_bytes().try_into().expect("32 bytes")
    }

    /// `nk = H^nk(sk)`, as `I2LEOSP_256`.
    pub fn nk(&self) -> [u8; 32] {
        pallas::Base::from_uniform_bytes(&prf_expand(&self.0, &[&[0x07]])).to_repr()
    }

    /// `qsk = H^qsk(sk)`. Needed only by the Recovery Protocol.
    pub fn qsk(&self) -> Zeroizing<[u8; 32]> {
        let wide = Zeroizing::new(prf_expand(&self.0, &[&[0x0C]]));
        Zeroizing::new(wide[..32].try_into().expect("32 bytes"))
    }

    /// `qk = H^qk(qsk)`.
    pub fn qk(&self) -> [u8; 32] {
        qk_from_qsk(&self.qsk())
    }

    /// What the coordinator needs to build the escrow's viewing key: `nk` and
    /// `qk`. Neither gives spending power or the Recovery Protocol's `qsk`.
    pub fn view_parts(&self) -> ViewParts {
        ViewParts {
            nk: self.nk(),
            qk: self.qk(),
        }
    }
}

/// `nk` and `qk`: viewing power only.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ViewParts {
    pub nk: [u8; 32],
    pub qk: [u8; 32],
}

impl ViewParts {
    pub fn to_bytes(&self) -> [u8; 64] {
        let mut out = [0u8; 64];
        out[..32].copy_from_slice(&self.nk);
        out[32..].copy_from_slice(&self.qk);
        out
    }

    pub fn from_bytes(bytes: &[u8; 64]) -> Self {
        Self {
            nk: bytes[..32].try_into().expect("32 bytes"),
            qk: bytes[32..].try_into().expect("32 bytes"),
        }
    }

    /// The escrow's full viewing key bytes `ak ‖ nk ‖ rivk`, with
    /// `rivk = H^rivk_ext_qk(ak, nk)`.
    pub fn fvk_bytes(&self, ak: &[u8; 32]) -> [u8; 96] {
        let mut out = [0u8; 96];
        out[..32].copy_from_slice(ak);
        out[32..64].copy_from_slice(&self.nk);
        out[64..].copy_from_slice(&rivk_ext(&self.qk, ak, &self.nk));
        out
    }
}

/// Tag of a round 2 message that carries the sender's contribution to `sk`.
/// A serialized FROST round 2 package starts with a zero byte, so a message
/// from software that predates ZIP 2005 key generation is refused, not misread.
const ROUND2_WITH_CONTRIBUTION: u8 = 0x02;

/// The plaintext of a round 2 message to one other trustee, before it is
/// sealed to that trustee: `0x02 ‖ contribution ‖ FROST round 2 package`.
pub fn round2_plaintext(
    contribution: &[u8; CONTRIBUTION_LEN],
    frost_package: &[u8],
) -> Zeroizing<Vec<u8>> {
    let mut out = Zeroizing::new(Vec::with_capacity(
        1 + CONTRIBUTION_LEN + frost_package.len(),
    ));
    out.push(ROUND2_WITH_CONTRIBUTION);
    out.extend_from_slice(contribution);
    out.extend_from_slice(frost_package);
    out
}

/// Split an opened round 2 message into the sender's contribution and its
/// FROST round 2 package.
pub fn open_round2_plaintext(
    plaintext: &[u8],
) -> Result<(Zeroizing<[u8; CONTRIBUTION_LEN]>, &[u8]), EscrowError> {
    match plaintext.split_first() {
        Some((&ROUND2_WITH_CONTRIBUTION, rest)) if rest.len() > CONTRIBUTION_LEN => {
            let (contribution, package) = rest.split_at(CONTRIBUTION_LEN);
            Ok((
                Zeroizing::new(contribution.try_into().expect("32 bytes")),
                package,
            ))
        }
        _ => Err(EscrowError::Dkg(
            "this round 2 message carries no contribution to the escrow's sk; the sending \
             trustee must update sealForge and restart key generation"
                .into(),
        )),
    }
}

/// `qk = BLAKE3.derive_key("Zcash ZIP 2005 qk-derivation v1", qsk, 32)`.
pub fn qk_from_qsk(qsk: &[u8; 32]) -> [u8; 32] {
    blake3::derive_key(QK_CONTEXT, qsk)
}

/// `rivk_ext = ToScalar(PRF^expand_qk([0x0D] ‖ I2LEOSP_256(ak) ‖ I2LEOSP_256(nk)))`.
pub fn rivk_ext(qk: &[u8; 32], ak: &[u8; 32], nk: &[u8; 32]) -> [u8; 32] {
    pallas::Scalar::from_uniform_bytes(&prf_expand(qk, &[&[0x0D], ak, nk])).to_repr()
}

/// `PRF^expand_k(t) = BLAKE2b-512("Zcash_ExpandSeed", k ‖ t)`.
fn prf_expand(key: &[u8; 32], t: &[&[u8]]) -> [u8; 64] {
    let mut h = blake2b(64, EXPAND_PERSONAL);
    h.update(key);
    for part in t {
        h.update(part);
    }
    h.finalize().as_bytes().try_into().expect("64 bytes")
}

fn blake2b(len: usize, personal: &[u8; 16]) -> blake2b_simd::State {
    blake2b_simd::Params::new()
        .hash_length(len)
        .personal(personal)
        .to_state()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::OsRng;

    fn contributions(values: &[[u8; 32]]) -> BTreeMap<u16, [u8; 32]> {
        values
            .iter()
            .enumerate()
            .map(|(i, c)| (i as u16 + 1, *c))
            .collect()
    }

    #[test]
    fn sk_needs_identifiers_one_to_n() {
        assert!(EscrowSk::from_contributions(&BTreeMap::new()).is_err());
        let gap = BTreeMap::from([(1u16, [1u8; 32]), (3, [3u8; 32])]);
        assert!(EscrowSk::from_contributions(&gap).is_err());
        let ok = contributions(&[[1u8; 32], [2u8; 32], [3u8; 32]]);
        assert!(EscrowSk::from_contributions(&ok).is_ok());
    }

    #[test]
    fn every_contribution_changes_sk() {
        let base = [[1u8; 32], [2u8; 32], [3u8; 32]];
        let sk = EscrowSk::from_contributions(&contributions(&base)).unwrap();
        for i in 0..3 {
            let mut changed = base;
            changed[i][0] ^= 1;
            let other = EscrowSk::from_contributions(&contributions(&changed)).unwrap();
            assert_ne!(*sk.to_bytes(), *other.to_bytes());
            assert_ne!(sk.commitment(), other.commitment());
        }
        // Order matters: the same contributions under other identifiers differ.
        let swapped = [base[1], base[0], base[2]];
        let other = EscrowSk::from_contributions(&contributions(&swapped)).unwrap();
        assert_ne!(*sk.to_bytes(), *other.to_bytes());
    }

    /// With `use_qsk` false, ZIP 2005 keeps the original derivation, which
    /// `orchard` implements. Checking `nk` and `H^rivk(sk)` against `orchard`
    /// checks `PRF^expand`, `ToBase` and `ToScalar` here.
    #[cfg(feature = "address")]
    #[test]
    fn prf_expand_and_field_reductions_match_orchard() {
        use orchard::keys::{FullViewingKey, SpendingKey};
        let mut checked = 0;
        while checked < 16 {
            let mut bytes = [0u8; 32];
            OsRng.fill_bytes(&mut bytes);
            let Some(osk) = Option::<SpendingKey>::from(SpendingKey::from_bytes(bytes)) else {
                continue;
            };
            let fvk = FullViewingKey::from(&osk).to_bytes();
            let sk = EscrowSk::from_bytes(bytes);
            assert_eq!(sk.nk(), fvk[32..64]);
            let rivk = pallas::Scalar::from_uniform_bytes(&prf_expand(&bytes, &[&[0x08]]));
            assert_eq!(rivk.to_repr(), fvk[64..96]);
            checked += 1;
        }
    }

    #[cfg(feature = "address")]
    #[test]
    fn the_view_parts_make_a_valid_viewing_key_that_depends_on_qk() {
        use crate::{dkg, Threshold};
        use orchard::keys::FullViewingKey;
        let (_, pubkeys) = dkg::run_local(Threshold::default(), &mut OsRng).unwrap();
        let ak = dkg::group_key_bytes(&pubkeys).unwrap();
        let sk = EscrowSk::from_contributions(&contributions(&[
            *contribution(&mut OsRng),
            *contribution(&mut OsRng),
            *contribution(&mut OsRng),
        ]))
        .unwrap();
        let parts = sk.view_parts();
        let fvk = FullViewingKey::from_bytes(&parts.fvk_bytes(&ak)).expect("valid FVK");
        assert_eq!(fvk.to_bytes()[..32], ak);
        assert_eq!(ViewParts::from_bytes(&parts.to_bytes()), parts);

        // The same nk with another qk gives another rivk, so another address.
        let mut other = parts;
        other.qk[0] ^= 1;
        assert_ne!(other.fvk_bytes(&ak)[64..], parts.fvk_bytes(&ak)[64..]);
    }

    #[test]
    fn round2_messages_carry_the_contribution_and_refuse_the_old_format() {
        let c = [9u8; 32];
        let package = [0u8, 1, 2, 3];
        let plain = round2_plaintext(&c, &package);
        let (got, rest) = open_round2_plaintext(&plain).unwrap();
        assert_eq!(*got, c);
        assert_eq!(rest, package);
        // A bare FROST package (from older software) is refused.
        assert!(open_round2_plaintext(&package).is_err());
        assert!(open_round2_plaintext(&[ROUND2_WITH_CONTRIBUTION; 33]).is_err());
    }

    /// Fixed vector, computed independently in Python (`hashlib` BLAKE2b,
    /// the `blake3` 1.0.8 reference binding, and integer reduction modulo the
    /// Pallas field orders). There are no upstream test vectors for the
    /// `use_qsk` derivation yet. `ak` is the Spend validating key of the Orchard
    /// spending key `[7; 32]`.
    #[test]
    fn fixed_vector_matches_an_independent_implementation() {
        let h = |s: &str| -> [u8; 32] { hex::decode(s).unwrap().try_into().unwrap() };
        let sk = EscrowSk::from_contributions(&contributions(&[[1u8; 32], [2u8; 32], [3u8; 32]]))
            .unwrap();
        let ak = h("6ebb833c1d2f8433080abceabe47906097f90678d603f577d0486c9111737b07");
        assert_eq!(
            *sk.to_bytes(),
            h("b454535196eccd5ee9168b9ab4f06c96b1a64a3f29c543a25d74698eb0c4105e")
        );
        assert_eq!(
            sk.commitment(),
            h("6f3104e19eab1f8552d6a9ec0674d40594615653b0d3adcaa82677a63c8e040d")
        );
        assert_eq!(
            sk.nk(),
            h("91bf7297dd0fe28a60a480cd5c9a8d73c5f337eb9fcbffb09008dadc0c8bab20")
        );
        assert_eq!(
            *sk.qsk(),
            h("7dbb0c67f52fab1d6023456033e1469ccd25c70805303800985f94c0a642087d")
        );
        assert_eq!(
            sk.qk(),
            h("e7b3fe8ba4e799477481f8a264bfeffc5a1466cefecdbb97d8ca124f3c679933")
        );
        assert_eq!(
            rivk_ext(&sk.qk(), &ak, &sk.nk()),
            h("57fa7a9b4b31aa86bd4b59bdf9bd0b60d2028eb16186ce852424b4889366a418")
        );
    }
}
