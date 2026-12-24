-- Migration „wurf_spiel“ (vorbereitet am 24.12.2026)
-- Verbindet Durchgänge aus Heimspielen mit dem Spiel, damit die Würfe direkt beim Spiel stehen, auch bei zwei Heimspielen am selben Tag.
-- Keine neuen Rechte, ändert keine vorhandenen Daten.

alter table public.wurf_durchgaenge add column spiel_id bigint references public.spiele(id) on delete set null;
create index wurf_durchgaenge_spiel_idx on public.wurf_durchgaenge (spiel_id);

-- Vorhandene Funktion, neu ist nur das Spiel (spiel_id); ohne Angabe oder bei unbekanntem Spiel bleibt es leer
create or replace function public.wurf_melden(code text, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare d public.wurf_durchgaenge; alt_name text; alt_wurf smallint; pid uuid; treffer integer; tag date := (neu ->> 'datum')::date;
        heute date := (now() at time zone 'Europe/Berlin')::date;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'saetze') is distinct from 'array' or octet_length(neu::text) > 40000 then raise exception 'Der Durchgang hat ein falsches Format.'; end if;
  if tag is null or tag not between heute - 14 and heute then raise exception 'Der Durchgang ist zu alt.'; end if;
  select x.name, x.wurf into alt_name, alt_wurf from public.wurf_durchgaenge x where x.quelle = neu ->> 'quelle';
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
  if d.name <> '' and d.name is distinct from alt_name then
    select count(*), min(p.id::text)::uuid into treffer, pid from public.profiles p
      where lower(p.nachname || ', ' || p.vorname) = lower(d.name) and (p.freigegeben or not p.konto);
    if treffer = 1 then perform public.wurf_verknuepfen(d.id, pid, null, coalesce(alt_wurf < 120, false)); end if;
  elsif d.profile_id is not null and d.wurf = 120 and alt_wurf < 120 then   -- schon vor dem letzten Wurf zugeordnet
    perform public.wurf_verknuepfen(d.id, d.profile_id, d.zugeordnet_von, true);
  elsif d.ergebnis_neu then
    update public.training_ergebnisse t set ges = d.ges, volle = d.volle, abr = d.abr, fw = d.fw where t.id = d.ergebnis_id;
  end if;
  -- Aufräumen: nicht zugeordnete nach 14 Tagen, einzelne Würfe nach einem Jahr
  delete from public.wurf_durchgaenge x where x.profile_id is null and x.datum < heute - 14;
  delete from public.wurf_details x using public.wurf_durchgaenge w where w.id = x.durchgang_id and w.datum < heute - 365;
end $$;

-- RÜCKNAHME:
-- wurf_melden aus 20261224_wurfauswertung.sql wieder anlegen (create or replace), danach:
-- alter table public.wurf_durchgaenge drop column spiel_id;
