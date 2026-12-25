-- Migration „speichern_kasse_training“ (vorbereitet am 25.12.2026)
-- 1. Schnittlisten und Arbeitseinsätze in einem Schritt speichern: entweder alles oder nichts, auch bei einem Netzabbruch.
-- 2. Kasse: Beim Haken wird der Betrag mitgespeichert, damit die App später dazugekommene Beträge als offen zeigt.
-- 3. Wurfauswertung: Eine Korrektur von Hand am Trainingsergebnis bleibt, auch wenn der PC den Durchgang nochmal meldet.
-- Ändert keine vorhandenen Daten. Zuerst ausführen, danach die App übernehmen, die sie benutzt.

-- 1. Ohne „security definer“: es gelten weiter die RLS-Regeln der Tabellen (schreiben nur Amtsträger außer Kassenprüfern).
-- Ohne Liga ist es die Vereins-Schnittliste einer früheren Saison (vereins_historie), sonst eine Liga-Schnittliste (liga_spieler).
create function public.schnittliste_speichern(saison_ text, spieler jsonb, liga_ text default null) returns void
language plpgsql set search_path to 'public' as $$
begin
  if not ist_vorstand() then raise exception 'Nur Amtsträger dürfen Schnittlisten speichern.'; end if;
  if coalesce(saison_, '') = '' then raise exception 'Die Saison fehlt.'; end if;
  if jsonb_typeof(spieler) is distinct from 'array' or jsonb_array_length(spieler) = 0 then raise exception 'Die Schnittliste ist leer.'; end if;
  if liga_ is null then
    delete from vereins_historie where saison = saison_;
    insert into vereins_historie (saison, name, platz, sp, schnitt, min, max, h_sp, h_schnitt, h_min, h_max, a_sp, a_schnitt, a_min, a_max)
      select saison_, r.name, r.platz, coalesce(r.sp, 0), r.schnitt, r.min, r.max, coalesce(r.h_sp, 0), r.h_schnitt, r.h_min, r.h_max,
        coalesce(r.a_sp, 0), r.a_schnitt, r.a_min, r.a_max
      from jsonb_populate_recordset(null::vereins_historie, spieler) r;
  else
    delete from liga_spieler where saison = saison_ and liga = liga_;
    insert into liga_spieler (saison, liga, name, club, platz, sp, schnitt, min, max, l3, h_sp, h_schnitt, h_min, h_max, h_l3, a_sp, a_schnitt, a_min, a_max, a_l3, stand)
      select saison_, liga_, r.name, r.club, r.platz, coalesce(r.sp, 0), r.schnitt, r.min, r.max, r.l3, coalesce(r.h_sp, 0), r.h_schnitt, r.h_min, r.h_max, r.h_l3,
        coalesce(r.a_sp, 0), r.a_schnitt, r.a_min, r.a_max, r.a_l3, now()
      from jsonb_populate_recordset(null::liga_spieler, spieler) r;
  end if;
end $$;

-- Mit „id“ wird ein vorhandener Einsatz geändert, ohne „id“ ein neuer angelegt
create function public.einsatz_speichern(einsatz jsonb, helfer jsonb) returns void
language plpgsql set search_path to 'public' as $$
declare e einsaetze := jsonb_populate_record(null::einsaetze, einsatz); nr bigint := e.id;
begin
  if not ist_vorstand() then raise exception 'Nur Amtsträger dürfen Arbeitseinsätze speichern.'; end if;
  if jsonb_typeof(helfer) is distinct from 'array' then raise exception 'Die Liste der Helfer fehlt.'; end if;
  if nr is null then
    insert into einsaetze (titel, datum, von, bis, ort, beschreibung, erinnerung_am)
      values (e.titel, e.datum, e.von, e.bis, coalesce(e.ort, ''), coalesce(e.beschreibung, ''), e.erinnerung_am) returning id into nr;
  else
    update einsaetze x set titel = e.titel, datum = e.datum, von = e.von, bis = e.bis, ort = coalesce(e.ort, ''),
      beschreibung = coalesce(e.beschreibung, ''), erinnerung_am = e.erinnerung_am where x.id = nr;
    if not found then raise exception 'Diesen Arbeitseinsatz gibt es nicht mehr.'; end if;
    delete from einsatz_personen where einsatz_id = nr;
  end if;
  insert into einsatz_personen (einsatz_id, profile_id, name_frei, aufgabe)
    select nr, r.profile_id, coalesce(r.name_frei, ''), coalesce(r.aufgabe, '') from jsonb_populate_recordset(null::einsatz_personen, helfer) r;
