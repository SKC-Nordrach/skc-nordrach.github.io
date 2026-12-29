-- Migration „wurf_zeit“ (vorbereitet am 29.12.2026)
-- Zu jedem Durchgang Beginn, Ende und die Bahn, auf der begonnen wurde. Der Streaming-PC meldet das ab Fassung 9.
-- Ältere Fassungen melden weiter wie bisher, die drei Felder bleiben dann leer. Ändert keine vorhandenen Daten.

-- 1. Neue Felder. Rechte und Regeln (RLS) der Tabelle gelten weiter: Mitglieder lesen, schreiben kann nur die Funktion
alter table public.wurf_durchgaenge
  add column beginn timestamptz,                                      -- erster gewerteter Wurf
  add column ende timestamptz,                                        -- letzter Wurf
  add column bahn smallint check (bahn between 1 and 4);              -- Bahn des ersten Satzes, nur im Training

-- 2. Durchgang vom Streaming-PC annehmen: wie bisher, dazu die drei Felder. Rechte der Funktion bleiben, wie sie sind
create or replace function public.wurf_melden(code text, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; alt public.wurf_durchgaenge; pid uuid; treffer integer; tag date := (neu ->> 'datum')::date;
        heute date := (now() at time zone 'Europe/Berlin')::date; w jsonb; wahl uuid; wahl_von uuid;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'saetze') is distinct from 'array' or octet_length(neu::text) > 40000 then raise exception 'Der Durchgang hat ein falsches Format.'; end if;
  if tag is null or tag not between heute - 14 and heute then raise exception 'Der Durchgang ist zu alt.'; end if;
  -- Vom Admin gelöscht: kommt nicht wieder, außer es sind seitdem Würfe dazugekommen (gelöscht, während noch gespielt wurde).
  -- Kein Fehler, damit der PC den Durchgang als gemeldet abhakt. Die Sperre verhindert, dass Löschen und Melden sich überschneiden
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(neu ->> 'quelle', 0));
  if exists (select 1 from public.wurf_geloescht g where g.quelle = neu ->> 'quelle' and g.wurf >= (neu ->> 'wurf')::smallint) then return; end if;
  -- während des Spiels oder Trainings gewählter Name. Wer sich selbst gewählt hat, bekommt trotzdem „Deine Würfe sind da“,
  -- deshalb bleibt „von“ dann leer
  if coalesce(neu ->> 'name', '') = '' then
    if neu ->> 'art' = 'spiel' then
      select l.namen -> split_part(neu ->> 'quelle', '/', 2) into w from public.liveticker l where l.spiel_id = (neu ->> 'spiel')::bigint for update;
    else
      select l.namen -> split_part(neu ->> 'quelle', '/', 2) into w from public.training_live l
        where l.datum = tag and l.stand ->> 'id' = split_part(neu ->> 'quelle', '/', 1) for update;
    end if;
    select p.id into wahl from public.profiles p where p.id::text = w ->> 'p' and (p.freigegeben or not p.konto);
    select p.id into wahl_von from public.profiles p where p.id::text = w ->> 'v' and p.id <> wahl;
  end if;
  select * into alt from public.wurf_durchgaenge x where x.quelle = neu ->> 'quelle';
  insert into public.wurf_durchgaenge as w (quelle, art, datum, titel, name, wurf, ges, volle, abr, fw, spiel_id, beginn, ende, bahn)
    values (neu ->> 'quelle', neu ->> 'art', tag, coalesce(neu ->> 'titel', ''), coalesce(neu ->> 'name', ''), (neu ->> 'wurf')::smallint,
            (neu ->> 'ges')::integer, (neu ->> 'volle')::integer, (neu ->> 'abr')::integer, (neu ->> 'fw')::integer,
            (select s.id from public.spiele s where s.id = (neu ->> 'spiel')::bigint and s.heim),
            to_timestamp((neu ->> 'von')::bigint), to_timestamp((neu ->> 'bis')::bigint), (neu ->> 'bahn')::smallint)
    on conflict (quelle) do update set name = excluded.name, wurf = excluded.wurf, ges = excluded.ges, volle = excluded.volle,
      abr = excluded.abr, fw = excluded.fw, spiel_id = coalesce(excluded.spiel_id, w.spiel_id),
      beginn = coalesce(excluded.beginn, w.beginn), ende = coalesce(excluded.ende, w.ende), bahn = coalesce(excluded.bahn, w.bahn), aktualisiert = now()
    returning * into d;
  insert into public.wurf_details (durchgang_id, saetze) values (d.id, neu -> 'saetze')
    on conflict (durchgang_id) do update set saetze = excluded.saetze;
  if wahl is not null and d.profile_id is distinct from wahl then
    perform public.wurf_verknuepfen(d.id, wahl, wahl_von, false);
  -- Ein in der App gewählter Name bleibt, bis am PC ein anderer eingetragen wird
  elsif d.name <> '' and d.name is distinct from alt.name then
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
  delete from public.wurf_geloescht g where g.datum < heute - 14;   -- so alte Durchgänge nimmt die Funktion ohnehin nicht mehr an
  delete from public.wurf_details x using public.wurf_durchgaenge w where w.id = x.durchgang_id and w.datum < heute - 365;
end $$;

-- RÜCKNAHME:
-- wurf_melden aus 20261231_z_wurf_loeschen.sql wieder anlegen (create or replace), danach:
-- alter table public.wurf_durchgaenge drop column beginn, drop column ende, drop column bahn;
