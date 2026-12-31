-- Migration „training_stream“ (vorbereitet am 31.12.2026)
-- Training als nicht gelisteter Livestream: Kennungen der Videos aus den letzten 14 Tagen, gemeldet vom Streaming-PC.
-- Ändert keine vorhandenen Daten, Tabellen oder Funktionen.

-- 1. Videos: Kennung bei YouTube, Beginn und Ende. Mitglieder lesen sie 14 Tage lang, schreiben kann nur der Streaming-PC über die Funktion unten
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
create policy "mitglieder lesen" on public.training_videos for select to authenticated
  using ((select public.ist_mitglied()) and datum >= (now() at time zone 'Europe/Berlin')::date - 14);

-- 2. Der Streaming-PC meldet Videos. Er erfährt, wie viele heute angemeldet sind (keine Namen) und welche Videos er löschen soll
create function public.training_stream(code text, neu jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare heute date := (now() at time zone 'Europe/Berlin')::date;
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
  return jsonb_build_object(
    'angemeldet', (select count(*) from public.training t where t.datum = heute),
    'weg', (select coalesce(jsonb_agg(v.id), '[]') from public.training_videos v where v.datum < heute - 14));
end $$;
revoke all on function public.training_stream(text, jsonb) from public, authenticated;
grant execute on function public.training_stream(text, jsonb) to anon;   -- der PC meldet sich nur mit dem Code an

-- RÜCKNAHME:
-- drop function public.training_stream(text, jsonb); drop table public.training_videos;
