-- English display name for sets whose own name isn't English (filled for Japanese sets
-- by scripts/set-names-en.mjs). search_cards returns it as set_name_en; the return type
-- changes, so the function has to be dropped and recreated.

alter table public.sets add column name_en text;

drop function public.search_cards(text, text[], int, int);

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
    st.tcgdex_id as set_tcgdex_id,
    st.name_en as set_name_en
  from public.cards c
  join public.sets st on st.id = c.set_id
  cross join matched_dex_ids md
  where (languages is null or c.catalog_language = ANY(languages))
    and (
      c.name ilike '%' || search_query || '%'
      or exists (select 1 from unnest(c.aliases) a where a ilike '%' || search_query || '%')
      or (c.dex_ids is not null and md.ids is not null and c.dex_ids && md.ids)
    )
  order by (c.image_url is null), c.name, st.release_date desc nulls last, c.id
  limit page_limit
  offset page_offset;
$$;

revoke all on function public.search_cards(text, text[], int, int) from public, anon;
grant execute on function public.search_cards(text, text[], int, int) to authenticated;
