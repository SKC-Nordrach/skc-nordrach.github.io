-- Migration „profile_absichern“ (live seit 25.12.2026)
-- Ändert keine Daten.
-- 1) Neuer Trigger profil_grenzen: gilt für Aufrufe aus der App (Rolle authenticated).
--    Neue Profile entstehen dort nur ohne Admin, Amt und Freigabe. Die Kennung (id) bleibt fest.
--    „konto“ schaltet nur ein Amtsträger ab, und nur bei einer Registrierung, die noch wartet.
--    Datenbankfunktionen (Registrierung, Verknüpfen, Kontolöschung, Sicherung) laufen als Eigentümer und sind nicht betroffen.
-- 2) Fünf Fremdschlüssel ziehen mit, wenn ein Spieler ein neues Konto übernimmt.

-- 1) bewusst ohne „security definer“: sonst wäre current_user immer der Eigentümer
create or replace function public.profil_grenzen() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    if new.konto or new.admin or new.freigegeben or new.amt is not null or new.rolle = 'vorstand' then
      raise exception 'Neue Spieler werden ohne Konto, Amt und Freigabe angelegt.';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id then raise exception 'Die Kennung eines Profils lässt sich nicht ändern.'; end if;
  if new.konto is distinct from old.konto and (new.konto or old.freigegeben or not public.ist_vorstand()) then
    raise exception 'Das Konto lässt sich hier nicht ändern.';
  end if;
  return new;
end $$;
revoke all on function public.profil_grenzen() from public, anon, authenticated, service_role;

drop trigger if exists profil_grenzen on public.profiles;
create trigger profil_grenzen before insert or update on public.profiles
  for each row execute function public.profil_grenzen();

-- 2) Fremdschlüssel mit „on update cascade“, wie bei allen anderen Tabellen
alter table public.abwesenheiten drop constraint abwesenheiten_erstellt_von_fkey,
  add constraint abwesenheiten_erstellt_von_fkey foreign key (erstellt_von) references public.profiles(id) on update cascade on delete set null;
alter table public.liga_tabellen drop constraint liga_tabellen_hochgeladen_von_fkey,
  add constraint liga_tabellen_hochgeladen_von_fkey foreign key (hochgeladen_von) references public.profiles(id) on update cascade on delete set null;
alter table public.termine drop constraint termine_erstellt_von_fkey,
  add constraint termine_erstellt_von_fkey foreign key (erstellt_von) references public.profiles(id) on update cascade on delete set null;
alter table public.tipps drop constraint tipps_profile_id_fkey,
  add constraint tipps_profile_id_fkey foreign key (profile_id) references public.profiles(id) on update cascade on delete cascade;
alter table public.training_tage drop constraint training_tage_geaendert_von_fkey,
  add constraint training_tage_geaendert_von_fkey foreign key (geaendert_von) references public.profiles(id) on update cascade on delete set null;

-- RÜCKNAHME: drop trigger profil_grenzen on public.profiles; drop function public.profil_grenzen();
