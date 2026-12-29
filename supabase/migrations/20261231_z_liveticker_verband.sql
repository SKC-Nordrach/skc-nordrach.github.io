-- Migration „liveticker_verband“ (29.12.2026)
-- Der Streaming-PC holt sich Passnummern, Altersklassen und den Spielplan des Verbands selbst, statt dass jemand Dateien kopiert.
-- Nur Nordrach und die Gaeste der Heimspiele, keine Geburtsdaten. Der Inhalt wird getrennt eingetragen und steht nie im Repository.
-- Die Tabelle liegt ausserhalb von „public“: Die App und ihre Schnittstelle erreichen sie nicht, und sie kommt nicht in die Sicherungen.

create schema intern;
revoke all on schema intern from public, anon, authenticated, service_role;

create table intern.verband (
  art    text primary key check (art in ('spieler', 'spielplan')),
  inhalt text not null,          -- eine Zeile je Spieler oder Spiel
  am     timestamptz not null default now()
);
alter table intern.verband enable row level security;   -- ohne Regel: niemand liest direkt
revoke all on intern.verband from public, anon, authenticated, service_role;

-- bekannt: {"spieler": Pruefsumme, "spielplan": Pruefsumme} vom PC. Zurueck kommt nur, was sich geaendert hat: {"spieler": {"stand", "inhalt"}}
create function public.liveticker_verband(code text, bekannt jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  return (select coalesce(jsonb_object_agg(v.art, jsonb_build_object('stand', md5(v.inhalt), 'inhalt', v.inhalt)), '{}'::jsonb)
            from intern.verband v where md5(v.inhalt) is distinct from bekannt->>v.art);
end $$;
revoke all on function public.liveticker_verband(text, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_verband(text, jsonb) to anon;

-- RUECKNAHME: drop function public.liveticker_verband(text, jsonb); drop table intern.verband; drop schema intern;
