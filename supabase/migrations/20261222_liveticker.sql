-- Migration „liveticker“ (vorbereitet am 22.12.2026)
-- Zwischenstand der Heimspiele von den Anzeigetafeln für Startseite, Spiele und Spielseite.
-- Das Programm am Streaming-PC meldet sich mit einem Code, den 1./2. Vorstand, 1./2. Sportwart oder Admin in der App erzeugen.
-- Mit dem Code kann man nur den Zwischenstand eines heutigen Heimspiels schreiben, sonst nichts lesen oder ändern.
-- Ändert keine vorhandenen Daten.

-- 1. Zwischenstand, eine Zeile je Spiel
create table public.liveticker (
  spiel_id bigint primary key references public.spiele(id) on delete cascade,
  stand jsonb not null,
  aktualisiert timestamptz not null default now()
);
alter table public.liveticker enable row level security;
revoke all on table public.liveticker from public, anon, authenticated, service_role;
grant select, delete on table public.liveticker to authenticated;
grant select, insert, update, delete on table public.liveticker to service_role;
create policy "mitglieder lesen" on public.liveticker for select to authenticated using ((select public.ist_mitglied()));
create policy "sportleitung löscht" on public.liveticker for delete to authenticated using ((select public.ist_sportleitung()));
-- Kein Recht zum Schreiben: das geht nur über liveticker_melden

-- 2. Der eine gültige Code. Gespeichert ist nur die Prüfsumme, sie ist für niemanden lesbar
create table public.liveticker_geraet (
  id boolean primary key default true check (id),
  pruefsumme bytea not null,
  erzeugt timestamptz not null default now(),
  zuletzt timestamptz
);
alter table public.liveticker_geraet enable row level security;
revoke all on table public.liveticker_geraet from public, anon, authenticated, service_role;
grant select (id, erzeugt, zuletzt), delete on table public.liveticker_geraet to authenticated;
create policy "sportleitung liest" on public.liveticker_geraet for select to authenticated using ((select public.ist_sportleitung()));
create policy "sportleitung löscht" on public.liveticker_geraet for delete to authenticated using ((select public.ist_sportleitung()));

-- 3. Neuen Code erzeugen (der alte gilt dann nicht mehr). Er wird nur dieses eine Mal angezeigt
create function public.liveticker_code() returns text
language plpgsql security definer set search_path to '' as $$
declare zeichen constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; zufall bytea := extensions.gen_random_bytes(16); code text := '';
begin
  if not public.ist_sportleitung() then raise exception 'Nur Vorstände und Sportwarte dürfen den Streaming-PC verbinden.'; end if;
  for i in 0..15 loop code := code || substr(zeichen, (get_byte(zufall, i) & 31) + 1, 1); end loop;
  insert into public.liveticker_geraet (id, pruefsumme) values (true, sha256(convert_to(code, 'UTF8')))
    on conflict (id) do update set pruefsumme = excluded.pruefsumme, erzeugt = now(), zuletzt = null;
  return regexp_replace(code, '(.{4})(?=.)', '\1-', 'g');
end $$;

-- Prüft den Code, nur für die beiden Funktionen darunter
create function public.liveticker_code_pruefen(code text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.liveticker_geraet set zuletzt = now()
   where pruefsumme = sha256(convert_to(regexp_replace(upper(left(code, 40)), '[^0-9A-Z]', '', 'g'), 'UTF8'));
  if not found then raise exception 'Der Code ist nicht gültig. Bitte in der App einen neuen erzeugen.'; end if;
end $$;

-- 4. Die nächsten Heimspiele zur Auswahl am Streaming-PC (stehen so auch im öffentlichen Spielplan)
create function public.liveticker_spiele(code text) returns table (id bigint, mannschaft smallint, gegner text, anpfiff timestamptz)
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  return query select s.id, s.mannschaft, s.gegner, s.anpfiff from public.spiele s
    where s.heim and s.anpfiff between now() - interval '12 hours' and now() + interval '21 days' order by s.anpfiff, s.mannschaft;
end $$;

-- 5. Zwischenstand melden
create function public.liveticker_melden(code text, spiel bigint, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu) is distinct from 'object' or octet_length(neu::text) > 8000 then raise exception 'Der Zwischenstand hat ein falsches Format.'; end if;
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim
                   and now() between s.anpfiff - interval '3 hours' and s.anpfiff + interval '12 hours') then
    raise exception 'Übertragen geht nur bei Heimspielen, ab 3 Stunden vor Beginn.';
  end if;
  insert into public.liveticker (spiel_id, stand) values (spiel, neu)
    on conflict (spiel_id) do update set stand = excluded.stand, aktualisiert = now();
  -- Alte Zwischenstände (mit Namen der Gegner) werden nicht aufgehoben
  delete from public.liveticker where aktualisiert < now() - interval '14 days';
end $$;

revoke all on function public.liveticker_code(), public.liveticker_code_pruefen(text), public.liveticker_spiele(text),
  public.liveticker_melden(text, bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.liveticker_code() to authenticated;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_spiele(text), public.liveticker_melden(text, bigint, jsonb) to anon;

-- 6. Zwischenstand und Prüfsumme gehören nicht in die Sicherungen: vorhandene Funktion, nur die Liste der Ausnahmen ist länger
create or replace function public.sicherung_anlegen() returns bigint
language plpgsql security definer set search_path to 'public' as $function$
declare t text; d jsonb := '{}'::jsonb; teil jsonb; neu bigint;
begin
  for t in select table_name from information_schema.tables
           where table_schema = 'public' and table_type = 'BASE TABLE'
             and table_name not in ('sicherungen','push_abos','kalender_token','training_fest_lauf','push_log','automatik_lauf','aenderungen','app_nutzung','liveticker','liveticker_geraet')
           order by table_name loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into teil;
    d := d || jsonb_build_object(t, teil);
  end loop;
  insert into public.sicherungen(daten, groesse) values (d, length(d::text)) returning id into neu;
  delete from public.sicherungen where id not in (select id from public.sicherungen order by am desc limit 12);
  return neu;
end $function$;

-- RÜCKNAHME:
-- drop function public.liveticker_melden(text, bigint, jsonb), public.liveticker_spiele(text), public.liveticker_code_pruefen(text), public.liveticker_code();
-- drop table public.liveticker, public.liveticker_geraet;
-- (sicherung_anlegen kann so bleiben, die beiden Namen in der Liste stören nicht)
