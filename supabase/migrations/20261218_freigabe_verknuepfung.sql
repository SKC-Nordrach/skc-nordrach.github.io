-- Migration „freigabe_verknuepfung“ (18.12.2026)
-- Registriert sich jemand mit dem Namen eines Spielers ohne App-Konto, wird das neue Konto nicht mehr
-- automatisch mit diesem Spieler verknüpft. Es bekommt ein eigenes Profil und merkt sich den möglichen
-- Spieler in uebernahme_von. Beim Freigeben entscheidet ein Amtsträger:
--   „Ja“   -> registrierung_verknuepfen(neu): das neue Konto übernimmt den bestehenden Spieler (mit Verlauf)
--   „Nein“ -> normale Freigabe als neues Mitglied (uebernahme_von wird geleert)
-- Gehört zur App-Version mit der neuen Freigabe-Karte (v127). Erst zusammen mit ihr live anwenden.

-- Möglicher bestehender Spieler zu einer neuen Registrierung
alter table public.profiles add column if not exists uebernahme_von uuid
  references public.profiles(id) on update cascade on delete set null;
create index if not exists profiles_uebernahme_von_idx on public.profiles(uebernahme_von);

-- Neues Konto: immer eigenes Profil; erstes Konto wird Admin; gleichnamigen Spieler ohne Konto nur vormerken
create or replace function public.neues_profil() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare erster boolean; v text; n text; kandidat uuid;
begin
  v := trim(coalesce(new.raw_user_meta_data->>'vorname',''));
  n := trim(coalesce(new.raw_user_meta_data->>'nachname',''));
  select not exists(select 1 from public.profiles where konto) into erster;
  if (select count(*) from public.profiles
      where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n)) = 1 then
    select id into kandidat from public.profiles
      where not konto and name_norm(vorname) = name_norm(v) and name_norm(nachname) = name_norm(n);
  end if;
  insert into public.profiles(id, vorname, nachname, rolle, freigegeben, konto, admin, uebernahme_von)
  values (new.id, v, n, 'spieler', erster, true, erster, case when erster then null else kandidat end);
  return new;
end $$;

-- uebernahme_von darf nur die Datenbank selbst setzen, Amtsträger dürfen es leeren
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

-- „Ja, dieselbe Person“: neues Konto übernimmt den bestehenden Spieler ohne Konto und wird freigegeben
create or replace function public.registrierung_verknuepfen(neu uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r public.profiles; alt public.profiles;
begin
  if not public.ist_vorstand() then raise exception 'Nur Amtsträger dürfen Registrierungen freigeben.'; end if;
  select * into r from public.profiles where id = neu for update;
  if not found or not r.konto or r.freigegeben then raise exception 'Diese Registrierung wartet nicht mehr auf Freigabe.'; end if;
  if r.uebernahme_von is null then raise exception 'Zu dieser Registrierung gibt es keinen Spieler ohne Konto.'; end if;
  select * into alt from public.profiles where id = r.uebernahme_von for update;
  if not found or alt.konto then raise exception 'Der Spieler ohne Konto ist nicht mehr vorhanden oder schon verknüpft.'; end if;
  if name_norm(alt.vorname) <> name_norm(r.vorname) or name_norm(alt.nachname) <> name_norm(r.nachname) then
    raise exception 'Die Namen passen nicht mehr zusammen. Bitte als neues Mitglied freigeben.';
  end if;
  if alt.admin or alt.amt is not null or alt.rolle = 'vorstand' then
    raise exception 'Der Spieler ohne Konto hat ein Amt. Bitte vom Admin klären lassen.';
  end if;
  -- leeres neues Profil entfernen, dann den bestehenden Spieler auf das neue Konto umschreiben
  delete from public.profiles where id = neu;
  update public.profiles set id = neu, konto = true, freigegeben = true, uebernahme_von = null where id = alt.id;
end $$;
revoke all on function public.registrierung_verknuepfen(uuid) from public, anon;
grant execute on function public.registrierung_verknuepfen(uuid) to authenticated;
