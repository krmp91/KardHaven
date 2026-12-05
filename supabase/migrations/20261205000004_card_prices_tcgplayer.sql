-- TCGplayer's market prices (USD, from TCGdex) next to Cardmarket's, so the app can
-- fall back to them and warn when the two disagree a lot.

alter table public.card_prices
  add column tcgp_market numeric(10, 2) check (tcgp_market is null or tcgp_market >= 0),
  add column tcgp_market_holo numeric(10, 2) check (tcgp_market_holo is null or tcgp_market_holo >= 0),
  add column tcgp_market_reverse numeric(10, 2) check (tcgp_market_reverse is null or tcgp_market_reverse >= 0),
  add column tcgp_updated_at timestamptz;
