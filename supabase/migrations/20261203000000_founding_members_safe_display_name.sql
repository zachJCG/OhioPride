-- =============================================================================
-- Founding members: never publish a legal name or email on the public roster
-- -----------------------------------------------------------------------------
-- founding_members_public used
--   coalesce(nullif(display_name, ''), nullif(full_name, ''), 'Anonymous')
-- so any row with a blank display_name (about 111 pre-existing rows, per the
-- 2026-09-08 sync notes) would publish the donor's full legal name the moment
-- an organizer ticked is_public and is_vetted. Some of those rows carry the
-- donor's email in full_name (early imports fell back to it), so the fallback
-- could publish an email address too.
--
-- This migration:
--   1. adds public.founding_member_public_name(full_name), the SQL twin of
--      publicDisplayName() in lib/public-name.mjs: "First L.", null for an
--      email or a blank;
--   2. backfills display_name on every row where it is blank;
--   3. fills a blank display_name on insert or update from now on, so the
--      column cannot go blank again (an organizer can still type any name,
--      including "Anonymous");
--   4. changes the view's fallback from full_name to the "First L." form.
--
-- display_name is admin-curated; only blanks are written. Rows an organizer
-- already named are untouched. Idempotent.
-- =============================================================================

-- ── 1. The rule ─────────────────────────────────────────────────────────────
create or replace function public.founding_member_public_name(p_full_name text)
returns text
language sql
immutable
set search_path to 'pg_catalog', 'pg_temp'
as $$
  with src as (
    select btrim(regexp_replace(coalesce(p_full_name, ''), '[,\s]+', ' ', 'g')) as s
  ),
  parts as (
    select array_agg(w order by n) as w
    from src,
         lateral regexp_split_to_table(src.s, ' ') with ordinality as t(w, n)
    where w <> ''
      and (n = 1 or lower(replace(w, '.', '')) not in
           ('jr', 'sr', 'ii', 'iii', 'iv', 'v', 'md', 'phd', 'esq'))
  )
  select case
    when (select s from src) = '' or position('@' in (select s from src)) > 0 then null
    when cardinality(w) is null then null
    when cardinality(w) = 1 then w[1]
    else w[1] || ' ' || upper(left(w[cardinality(w)], 1)) || '.'
  end
  from parts
$$;

comment on function public.founding_member_public_name(text) is
  'Public roster name for a founding member: "First L." from full_name, null for a blank or an email. SQL twin of publicDisplayName() in lib/public-name.mjs.';

-- ── 2. Backfill ─────────────────────────────────────────────────────────────
update public.founding_members
   set display_name = public.founding_member_public_name(full_name)
 where nullif(btrim(display_name), '') is null
   and public.founding_member_public_name(full_name) is not null;

-- Rows with no usable name (blank or email-only full_name) get "Anonymous"
-- rather than staying blank.
update public.founding_members
   set display_name = 'Anonymous'
 where nullif(btrim(display_name), '') is null;

-- ── 3. Keep it filled ───────────────────────────────────────────────────────
create or replace function public.founding_members_fill_display_name()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  if nullif(btrim(new.display_name), '') is null then
    new.display_name := coalesce(public.founding_member_public_name(new.full_name), 'Anonymous');
  end if;
  return new;
end
$$;

drop trigger if exists founding_members_fill_display_name on public.founding_members;
create trigger founding_members_fill_display_name
  before insert or update of display_name, full_name on public.founding_members
  for each row execute function public.founding_members_fill_display_name();

-- ── 4. The view never falls back to full_name ───────────────────────────────
-- Same columns, same order, same filter as 20260908000000; only the
-- display_name expression changes. create or replace keeps existing grants
-- (and the DML revoke from 20261105010000).
create or replace view public.founding_members_public as
 select id,
    founding_number,
    coalesce(nullif(btrim(display_name), ''::text),
             public.founding_member_public_name(full_name),
             'Anonymous'::text) as display_name,
    founding_member_tier(amount_cents, recurrence) as tier,
    city,
    county,
    state,
    elected_office,
    jurisdiction,
    public_quote,
    contributed_at,
        case
            when ((elected_office is not null) and (elected_office <> ''::text)) then
            case
                when ((jurisdiction is not null) and (jurisdiction <> ''::text)) then ((elected_office || ', '::text) || jurisdiction)
                else elected_office
            end
            when ((state is not null) and (state <> ''::text) and (city is not null) and (city <> ''::text)) then ((city || ', '::text) || state)
            when ((state is not null) and (state <> 'OH'::text)) then ('from '::text || state_full_name(state))
            when (state = 'OH'::text) then null::text
            when ((city is not null) and (city <> ''::text)) then city
            else null::text
        end as card_subtitle
   from founding_members
  where ((is_public = true) and (is_vetted = true) and (refunded_at is null));
