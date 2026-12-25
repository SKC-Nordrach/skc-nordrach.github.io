-- Migration „pokal“ (vorbereitet am 25.12.2026)
-- Südbadischer Pokal: eigene Tabelle für Pokalspiele mit dem Zwischenstand vom Programm am Streaming-PC.
-- Getrennt von den Ligaspielen, zählt also nicht für Schnitt, Einsätze oder Festspielen.
-- Pokalspiele legen 1./2. Vorstand, 1./2. Sportwart und Admin an. Test-Pokalspiele sieht und bearbeitet nur der Admin.
-- Der Streaming-PC weist sich mit demselben Code aus wie beim Liveticker und kann nur den Zwischenstand eines laufenden Pokalspiels schreiben.
-- Ändert keine vorhandenen Daten.

-- 1. Pokalspiele
create table public.pokalspiele (
  id bigint generated always as identity primary key,
  anpfiff timestamptz not null,
  runde text not null default '' check (length(runde) <= 40),
  ort text not null default '' check (length(ort) <= 60),
  mannschaften smallint[] not null default '{1}' check (mannschaften in ('{1}', '{2}', '{1,2}')),   -- unsere Pokal-Mannschaften, beide zusammen gibt es nur im Finale
  gegner jsonb not null default '[]' check (octet_length(gegner::text) <= 1000 and coalesce(jsonb_path_match(gegner,   -- bis zu drei: [{"n": Mannschaft, "l": Liga}]
    'strict $.type() == "array" && $.size() <= 3 && !exists($[*] ? (!(@.n.type() == "string" && @.l.type() == "string") || (@.n.type() == "string" && @.l.type() == "string") is unknown))', '{}', true), false)),
  test boolean not null default false,
  stand jsonb,
  aktualisiert timestamptz
);
alter table public.pokalspiele enable row level security;
revoke all on table public.pokalspiele from public, anon, authenticated, service_role;
-- stand und aktualisiert schreibt nur pokal_melden, test lässt sich nachträglich nicht ändern
grant select, delete, insert (anpfiff, runde, ort, mannschaften, gegner, test), update (anpfiff, runde, ort, mannschaften, gegner) on table public.pokalspiele to authenticated;
grant select, insert, update, delete on table public.pokalspiele to service_role;
create policy "mitglieder lesen, test nur admin" on public.pokalspiele for select to authenticated
  using ((not test and (select public.ist_mitglied())) or (select public.ist_admin()));
create policy "sportleitung legt an" on public.pokalspiele for insert to authenticated
  with check ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()));
create policy "sportleitung ändert" on public.pokalspiele for update to authenticated
  using ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()))
  with check ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()));
create policy "sportleitung löscht" on public.pokalspiele for delete to authenticated
  using ((not test and (select public.ist_sportleitung())) or (select public.ist_admin()));

-- 2. Die nächsten Pokalspiele zur Auswahl am Streaming-PC. Dabei verschwinden die Namen der anderen Vereine aus alten Ständen (nach 14 Tagen)
create function public.pokal_spiele(code text) returns table (id bigint, anpfiff timestamptz, runde text, test boolean, mannschaften smallint[], gegner jsonb)
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  update public.pokalspiele p set stand = jsonb_set(p.stand, '{namenlos}', 'true') || jsonb_build_object('vereine', (
      select jsonb_agg(case when v.x ->> 'n' ilike '%nordrach%' then v.x
                            else jsonb_set(v.x, '{s}', (select coalesce(jsonb_agg(s.x - 'n' order by s.nr), '[]') from jsonb_array_elements(v.x -> 's') with ordinality s(x, nr))) end order by v.nr)
        from jsonb_array_elements(p.stand -> 'vereine') with ordinality v(x, nr)))
   where p.aktualisiert < now() - interval '14 days' and p.stand is not null and not p.stand ? 'namenlos';
  return query select p.id, p.anpfiff, p.runde, p.test, p.mannschaften, p.gegner from public.pokalspiele p
    where p.anpfiff between now() - interval '12 hours' and now() + interval '21 days' order by p.anpfiff, p.id;
end $$;

-- 3. Zwischenstand melden
create function public.pokal_melden(code text, spiel bigint, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  if octet_length(neu::text) > 8000 or not coalesce(jsonb_path_match(neu,
       'strict $.vereine.type() == "array" && $.vereine.size() >= 1 && $.vereine.size() <= 4 && !exists($.vereine[*] ? (@.type() != "object" || @.s.type() != "array")) && !exists($.vereine[*].s[*] ? (@.type() != "object"))',
       '{}', true), false) then
    raise exception 'Der Zwischenstand hat ein falsches Format.';
  end if;
  update public.pokalspiele p set stand = neu, aktualisiert = now()
   where p.id = spiel and now() between p.anpfiff - interval '3 hours' and p.anpfiff + interval '12 hours';
  if not found then raise exception 'Übertragen geht nur bei Pokalspielen, ab 3 Stunden vor Beginn.'; end if;
end $$;

revoke all on function public.pokal_spiele(text), public.pokal_melden(text, bigint, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.pokal_spiele(text), public.pokal_melden(text, bigint, jsonb) to anon;

-- RÜCKNAHME:
-- drop function public.pokal_melden(text, bigint, jsonb), public.pokal_spiele(text);
-- drop table public.pokalspiele;
