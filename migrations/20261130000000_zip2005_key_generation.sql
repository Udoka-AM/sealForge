-- ZIP 2005 key generation (#108). The trustees agree on the escrow's `sk`
-- from their contributions; each reports, when it completes key generation:
--   sk_commitment: H_commit(sk), 32 bytes. Reveals nothing about sk. All three
--     must match. Kept as a record of the agreement.
--   escrow_view_parts_enc: nk || qk from that sk, encrypted like the escrow's
--     viewing key (pgp_sym_encrypt_bytea with SF_DATA_KEY). The coordinator
--     builds the escrow's viewing key from them once all three agree, then
--     clears them: the encrypted UFVK holds the same viewing power.
ALTER TABLE trustees
    ADD COLUMN sk_commitment BYTEA CHECK (octet_length(sk_commitment) = 32),
    ADD COLUMN escrow_view_parts_enc BYTEA;
