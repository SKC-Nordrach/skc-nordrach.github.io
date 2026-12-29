-- Migration „liveticker_aufstellung“ (ausgeführt am 29.12.2026)
-- Der Streaming-PC holt zu einem Heimspiel die Aufstellung, die in der App eingetragen ist, damit am PC niemand die Namen abtippen muss.
-- Nur lesen, ändert keine Daten und keine vorhandene Funktion. Zugang wie bei den übrigen Liveticker-Funktionen: nur mit dem Code des Streaming-PCs.
-- Liefert nur Platz und Name, keine Notizen, keine Fahrer, keine Kontaktdaten. {"1": "Nachname, Vorname", ..., "7": Ersatz}

create function public.liveticker_aufstellung(code text, spiel bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  -- dieselben Spiele, die der PC auch zur Auswahl bekommt (liveticker_spiele)
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and s.anpfiff between now() - interval '12 hours' and now() + interval '21 days') then return null; end if;
  return (select coalesce(jsonb_object_agg(a.position::text, left(p.nachname || ', ' || p.vorname, 40)), '{}'::jsonb)
            from public.aufstellung a join public.profiles p on p.id = a.profile_id where a.spiel_id = spiel);
end $$;

revoke all on function public.liveticker_aufstellung(text, bigint) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_aufstellung(text, bigint) to anon;

-- RÜCKNAHME: drop function public.liveticker_aufstellung(text, bigint);
