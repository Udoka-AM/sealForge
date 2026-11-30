-- Emergency pause for escrow movements. One row, the coordinator's switch:
-- while escrow_paused is true, no refund or payout is planned, built or
-- broadcast. Scanning and confirming transactions already on chain go on.
-- Set through the admin API (or SF_REFUNDS_PAUSED at startup), so it can be
-- turned on without a restart, and kept in the database so a restart doesn't
-- turn it off.
CREATE TABLE coordinator_state (
    id            BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    escrow_paused BOOLEAN NOT NULL DEFAULT FALSE,
    pause_reason  TEXT CHECK (char_length(pause_reason) <= 280),
    changed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO coordinator_state DEFAULT VALUES;
