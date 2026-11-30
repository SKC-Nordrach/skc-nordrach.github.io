-- „Zuletzt online“ – nur für Einträge in app_admin sichtbar.
-- Admin hinzufügen: insert into app_admin (profile_id) values ('<profil-uuid>');
create table if not exists public.app_admin (profile_id uuid primary key references public.profiles(id) on delete cascade);
alter table public.app_admin enable row level security;
create policy "admin sieht eigenen eintrag" on public.app_admin for select to authenticated using (profile_id = (select auth.uid()));

create table if not exists public.online_status (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  zuletzt timestamptz not null default now()
);
alter table public.online_status enable row level security;
create policy "nur admin liest online" on public.online_status for select to authenticated
  using (exists (select 1 from public.app_admin a where a.profile_id = (select auth.uid())));

create or replace function public.ping_online() returns void
language sql security definer set search_path = public as $$
  insert into public.online_status (profile_id, zuletzt)
  select auth.uid(), now() where exists (select 1 from public.profiles where id = auth.uid())
  on conflict (profile_id) do update set zuletzt = excluded.zuletzt;
$$;
revoke all on function public.ping_online() from public, anon;
grant execute on function public.ping_online() to authenticated;
grant select on public.online_status to authenticated;
grant select on public.app_admin to authenticated;
revoke all on public.online_status from anon;
revoke all on public.app_admin from anon;
