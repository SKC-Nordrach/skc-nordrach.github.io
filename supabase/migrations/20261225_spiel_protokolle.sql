-- Migration „spiel_protokolle“ (vorbereitet am 25.12.2026)
-- Heimspiele nach dem Ende mit allen Sätzen und einzelnen Würfen beider Mannschaften, für Spielbericht und Wurfliste als PDF.
-- Gemeldet vom Programm am Streaming-PC mit dem vorhandenen Liveticker-Code. Ändert keine vorhandenen Daten.
-- Es löscht nichts von selbst: Nach Saisonende wird erst entfernt, wenn eine Sicherung in Google Drive bestätigt ist (Daniel, 25.12.2026).
-- Die Tabelle ist in der wöchentlichen und in der monatlichen Sicherung enthalten.

create table public.spiel_protokolle (
  spiel_id bigint primary key references public.spiele(id) on delete cascade,
  daten jsonb not null,
  aktualisiert timestamptz not null default now()
);
alter table public.spiel_protokolle enable row level security;
revoke all on table public.spiel_protokolle from public, anon, authenticated, service_role;
grant select on table public.spiel_protokolle to authenticated;
grant select, insert, update, delete on table public.spiel_protokolle to service_role;
create policy "mitglieder lesen" on public.spiel_protokolle for select to authenticated using ((select public.ist_mitglied()));
-- Kein Recht zum Schreiben: das geht nur über die Funktion darunter

create function public.spiel_protokoll_melden(code text, spiel bigint, neu jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  if jsonb_typeof(neu -> 'teams') is distinct from 'array' or jsonb_array_length(neu -> 'teams') <> 2 or octet_length(neu::text) > 30000 then
    raise exception 'Das Spielprotokoll hat ein falsches Format.';
  end if;
  if not exists (select 1 from public.spiele s where s.id = spiel and s.heim and s.anpfiff < now() + interval '3 hours') then
    raise exception 'Dieses Heimspiel gibt es nicht.';
  end if;
  if not exists (select 1 from public.spiele s where s.id = spiel and s.anpfiff > now() - interval '14 days') then
    raise exception 'Das Spiel ist zu alt.';
  end if;
  insert into public.spiel_protokolle (spiel_id, daten) values (spiel, neu)
    on conflict (spiel_id) do update set daten = excluded.daten, aktualisiert = now();
end $$;
revoke all on function public.spiel_protokoll_melden(text, bigint, jsonb) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.spiel_protokoll_melden(text, bigint, jsonb) to anon;

-- RÜCKNAHME:
-- drop function public.spiel_protokoll_melden(text, bigint, jsonb);
-- drop table public.spiel_protokolle;
