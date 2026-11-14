-- Search also matches on the set: "30th celebration", "base set", "vmax climax" or a set
-- code like "sm11a" lists that set's cards. Matched against the whole query text, so a
-- set whose name is a number ("151") is found too. Sets are only matched when the text
-- names no Pokémon (md.ids is null), so "pikachu" doesn't pull in every card of
-- "Detective Pikachu".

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
  matched_dex_ids as (
    select array_agg(s.dex_id) as ids
    from public.species s
    cross join q
    where q.name_part is not null
      and (
        s.name_en ilike '%' || q.name_part || '%'
        or s.name_ja ilike '%' || q.name_part || '%'
        or exists (select 1 from unnest(s.aliases) a where a ilike '%' || q.name_part || '%')
        -- Typo fallback: only when the text matches no species and no card name as
        -- written, so "lillie" (a Trainer) doesn't also pull in Lillipup.
        or (
          length(q.name_part) >= 4
          and extensions.similarity(s.name_en, q.name_part) > 0.4
          and not exists (
            select 1 from public.species s2
            where s2.name_en ilike '%' || q.name_part || '%' or s2.name_ja ilike '%' || q.name_part || '%'
          )
          and not exists (select 1 from public.cards c2 where c2.name ilike '%' || q.name_part || '%')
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
  where (languages is null or c.catalog_language = ANY(languages))
    and (
      (
        (q.number_part is null or ltrim(c.number, '0') = q.number_part)
        and (
          q.name_part is null
          or c.name ilike '%' || q.name_part || '%'
          or exists (select 1 from unnest(c.aliases) a where a ilike '%' || q.name_part || '%')
          or (c.dex_ids is not null and md.ids is not null and c.dex_ids && md.ids)
          -- "sm11a 68" / "base set 4": the text names the set, the number picks the card
          or (
            md.ids is null
            and (
              st.name ilike '%' || q.name_part || '%'
              or st.name_en ilike '%' || q.name_part || '%'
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
          st.name ilike '%' || trim(search_query) || '%'
          or st.name_en ilike '%' || trim(search_query) || '%'
        )
      )
    )
  order by (c.image_url is null), c.name, st.release_date desc nulls last, c.id
  limit page_limit
  offset page_offset;
$$;

revoke all on function public.search_cards(text, text[], int, int) from public, anon;
grant execute on function public.search_cards(text, text[], int, int) to authenticated;
