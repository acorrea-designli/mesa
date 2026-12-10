-- Phone pairing is gone (t408): a valid Cloudflare Access login is the only key through the tunnel.
-- Drops the tables of 0800 and 0810.
DROP TABLE IF EXISTS phone_pairings;
DROP TABLE IF EXISTS pair_failures;
