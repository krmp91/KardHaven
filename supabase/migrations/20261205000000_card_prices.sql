-- Market prices. card_prices holds the latest Cardmarket price per catalog card (from
-- TCGdex, in EUR); price_history keeps one row per card, price and day, so price
-- development can be shown later (version 3).
--
-- Only the refresh-prices Edge Function writes these (with the service role), and it
-- fetches the prices itself from TCGdex, so app users can trigger a refresh but can
-- never set a price. Everyone logged in can read them: prices are catalog data.

create table public.card_prices (
  card_id uuid primary key references public.cards(id) on delete cascade,
  currency text not null default 'EUR',
  -- Cardmarket's prices for the normal card, and for its holo/reverse version
  trend numeric(10, 2),
  avg30 numeric(10, 2),
  low numeric(10, 2),
  trend_holo numeric(10, 2),
  avg30_holo numeric(10, 2),
  -- When Cardmarket's numbers were last updated (TCGdex refreshes them daily)
  source_updated_at timestamptz,
  -- When we last asked TCGdex, also when it had no price, so we don't ask again at once
  fetched_at timestamptz not null default now()
);

alter table public.card_prices enable row level security;

create policy "Logged-in users can read prices"
  on public.card_prices for select
  to authenticated
  using (true);

grant select on public.card_prices to authenticated;
grant all on public.card_prices to service_role;

-- price_history already has its read rule and a one-row-per-day unique index
-- (20260908000000_initial_schema.sql).
