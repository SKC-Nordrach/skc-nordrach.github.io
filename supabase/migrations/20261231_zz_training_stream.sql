-- Migration „training_stream“ (vorbereitet am 31.12.2026)
-- Training als nicht gelisteter Livestream: freiwillige Zustimmung je Mitglied und die Videos der letzten 14 Tage.
-- Der Streaming-PC streamt nur, wenn alle zugestimmt haben, die an dem Tag angemeldet sind oder spielen.
-- Ändert keine vorhandenen Daten, Tabellen oder Funktionen.

-- 1. Zustimmung: Eine Zeile heißt Ja, keine Zeile heißt Nein. Jeder sieht und ändert nur die eigene, auch der Vorstand nicht mehr
create table public.stream_zustimmung (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  seit timestamptz not null default now()
);
alter table public.stream_zustimmung enable row level security;
revoke all on public.stream_zustimmung from anon, authenticated;
grant select, delete on public.stream_zustimmung to authenticated;
grant insert (profile_id) on public.stream_zustimmung to authenticated;   -- das Datum setzt die Datenbank
create policy "eigene zustimmung lesen" on public.stream_zustimmung for select to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "selbst zustimmen" on public.stream_zustimmung for insert to authenticated
  with check ((select public.ist_mitglied()) and profile_id = (select auth.uid()));
create policy "selbst zurücknehmen" on public.stream_zustimmung for delete to authenticated
  using ((select public.ist_mitglied()) and profile_id = (select auth.uid()));

-- 2. Videos: Kennung bei YouTube, Beginn und Ende. Schreiben kann nur der Streaming-PC über die Funktion unten
create table public.training_videos (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{11}$'),
  datum date not null,
  beginn timestamptz not null,
  ende timestamptz
);
create index training_videos_datum on public.training_videos (datum);
alter table public.training_videos enable row level security;
revoke all on public.training_videos from anon, authenticated;
grant select on public.training_videos to authenticated;

-- 3. Wie viele an diesem Tag angemeldet sind, spielen oder gespielt haben und nicht zugestimmt haben (nur intern)
create function public.stream_ohne_zustimmung(tag date) returns integer
language sql stable security definer set search_path to '' as $$
  select count(*)::integer from (
    select t.profile_id::text as p from public.training t where t.datum = tag
    union select w.profile_id::text from public.wurf_durchgaenge w where w.datum = tag and w.art = 'training' and w.profile_id is not null
    union select n.value ->> 'p' from public.training_live l, jsonb_each(l.namen) n where l.datum = tag
    union select x.id::text from public.training_live l, jsonb_array_elements(l.stand -> 'bahnen') b, public.profiles x
      where l.datum = tag and coalesce(b ->> 'n', '') <> '' and lower(x.nachname || ', ' || x.vorname) = lower(b ->> 'n')
  ) a where a.p is not null and not exists (select 1 from public.stream_zustimmung z where z.profile_id::text = a.p) $$;
revoke all on function public.stream_ohne_zustimmung(date) from public, anon, authenticated;

-- 4. Sichtbar bleibt ein Video 14 Tage und nur, solange alle von diesem Tag zustimmen. Nimmt jemand zurück, ist es sofort weg
create function public.training_video_sichtbar(tag date) returns boolean
language sql stable security definer set search_path to '' as $$
  select tag >= (now() at time zone 'Europe/Berlin')::date - 14 and public.stream_ohne_zustimmung(tag) = 0 $$;
revoke all on function public.training_video_sichtbar(date) from public, anon;
grant execute on function public.training_video_sichtbar(date) to authenticated;
create policy "mitglieder lesen" on public.training_videos for select to authenticated
  using ((select public.ist_mitglied()) and public.training_video_sichtbar(datum));

-- 5. Der Streaming-PC meldet Videos und fragt, ob gestreamt werden darf. Er bekommt nur Anzahlen, keine Namen
create function public.training_stream(code text, neu jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare heute date := (now() at time zone 'Europe/Berlin')::date; ohne integer; aus jsonb;
begin
  perform public.liveticker_code_pruefen(code);
  if octet_length(neu::text) > 8000 or jsonb_typeof(coalesce(neu -> 'videos', '[]')) <> 'array' or jsonb_typeof(coalesce(neu -> 'geloescht', '[]')) <> 'array' then
    raise exception 'Die Meldung hat ein falsches Format.'; end if;
  insert into public.training_videos as v (id, datum, beginn, ende)
    select x ->> 'id', (to_timestamp((x ->> 'von')::bigint) at time zone 'Europe/Berlin')::date, to_timestamp((x ->> 'von')::bigint), to_timestamp((x ->> 'bis')::bigint)
      from jsonb_array_elements(coalesce(neu -> 'videos', '[]')) x
      where (x ->> 'von')::bigint between extract(epoch from now()) - 15 * 86400 and extract(epoch from now()) + 600
    on conflict (id) do update set beginn = excluded.beginn, datum = excluded.datum, ende = coalesce(excluded.ende, v.ende);
  delete from public.training_videos v where v.id in (select jsonb_array_elements_text(coalesce(neu -> 'geloescht', '[]')));
  ohne := public.stream_ohne_zustimmung(heute);
  select jsonb_build_object('angemeldet', count(*), 'ohne', ohne, 'erlaubt', count(*) > 0 and ohne = 0, 'von', min(t.uhrzeit), 'bis', max(t.uhrzeit),
      'videos', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'soll',
        case when v.datum < heute - 14 then 'weg' when public.stream_ohne_zustimmung(v.datum) > 0 then 'privat' else 'offen' end)), '[]') from public.training_videos v))
    into aus from public.training t where t.datum = heute;
  return aus;
end $$;
revoke all on function public.training_stream(text, jsonb) from public, authenticated;
grant execute on function public.training_stream(text, jsonb) to anon;   -- der PC meldet sich nur mit dem Code an

-- RÜCKNAHME:
-- drop function public.training_stream(text, jsonb); drop table public.training_videos; drop function public.training_video_sichtbar(date);
-- drop function public.stream_ohne_zustimmung(date); drop table public.stream_zustimmung;
