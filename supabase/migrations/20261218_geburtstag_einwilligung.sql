-- Geburtstage mit Einwilligung: Das Datum liegt in einer eigenen Tabelle.
-- Andere Mitglieder sehen es nur, wenn das Mitglied selbst "sichtbar" gesetzt hat.
-- Vorstände dürfen das Datum eintragen und ändern, aber nicht freigeben.
-- Bestehende Einträge werden übernommen und sind zunächst nicht sichtbar;
-- die App fragt jedes Mitglied einmal (Spalte "gefragt").

create table if not exists public.geburtstage (
  profile_id uuid primary key references public.profiles(id) on delete cascade on update cascade,
  datum date not null,
  sichtbar boolean not null default false,
  gefragt boolean not null default false,
  geaendert timestamptz not null default now()
);
alter table public.geburtstage enable row level security;
revoke all on public.geburtstage from anon;
grant select, insert, update, delete on public.geburtstage to authenticated;

drop policy if exists "geburtstag lesen" on public.geburtstage;
create policy "geburtstag lesen" on public.geburtstage for select to authenticated
  using (profile_id = auth.uid() or (public.ist_mitglied() and (sichtbar or public.ist_vorstand())));
drop policy if exists "geburtstag eintragen" on public.geburtstage;
create policy "geburtstag eintragen" on public.geburtstage for insert to authenticated
  with check (profile_id = auth.uid() or public.ist_vorstand());
drop policy if exists "geburtstag aendern" on public.geburtstage;
create policy "geburtstag aendern" on public.geburtstage for update to authenticated
  using (profile_id = auth.uid() or public.ist_vorstand())
  with check (profile_id = auth.uid() or public.ist_vorstand());
drop policy if exists "geburtstag loeschen" on public.geburtstage;
create policy "geburtstag loeschen" on public.geburtstage for delete to authenticated
  using (profile_id = auth.uid() or public.ist_vorstand());

-- Nur das Mitglied selbst entscheidet über "sichtbar" und "gefragt"
create or replace function public.geburtstag_einwilligung() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from new.profile_id then
    if tg_op = 'INSERT' then new.sichtbar := false; new.gefragt := false;
    else new.sichtbar := old.sichtbar; new.gefragt := old.gefragt; end if;
  end if;
  new.geaendert := now();
  return new;
end $$;
revoke all on function public.geburtstag_einwilligung() from public, anon, authenticated;
drop trigger if exists geburtstag_einwilligung on public.geburtstage;
create trigger geburtstag_einwilligung before insert or update on public.geburtstage
  for each row execute function public.geburtstag_einwilligung();

-- Übernahme der bisherigen Daten, danach Spalte entfernen
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'geburtstag') then
    insert into public.geburtstage (profile_id, datum)
      select id, geburtstag from public.profiles where geburtstag is not null
      on conflict (profile_id) do nothing;
    alter table public.profiles drop column geburtstag;
  end if;
end $$;
