-- Reworks the catalog into a language-independent structure: each printing of a card
-- (one per TCGdex language) is its own row, keyed by an internal uuid, with
-- (catalog_language, tcgdex_id) as the natural key back to TCGdex. Pokémon species
-- (dex_ids) are the cross-language link — TCGdex does NOT share card/set ids across
-- languages (confirmed: the same physical card has a different id in en vs ja), so
-- there is no other reliable way to connect "Pikachu" to "ピカチュウ".
--
-- Existing collection/wishlist/price data referenced the old text-keyed catalog and is
-- being wiped rather than remapped, per an explicit decision — this is early
-- development data, not production data.

truncate table public.collection_items, public.wishlists, public.price_history;

drop table public.cards cascade;
drop table public.sets cascade;

create table public.sets (
  id uuid primary key default gen_random_uuid(),
  tcgdex_id text not null,
  catalog_language text not null,
  name text not null,
  series text,
  release_date date,
  card_count integer,
  logo_url text,
  symbol_url text,
  created_at timestamptz not null default now(),
  unique (catalog_language, tcgdex_id)
);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  tcgdex_id text not null,
  catalog_language text not null,
  set_id uuid not null references public.sets(id) on delete cascade,
  category text, -- 'Pokemon' | 'Trainer' | 'Energy', from TCGdex
  name text not null,
  number text,
  rarity text,
  image_url text,
  types text[],
  dex_ids integer[], -- Pokémon national dex numbers on this card; null for Trainer/Energy
  -- Cross-language search fallback for cards with no dex_ids (Trainer/Energy), and a
  -- general-purpose extra-terms field for any card. Populated during sync where
  -- possible; empty is expected and fine, it's a best-effort aid, not a guarantee.
  aliases text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (catalog_language, tcgdex_id)
);

create index cards_set_id_idx on public.cards(set_id);
create index cards_dex_ids_idx on public.cards using gin (dex_ids);
create index cards_name_idx on public.cards using gin (to_tsvector('simple', name));
create index cards_aliases_idx on public.cards using gin (aliases);

-- Pokémon species reference data (from PokeAPI, not TCGdex — TCGdex only exposes the
-- list of valid dex ids, not names). This is what makes "Pikachu" and "ピカチュウ"
-- resolve to the same search, independent of which language you typed.
create table public.species (
  dex_id integer primary key,
  name_en text not null,
  name_ja text,
  aliases text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index species_aliases_idx on public.species using gin (aliases);

-- Re-point collection_items/wishlists/price_history at the new uuid-keyed cards table.
alter table public.collection_items alter column card_id type uuid using null;
alter table public.collection_items
  add constraint collection_items_card_id_fkey foreign key (card_id) references public.cards(id);

alter table public.wishlists alter column card_id type uuid using null;
alter table public.wishlists
  add constraint wishlists_card_id_fkey foreign key (card_id) references public.cards(id);

alter table public.price_history alter column card_id type uuid using null;
alter table public.price_history
  add constraint price_history_card_id_fkey foreign key (card_id) references public.cards(id) on delete cascade;

-- RLS + grants for the new/changed tables.
alter table public.sets enable row level security;
alter table public.cards enable row level security;
alter table public.species enable row level security;

revoke all on public.sets, public.cards, public.species from public, anon;

grant select on public.sets, public.cards, public.species to authenticated;
grant all on public.sets, public.cards, public.species to service_role;

create policy "Sets are readable by authenticated users" on public.sets
  for select to authenticated using (true);

create policy "Cards are readable by authenticated users" on public.cards
  for select to authenticated using (true);

create policy "Species are readable by authenticated users" on public.species
  for select to authenticated using (true);
