-- Migration „lieder“ (vorbereitet am 27.12.2026)
-- Eigenes Lied für die Probewürfe: Jedes Mitglied wählt in der App ein Lied bei Spotify (Kennung und Titel, keine Musik).
-- Es gilt für alle Heimspiele, bis das Mitglied ein anderes wählt. Wer aufgestellt ist, wird je Spieltag einmal gefragt. Der Streaming-PC holt die Lieder mit dem vorhandenen Code.
-- Rechte: lesen alle Mitglieder, ändern nur das eigene, entfernen auch Vorstände, Sportwarte und Admin.
-- Ändert keine vorhandenen Daten.

-- 1. Ein Lied je Mitglied (ohne Lied, wenn nur die Frage weggetippt wurde)
create table public.lieder (
  profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade,
  spotify_id text check (spotify_id ~ '^[A-Za-z0-9]{22}$'),
  titel text check (length(titel) between 1 and 100 and titel = btrim(titel) and titel !~ '[[:cntrl:]]'),
  -- Für diesen Spieltag ist die Frage auf der Startseite beantwortet oder weggetippt, z. B. 2026/2027-12
  gefragt text check (gefragt ~ '^\d{4}/\d{4}-\d{1,2}$'),
  geaendert timestamptz not null default now(),
  check ((spotify_id is null) = (titel is null))
);
alter table public.lieder enable row level security;
revoke all on table public.lieder from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.lieder to authenticated;
grant select, insert, update, delete on table public.lieder to service_role;
create policy "mitglieder lesen" on public.lieder for select to authenticated using ((select public.ist_mitglied()));
create policy "eigenes eintragen" on public.lieder for insert to authenticated
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigenes ändern" on public.lieder for update to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()))
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "eigenes entfernen, sportleitung jedes" on public.lieder for delete to authenticated
  using (((select public.ist_mitglied()) and profile_id = (select auth.uid())) or (select public.ist_sportleitung()));

-- 2. Lieder für den Streaming-PC: [{"n": "Nachname, Vorname", "p": Platz in der Aufstellung (0 bis 5) oder null, "t": Titel, "id": Kennung}]
-- Nur mit gültigem Code und nur rund um ein Heimspiel (wie liveticker_melden), sonst null.
-- Auch Mitglieder ohne Platz, falls kurzfristig jemand einspringt: Am PC gilt der Name, der dort steht
create function public.liveticker_lieder(code text, spiel bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare aus jsonb;
begin
  perform public.liveticker_code_pruefen(code);
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and now() between s.anpfiff - interval '3 hours' and s.anpfiff + interval '12 hours') then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('n', left(p.nachname || ', ' || p.vorname, 40), 'p', a.position - 1, 't', l.titel, 'id', l.spotify_id)
                            order by a.position nulls last, p.nachname, p.vorname), '[]'::jsonb) into aus
    from public.lieder l join public.profiles p on p.id = l.profile_id and p.freigegeben
    left join public.aufstellung a on a.spiel_id = spiel and a.profile_id = l.profile_id and a.position between 1 and 6
    where l.spotify_id is not null;
  return aus;
end $$;
revoke all on function public.liveticker_lieder(text, bigint) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_lieder(text, bigint) to anon;

-- 3. Wer sein Konto löscht, dessen Lied verschwindet: vorhandene Funktion, neu ist nur die Zeile mit „lieder“
create or replace function public.konto_geloescht() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  delete from public.push_abos where profile_id = old.id;
  delete from public.lieder where profile_id = old.id;
  update public.profiles set konto = false, freigegeben = false, rolle = 'spieler', amt = null, admin = false where id = old.id;
  return old;
end $$;

-- RÜCKNAHME:
-- konto_geloescht ohne die Zeile „delete from public.lieder“ neu anlegen, dann:
-- drop function public.liveticker_lieder(text, bigint); drop table public.lieder;
