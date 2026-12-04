-- Search improvements:
-- - "charizard ex", "pikachu v", "rayquaza vmax" also find the Japanese cards: the card
--   type at the end is set aside, the Pokémon is matched on the rest, and the card's
--   name must end in the type.
-- - Searches that name no Pokémon (a set like "30th", or a Trainer) list the newest
--   set first and each set's cards by card number, instead of alphabetically.
-- Otherwise the same as 20261204000000_search_cards_escape_wildcards.sql.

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
  set_tcgdex_id text,
  set_name_en text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select
      -- The query with any standalone number token removed; null if nothing is left.
      nullif(trim(regexp_replace(search_query, '(^|\s)#?\d+(/\d+)?(?=\s|$)', ' ', 'g')), '') as name_part,
      -- The first standalone number token, without leading zeros or a "/total" suffix.
      ltrim((regexp_match(search_query, '(?:^|\s)#?(\d+)(?:/\d+)?(?:\s|$)'))[1], '0') as number_part
  ),
  -- "charizard ex", "pikachu v", "rayquaza vmax": the card type at the end, and the
  -- Pokémon name without it. The type isn't part of any Pokémon's name, so the
  -- Pokémon is matched on the rest, and the card's name must end in the type.
  t as (
    select
      lower((regexp_match(q.name_part, '\s(ex|gx|v|vmax|vstar|break)$', 'i'))[1]) as suffix,
      coalesce(
        nullif(trim(regexp_replace(q.name_part, '\s(ex|gx|v|vmax|vstar|break)$', '', 'i')), ''),
        q.name_part
      ) as species_part
    from q
  ),
  -- The same text as "contains" patterns, with \, % and _ escaped so they match
  -- themselves: a search for "%" or "_" no longer matches every card.
  pat as (
    select
      '%' || replace(replace(replace(q.name_part, '\', '\\'), '%', '\%'), '_', '\_') || '%' as name_like,
      '%' || replace(replace(replace(trim(search_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' as whole_like,
      '%' || replace(replace(replace(t.species_part, '\', '\\'), '%', '\%'), '_', '\_') || '%' as species_like
    from q cross join t
  ),
  matched_dex_ids as (
    select array_agg(s.dex_id) as ids
    from public.species s
    cross join q
    cross join pat
    cross join t
    where q.name_part is not null
      and (
        s.name_en ilike pat.species_like
        or s.name_ja ilike pat.species_like
        or exists (select 1 from unnest(s.aliases) a where a ilike pat.species_like)
        -- Typo fallback: only when the text matches no species and no card name as
        -- written, so "lillie" (a Trainer) doesn't also pull in Lillipup.
        or (
          length(t.species_part) >= 4
          and extensions.similarity(s.name_en, t.species_part) > 0.4
          and not exists (
            select 1 from public.species s2
            where s2.name_en ilike pat.species_like or s2.name_ja ilike pat.species_like
          )
          and not exists (select 1 from public.cards c2 where c2.name ilike pat.name_like)
        )
      )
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
    st.tcgdex_id as set_tcgdex_id,
    st.name_en as set_name_en
  from public.cards c
  join public.sets st on st.id = c.set_id
  cross join matched_dex_ids md
  cross join q
  cross join pat
  cross join t
  where (languages is null or c.catalog_language = ANY(languages))
    and (
      (
        (q.number_part is null or ltrim(c.number, '0') = q.number_part)
        and (
          q.name_part is null
          or c.name ilike pat.name_like
          or exists (select 1 from unnest(c.aliases) a where a ilike pat.name_like)
          or (
            c.dex_ids is not null and md.ids is not null and c.dex_ids && md.ids
            and (t.suffix is null or lower(replace(c.name, ' ', '')) like '%' || t.suffix)
          )
          -- "sm11a 68" / "base set 4": the text names the set, the number picks the card
          or (
            md.ids is null
            and (
              st.name ilike pat.name_like
              or st.name_en ilike pat.name_like
              or lower(st.tcgdex_id) = lower(q.name_part)
            )
          )
        )
      )
      -- The whole query as a set name, so a set called "151" isn't read as a card number
      or (
        md.ids is null
        and length(trim(search_query)) >= 2
        and (
          st.name ilike pat.whole_like
          or st.name_en ilike pat.whole_like
        )
      )
    )
  order by
    (c.image_url is null),
    case when md.ids is null then st.release_date end desc nulls last,
    case when md.ids is null then st.id end,
    case when md.ids is null then nullif(substring(regexp_replace(c.number, '\D', '', 'g') from 1 for 9), '')::int end,
    c.name,
    st.release_date desc nulls last,
    c.id
  limit page_limit
  offset page_offset;
$$;

revoke all on function public.search_cards(text, text[], int, int) from public, anon;
grant execute on function public.search_cards(text, text[], int, int) to authenticated;
