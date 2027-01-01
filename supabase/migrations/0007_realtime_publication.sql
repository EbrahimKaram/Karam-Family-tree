-- Publish people and marriages for live updates. Safe to run on projects
-- where the tables were already added from the dashboard.

do $$
declare
  table_name_to_add text;
begin
  foreach table_name_to_add in array array['people', 'marriages'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name_to_add
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name_to_add);
    end if;
  end loop;
end $$;
