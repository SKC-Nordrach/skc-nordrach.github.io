-- Migration „rechte_profile_sicherungen“, live angewendet am 18.12.2026.
-- Schärft die Rechte in der Mitgliederverwaltung. Ändert keine Daten.
-- 1) profil_schutz greift nicht bei Änderungen aus anderen Triggern (Registrierung, Kontolöschung).
-- 2) Amtsträger und Admin sperren/freigeben nur Admin bzw. 1./2. Vorstand; den Admin nur ein Admin.
-- 3) Profile löschen (neuer Trigger profil_loeschen_pruefen, mit Fehlermeldung): Admin alle außer sich selbst,
--    1./2. Vorstand alle außer Admins, übrige Amtsträger nur Spieler ohne Konto und nicht freigeschaltete Registrierungen.
-- 4) Datensicherungen lesen nur Admin, Vorstände und Sportwarte.
-- 5) absage_melden nur für angemeldete Nutzer.

-- 1) + 2) Trigger profil_schutz
create or replace function public.profil_schutz() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- Änderungen aus anderen Triggern (Registrierung, Kontolöschung) nicht zurücksetzen
  if pg_trigger_depth() > 1 then return new; end if;
  if not public.ist_vorstand() then
    new.rolle := old.rolle; new.freigegeben := old.freigegeben; new.mannschaft := old.mannschaft;
    new.eintritt := old.eintritt; new.training_fest := old.training_fest;
    new.amt := old.amt; new.admin := old.admin;
  elsif not public.darf_aemter() then
    new.amt := old.amt; new.admin := old.admin;
    if new.rolle = 'vorstand' or old.rolle = 'vorstand' then new.rolle := old.rolle; end if;
    if new.freigegeben is distinct from old.freigegeben and (old.admin or old.amt is not null or old.rolle = 'vorstand') then
      raise exception 'Amtsträger und Admin dürfen nur der Admin oder der 1./2. Vorstand sperren oder freigeben.';
    end if;
  end if;
  if old.admin and not public.ist_admin()
     and (new.freigegeben is distinct from old.freigegeben or new.admin is distinct from old.admin) then
    raise exception 'Den Admin darf nur ein Admin sperren oder den Admin-Haken entfernen.';
  end if;
  return new;
end $$;

-- 3) Löschen von Profilen: Die Policy bleibt (alle Amtsträger), ein Trigger prüft genauer und meldet einen Fehler,
--    damit die App „nicht erlaubt“ anzeigt statt stillschweigend nichts zu löschen.
create or replace function public.profil_loeschen_pruefen() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- Löschungen aus Triggern oder ohne Anmeldung (Supabase-Dashboard, Edge Functions) nicht einschränken
  if pg_trigger_depth() > 1 or auth.uid() is null then return old; end if;
  if old.id = auth.uid() then raise exception 'Das eigene Profil lässt sich hier nicht löschen.'; end if;
  if public.ist_admin() then return old; end if;
  if old.admin then raise exception 'Den Admin darf nur ein Admin löschen.'; end if;
  if public.darf_aemter() then return old; end if;
  if old.amt is not null or old.rolle = 'vorstand' then
    raise exception 'Amtsträger dürfen nur der Admin oder der 1./2. Vorstand löschen.';
  end if;
  if old.konto and old.freigegeben then
    raise exception 'Freigeschaltete Mitglieder mit App-Konto dürfen nur der Admin oder der 1./2. Vorstand löschen. Zum Sperren „Sperren“ benutzen.';
  end if;
  return old;
end $$;
revoke all on function public.profil_loeschen_pruefen() from public, anon, authenticated;
drop trigger if exists profil_loeschen_pruefen on public.profiles;
create trigger profil_loeschen_pruefen before delete on public.profiles
  for each row execute function public.profil_loeschen_pruefen();

-- 4) Datensicherungen lesen
drop policy if exists "vorstand liest" on public.sicherungen;
drop policy if exists "sportleitung liest" on public.sicherungen;
create policy "sportleitung liest" on public.sicherungen as permissive for select to authenticated
  using ((select public.ist_sportleitung()));

-- 5) absage_melden nur für angemeldete Nutzer
revoke execute on function public.absage_melden(text, smallint, uuid, text, date) from public, anon;
grant execute on function public.absage_melden(text, smallint, uuid, text, date) to authenticated, service_role;
