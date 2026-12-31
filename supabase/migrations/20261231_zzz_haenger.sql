-- Migration „haenger“ (vorbereitet am 31.12.2026)
-- Wie oft je Bahn Kegel von Hand gelöst werden mussten, gezählt vom Streaming-PC (ab der Fassung mit „Hänger heute“).
-- Eine Zeile je Tag, ohne Namen. Lesen dürfen alle freigeschalteten Mitglieder. Ändert keine vorhandenen Daten.

-- 1. Tabelle
create table public.bahn_haenger (
  datum date primary key,
  wuerfe integer[] not null check (cardinality(wuerfe) = 4 and 0 <= all (wuerfe)),   -- gespielte Würfe auf Bahn 1 bis 4
  haenger jsonb not null check (jsonb_typeof(haenger) = 'array'),                    -- [{"b": Bahn, "z": Unixzeit, "d": Sekunden, "n": Wurf, "hand": true, "a": "t" Training oder "w" Wettkampf, "s": Spiel}]
  aktualisiert timestamptz not null default now()
);
alter table public.bahn_haenger enable row level security;
revoke all on table public.bahn_haenger from public, anon, authenticated, service_role;
grant select on table public.bahn_haenger to authenticated;
grant select, insert, update, delete on table public.bahn_haenger to service_role;
create policy "mitglieder lesen" on public.bahn_haenger for select to authenticated using ((select public.ist_mitglied()));
-- Kein Recht zum Schreiben: das geht nur über haenger_melden

-- 2. Einen Tag vom Streaming-PC annehmen. Er meldet immer den ganzen Tag, so kommen auch Berichtigungen an
create function public.haenger_melden(code text, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare tag date; heute date := (now() at time zone 'Europe/Berlin')::date; liste jsonb;
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'haenger') is distinct from 'array' or jsonb_typeof(neu -> 'wuerfe') is distinct from 'array'
     or octet_length(neu::text) > 20000 then raise exception 'Die Hänger haben ein falsches Format.'; end if;
  tag := (neu ->> 'tag')::date;
  if tag is null or tag not between heute - 14 and heute then raise exception 'Der Tag ist zu alt.'; end if;
  -- nur die bekannten Felder, alles als Zahl
  select coalesce(jsonb_agg(jsonb_build_object('b', (h ->> 'b')::smallint, 'z', (h ->> 'z')::bigint, 'd', (h ->> 'd')::integer,
      'n', (h ->> 'n')::smallint, 'hand', coalesce((h ->> 'hand')::boolean, false),
      'a', case when h ->> 'a' in ('t', 'w') then h ->> 'a' end, 's', (h ->> 's')::bigint) order by (h ->> 'z')::bigint), '[]'::jsonb)
    into liste from jsonb_array_elements(neu -> 'haenger') h;
  if exists (select 1 from jsonb_array_elements(liste) h where (h ->> 'b')::smallint not between 1 and 4 or h ->> 'b' is null or h ->> 'z' is null) then
    raise exception 'Die Hänger haben ein falsches Format.'; end if;
  insert into public.bahn_haenger (datum, wuerfe, haenger)
    values (tag, array(select w::integer from jsonb_array_elements_text(neu -> 'wuerfe') with ordinality x(w, nr) order by nr), liste)
    on conflict (datum) do update set wuerfe = excluded.wuerfe, haenger = excluded.haenger, aktualisiert = now();
end $$;
revoke all on function public.haenger_melden(text, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.haenger_melden(text, jsonb) to anon;

-- Zurücknehmen:
-- drop function public.haenger_melden(text, jsonb); drop table public.bahn_haenger;
