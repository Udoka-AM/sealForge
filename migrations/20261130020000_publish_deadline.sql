-- Publication deadline (#116). Refunds start only once the result is
-- published, so an organiser who disappears after close would leave bidders'
-- funds in the escrow. When an auction closes, publish_by is set to the close
-- time plus SF_PUBLISH_DEADLINE_HOURS; once it passes, the coordinator
-- publishes the result itself, through the same code as the organiser.
ALTER TABLE auctions ADD COLUMN publish_by TIMESTAMPTZ;
-- Auctions already closed get a full window from now, not an immediate publish.
UPDATE auctions SET publish_by = now() + interval '24 hours' WHERE status = 'closed';
