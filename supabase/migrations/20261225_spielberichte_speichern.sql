-- Migration „spielberichte_speichern“ (vorbereitet am 25.12.2026)
-- Speichert alle Spielberichte eines Uploads samt Einzelergebnissen in einem Schritt: entweder alles oder nichts.
-- Vorher hat die App erst gelöscht und dann neu geschrieben, bei einem Netzabbruch dazwischen fehlten Ergebnisse.
-- Ohne „security definer“: es gelten weiter die RLS-Regeln der Tabellen (schreiben nur Amtsträger außer Kassenprüfern).
-- Ändert keine Daten und keine Tabellen. Zuerst ausführen, danach die App übernehmen, die sie benutzt.

create or replace function public.spielberichte_speichern(berichte jsonb) returns void
language plpgsql set search_path to 'public' as $$
declare b jsonb; neu bigint;
begin
  if not ist_vorstand() then raise exception 'Nur Amtsträger dürfen Spielberichte speichern.'; end if;
  if jsonb_typeof(berichte) is distinct from 'array' or jsonb_array_length(berichte) = 0 then raise exception 'Spielberichte fehlen.'; end if;
  for b in select * from jsonb_array_elements(berichte) loop
    if jsonb_typeof(b->'ergebnisse') is distinct from 'array' or jsonb_array_length(b->'ergebnisse') = 0 then
      raise exception 'Im Spielbericht fehlen die Einzelergebnisse.';
    end if;
    delete from spielberichte where ks_spiel_id = b->>'ks_spiel_id';   -- Einzelergebnisse werden mitgelöscht
    insert into spielberichte (ks_spiel_id, datum, spieltag, liga, mannschaft, heim, gegner, hochgeladen_von,
        holz_wir, holz_gegner, sp_wir, sp_gegner, mp_wir, mp_gegner, tp_wir, tp_gegner)
      select r.ks_spiel_id, r.datum, r.spieltag, coalesce(r.liga, ''), r.mannschaft, r.heim, coalesce(r.gegner, ''), auth.uid(),
        r.holz_wir, r.holz_gegner, r.sp_wir, r.sp_gegner, r.mp_wir, r.mp_gegner, r.tp_wir, r.tp_gegner
      from jsonb_populate_record(null::spielberichte, b) r
      returning id into neu;
    insert into ergebnisse (bericht_id, name, gewertet, volle, abr, fw, ges, bahnen)
      select neu, r.name, r.gewertet, r.volle, r.abr, r.fw, r.ges, r.bahnen
      from jsonb_populate_recordset(null::ergebnisse, b->'ergebnisse') r;
  end loop;
end $$;
revoke all on function public.spielberichte_speichern(jsonb) from public, anon, service_role;
grant execute on function public.spielberichte_speichern(jsonb) to authenticated;

-- RÜCKNAHME: drop function public.spielberichte_speichern(jsonb);
