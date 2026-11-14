-- Single language-independent search entry point for the Search screen.
--
-- Matches on three independent paths, unioned:
--   1. Direct name match in whatever language the card itself is in.
--   2. Direct alias match (the Trainer/Energy fallback, or any manually stored alias).
--   3. Species-based cross-language match: if the query matches a Pokémon species'
--      English name, Japanese name, or an alias, every card (in any language) whose
--      dex_ids overlaps that species' dex_id is included too. This is what makes
--      "Pikachu" and "ピカチュウ" return the same underlying set of cards.

create or replace function public.search_cards(
  search_query text,
  languages text[] default null,
  page_limit int default 20,
  page_offset int default 0
)
returns table (
  id uuid,
  tcgdex_id text,
  catalog_language text,
  name text,
  name_en text,
  number text,
  image_url text,
  category text,
  set_name text,
  set_tcgdex_id text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with matched_dex_ids as (
    select array_agg(s.dex_id) as ids
    from public.species s
    where s.name_en ilike '%' || search_query || '%'
       or s.name_ja ilike '%' || search_query || '%'
       or exists (select 1 from unnest(s.aliases) a where a ilike '%' || search_query || '%')
  )
  select
    c.id,
    c.tcgdex_id,
    c.catalog_language,
    c.name,
    (
      select sp.name_en
      from public.species sp
      where c.dex_ids is not null and sp.dex_id = c.dex_ids[1]
      limit 1
    ) as name_en,
    c.number,
    c.image_url,
    c.category,
    st.name as set_name,
    st.tcgdex_id as set_tcgdex_id
  from public.cards c
  join public.sets st on st.id = c.set_id
  cross join matched_dex_ids md
  where (languages is null or c.catalog_language = ANY(languages))
    and (
      c.name ilike '%' || search_query || '%'
      or exists (select 1 from unnest(c.aliases) a where a ilike '%' || search_query || '%')
      or (c.dex_ids is not null and md.ids is not null and c.dex_ids && md.ids)
    )
  order by c.name
  limit page_limit
  offset page_offset;
$$;

revoke all on function public.search_cards(text, text[], int, int) from public, anon;
grant execute on function public.search_cards(text, text[], int, int) to authenticated;
