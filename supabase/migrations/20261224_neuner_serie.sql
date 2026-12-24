-- Migration „neuner_serie“ (vorbereitet am 24.12.2026)
-- Längste Folge von Neunern je Durchgang. Sie steht bei den Summen, die alle Mitglieder lesen, und bleibt,
-- wenn die einzelnen Würfe nach einem Jahr gelöscht werden. Keine neuen Rechte, ändert keine vorhandenen Daten.

alter table public.wurf_durchgaenge add column serie smallint not null default 0 check (serie between 0 and 120);

-- Jede Neun zählt, auch im Abräumen auf das volle Bild. Mit jeder Bahn beginnt die Folge neu (daher je Satz eigene Nummern).
-- Aufeinanderfolgende Neuner haben denselben Abstand zu ihrer laufenden Nummer; ein nicht gesehener Wurf beendet die Folge
create function public.wurf_serie(saetze jsonb) returns smallint
language sql immutable set search_path to '' as $$
  select coalesce(max(f.laenge), 0)::smallint from (
    select count(*) as laenge from (
      select nr - row_number() over (order by nr) as folge from (
        select distinct s.ord * 1000 + (w ->> 'n')::int as nr
        from jsonb_array_elements(saetze) with ordinality s(satz, ord), 
             jsonb_array_elements(case when jsonb_typeof(s.satz) = 'array' then s.satz else '[]'::jsonb end) w
        where w ->> 'k' = '9') neuner) x
    group by folge) f
$$;

create function public.wurf_serie_setzen() returns trigger
language plpgsql set search_path to '' as $$
begin
  update public.wurf_durchgaenge set serie = public.wurf_serie(new.saetze) where id = new.durchgang_id;
  return null;
end $$;
revoke all on function public.wurf_serie(jsonb), public.wurf_serie_setzen() from public, anon, authenticated, service_role;
grant execute on function public.wurf_serie(jsonb) to service_role;

create trigger wurf_serie_setzen after insert or update of saetze on public.wurf_details
  for each row execute function public.wurf_serie_setzen();

-- Schon vorhandene Durchgänge nachtragen
update public.wurf_durchgaenge d set serie = public.wurf_serie(w.saetze) from public.wurf_details w where w.durchgang_id = d.id;

-- RÜCKNAHME:
-- drop trigger wurf_serie_setzen on public.wurf_details;
-- drop function public.wurf_serie_setzen(), public.wurf_serie(jsonb);
-- alter table public.wurf_durchgaenge drop column serie;
