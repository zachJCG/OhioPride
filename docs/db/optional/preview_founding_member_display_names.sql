-- Read-only preview for 20261203000000_founding_members_safe_display_name.sql.
-- Run BEFORE applying it: lists every founding member whose display_name is
-- blank, what the public roster would show today if vetted, and what it will
-- show after the migration. Changes nothing.
select id,
       founding_number,
       is_public,
       is_vetted,
       refunded_at is not null as refunded,
       coalesce(nullif(full_name, ''), 'Anonymous') as would_publish_today,
       case
         when full_name is null or btrim(full_name) = '' or full_name like '%@%' then 'Anonymous'
         else split_part(btrim(full_name), ' ', 1) || ' ' ||
              upper(left(regexp_replace(btrim(full_name), '^.* ', ''), 1)) || '.'
       end as after_migration_approx
from public.founding_members
where nullif(btrim(display_name), '') is null
order by founding_number nulls last, id;
-- after_migration_approx ignores suffixes (Jr., III); the migration drops them.
