-- Migration „gegner_bestwerte“ (vorbereitet am 28.12.2026)
-- Hoechste Ergebnisse der Spieler anderer Vereine aus den Schnittlisten des Verbands, damit der Liveticker sie bei Heimspielen zeigen kann.
-- Ohne Geburtsdaten. Die Tabelle liest niemand direkt, auch kein Mitglied: Der Streaming-PC bekommt mit seinem Code nur den Gast des Spiels.

create table public.gegner_bestwerte (
  verein text not null,
  name   text not null,
  best   smallint not null check (best between 1 and 1080),
  spiele smallint not null check (spiele > 0),
  stand  date not null,          -- Datum der Schnittliste
  primary key (verein, name)
);
alter table public.gegner_bestwerte enable row level security;   -- ohne Regel: kein Zugriff ueber die App
revoke all on public.gegner_bestwerte from public, anon, authenticated, service_role;

create function public.liveticker_gaeste(code text, spiel bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare gast text;
begin
  perform public.liveticker_code_pruefen(code);
  -- „SG Lahr X1“ ist die Mannschaft, „SG Lahr“ der Verein
  select regexp_replace(s.gegner, '\s+[A-Z]?[0-9]+$', '') into gast from public.spiele s
   where s.id = spiel and s.heim and s.anpfiff between now() - interval '12 hours' and now() + interval '14 days';
  if gast is null then return null; end if;
  return (select jsonb_build_object('stand', min(g.stand), 'spieler', coalesce(jsonb_object_agg(g.name, jsonb_build_array(g.best, g.spiele)), '{}'::jsonb))
            from public.gegner_bestwerte g where g.verein = gast);
end $$;
revoke all on function public.liveticker_gaeste(text, bigint) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_gaeste(text, bigint) to anon;

-- RUECKNAHME: drop function public.liveticker_gaeste(text, bigint); drop table public.gegner_bestwerte;