end $$;

revoke all on function public.schnittliste_speichern(text, jsonb, text), public.einsatz_speichern(jsonb, jsonb) from public, anon, service_role;
grant execute on function public.schnittliste_speichern(text, jsonb, text), public.einsatz_speichern(jsonb, jsonb) to authenticated;

-- 2. Leer bei älteren Haken: dann gilt wie bisher alles als erledigt. Rechte wie bisher: Mitglieder ohne Amt lesen nur ihre eigene Zeile.
alter table public.kasse_status add column betrag numeric(8,2) check (betrag >= 0);

-- 3. Vorhandene Funktion; neu ist nur der Vergleich mit den zuvor gemeldeten Werten (alt)
create or replace function public.wurf_melden(code text, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; alt public.wurf_durchgaenge; pid uuid; treffer integer; tag date := (neu ->> 'datum')::date;
        heute date := (now() at time zone 'Europe/Berlin')::date;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'saetze') is distinct from 'array' or octet_length(neu::text) > 40000 then raise exception 'Der Durchgang hat ein falsches Format.'; end if;
  if tag is null or tag not between heute - 14 and heute then raise exception 'Der Durchgang ist zu alt.'; end if;
  select * into alt from public.wurf_durchgaenge x where x.quelle = neu ->> 'quelle';
  insert into public.wurf_durchgaenge as w (quelle, art, datum, titel, name, wurf, ges, volle, abr, fw, spiel_id)
    values (neu ->> 'quelle', neu ->> 'art', tag, coalesce(neu ->> 'titel', ''), coalesce(neu ->> 'name', ''), (neu ->> 'wurf')::smallint,
            (neu ->> 'ges')::integer, (neu ->> 'volle')::integer, (neu ->> 'abr')::integer, (neu ->> 'fw')::integer,
            (select s.id from public.spiele s where s.id = (neu ->> 'spiel')::bigint and s.heim))
    on conflict (quelle) do update set name = excluded.name, wurf = excluded.wurf, ges = excluded.ges, volle = excluded.volle,
      abr = excluded.abr, fw = excluded.fw, spiel_id = coalesce(excluded.spiel_id, w.spiel_id), aktualisiert = now()
    returning * into d;
  insert into public.wurf_details (durchgang_id, saetze) values (d.id, neu -> 'saetze')
    on conflict (durchgang_id) do update set saetze = excluded.saetze;
  -- Ein in der App gewählter Name bleibt, bis am PC ein anderer eingetragen wird
  if d.name <> '' and d.name is distinct from alt.name then
    select count(*), min(p.id::text)::uuid into treffer, pid from public.profiles p
      where lower(p.nachname || ', ' || p.vorname) = lower(d.name) and (p.freigegeben or not p.konto);
    if treffer = 1 then perform public.wurf_verknuepfen(d.id, pid, null, coalesce(alt.wurf < 120, false)); end if;
  elsif d.profile_id is not null and d.wurf = 120 and alt.wurf < 120 then   -- schon vor dem letzten Wurf zugeordnet
    perform public.wurf_verknuepfen(d.id, d.profile_id, d.zugeordnet_von, true);
  elsif d.ergebnis_neu then
    -- Nur nachführen, solange dort noch genau das steht, was der PC zuletzt gemeldet hat; sonst wurde von Hand korrigiert
    update public.training_ergebnisse t set ges = d.ges, volle = d.volle, abr = d.abr, fw = d.fw
      where t.id = d.ergebnis_id and (t.ges, t.volle, t.abr, t.fw) is not distinct from (alt.ges, alt.volle, alt.abr, alt.fw);
  end if;
  -- Aufräumen: nicht zugeordnete nach 14 Tagen, einzelne Würfe nach einem Jahr
  delete from public.wurf_durchgaenge x where x.profile_id is null and x.datum < heute - 14;
  delete from public.wurf_details x using public.wurf_durchgaenge w where w.id = x.durchgang_id and w.datum < heute - 365;
end $$;

-- RÜCKNAHME (nur zusammen mit der App-Version davor):
-- drop function public.schnittliste_speichern(text, jsonb, text), public.einsatz_speichern(jsonb, jsonb);
-- alter table public.kasse_status drop column betrag;
-- wurf_melden aus 20261224_wurf_spiel.sql wieder anlegen (create or replace)
