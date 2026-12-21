-- Migration „name_nach_freigabe_fest“ (vorbereitet am 21.12.2026)
-- Vor- und Nachname verbinden ein Mitglied mit seinen Ergebnissen und der Kasse (Tabellen ergebnisse, kasse_status).
-- Nach der Freigabe ändern ihn deshalb nur noch Amtsträger (ist_vorstand). Vor der Freigabe kann man ihn noch selbst ändern.
-- Ersetzt nur die Triggerfunktion profil_schutz, neu ist allein der Block „if old.freigegeben“. Ändert keine Daten.

create or replace function public.profil_schutz() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  if new.uebernahme_von is not null and new.uebernahme_von is distinct from old.uebernahme_von then
    new.uebernahme_von := old.uebernahme_von;
  end if;
  if not public.ist_vorstand() then
    new.rolle := old.rolle; new.freigegeben := old.freigegeben; new.mannschaft := old.mannschaft;
    new.eintritt := old.eintritt; new.training_fest := old.training_fest;
    new.amt := old.amt; new.admin := old.admin; new.uebernahme_von := old.uebernahme_von;
    if old.freigegeben then
      new.vorname := old.vorname; new.nachname := old.nachname;
    end if;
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

-- RÜCKNAHME: dieselbe Funktion ohne den Block „if old.freigegeben then … end if;“ neu anlegen
-- (Fassung in 20261218_freigabe_verknuepfung.sql).
