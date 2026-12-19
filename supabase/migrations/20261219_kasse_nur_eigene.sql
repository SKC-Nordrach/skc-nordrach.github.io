-- Migration „kasse_nur_eigene“ (19.12.2026)
-- Bezahlt-Haken (kasse_status) liest jedes Mitglied nur noch für sich selbst.
-- Alle Einträge sehen Amtsträger (ist_vorstand) sowie 1./2. Kassenprüfer, damit sie die Kasse prüfen können.
-- Schreiben bleibt unverändert bei ist_vorstand(). Ändert keine Daten.

create or replace function public.ist_kassensicht() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.ist_vorstand() or coalesce((select freigegeben and amt in ('kassenpruefer1', 'kassenpruefer2')
    from public.profiles where id = auth.uid()), false) $$;
revoke all on function public.ist_kassensicht() from public, anon, authenticated, service_role;
grant execute on function public.ist_kassensicht() to authenticated, service_role;

drop policy if exists "mitglieder lesen" on public.kasse_status;
drop policy if exists "kasse lesen" on public.kasse_status;
-- Name wie in der App: "Nachname Vorname"
create policy "kasse lesen" on public.kasse_status for select to authenticated
  using ((select public.ist_kassensicht())
    or ((select public.ist_mitglied()) and name = (select trim(coalesce(nachname, '') || ' ' || coalesce(vorname, ''))
                                                   from public.profiles where id = (select auth.uid()))));

-- RÜCKNAHME:
-- drop policy if exists "kasse lesen" on public.kasse_status;
-- create policy "mitglieder lesen" on public.kasse_status for select to authenticated using ((select public.ist_mitglied()));
-- drop function if exists public.ist_kassensicht();
