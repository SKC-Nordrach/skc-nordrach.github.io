-- Migration „lieder_ohne_link“ (vorbereitet am 28.12.2026)
-- Beim Lied für die Probewürfe wird nur noch der Name eingetragen, kein Link aus Spotify.
-- Die Tabelle „lieder“ ist noch leer, es gehen keine Eingaben verloren. Rechte und Regeln bleiben gleich.

-- 1. Die Kennung von Spotify entfällt, und mit ihr die Regel „Titel nur zusammen mit Kennung“
alter table public.lieder drop column spotify_id;

-- 2. Lieder für den Streaming-PC, jetzt ohne Kennung: [{"n": "Nachname, Vorname", "p": Platz in der Aufstellung (0 bis 5) oder null, "t": Name des Liedes}]
create or replace function public.liveticker_lieder(code text, spiel bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare aus jsonb;
begin
  perform public.liveticker_code_pruefen(code);
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and now() between s.anpfiff - interval '3 hours' and s.anpfiff + interval '12 hours') then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('n', left(p.nachname || ', ' || p.vorname, 40), 'p', a.position - 1, 't', l.titel)
                            order by a.position nulls last, p.nachname, p.vorname), '[]'::jsonb) into aus
    from public.lieder l join public.profiles p on p.id = l.profile_id and p.freigegeben
    left join public.aufstellung a on a.spiel_id = spiel and a.profile_id = l.profile_id and a.position between 1 and 6
    where l.titel is not null;
  return aus;
end $$;

-- RÜCKNAHME: alter table public.lieder add column spotify_id text; danach liveticker_lieder() aus 20261231_lieder.sql neu anlegen
