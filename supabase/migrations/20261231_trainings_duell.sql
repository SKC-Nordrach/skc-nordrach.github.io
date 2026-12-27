-- Migration „trainings_duell“ (vorbereitet am 27.12.2026)
-- Zwei Mitglieder fordern sich im Training heraus. Regeln (Daniel, 27.12.2026): Es zählt der erste Trainingstag, an dem beide einen
-- Durchgang mit 120 Wurf gespielt haben. Spielt nur einer, gibt es keine Wertung. Alle Mitglieder sehen die Duelle.
-- Fristen: 7 Tage zum Antworten, 14 Tage zum Spielen. Ändert keine vorhandenen Daten.
-- Rechte: Angenommene Duelle lesen alle Mitglieder, offene und abgelehnte Anfragen nur die beiden Beteiligten. Schreiben geht nur über
-- die Funktionen: herausfordern und zurückziehen kann man nur für sich selbst, antworten nur, wer gefragt ist.

create table public.duelle (
  id bigint generated always as identity primary key,
  von uuid not null references public.profiles(id) on update cascade on delete cascade,
  an uuid not null references public.profiles(id) on update cascade on delete cascade,
  erstellt timestamptz not null default now(),
  angenommen timestamptz,
  abgelehnt timestamptz,
  gemeldet smallint not null default 0,          -- schon verschickte Nachricht: 1 Anfrage, 2 angenommen, 3 Ergebnis
  check (von <> an),
  check (angenommen is null or abgelehnt is null)
);
create index duelle_von_idx on public.duelle (von);
create index duelle_an_idx on public.duelle (an);
alter table public.duelle enable row level security;
revoke all on table public.duelle from public, anon, authenticated, service_role;
grant select on table public.duelle to authenticated;
grant select, insert, update, delete on table public.duelle to service_role;
create policy "angenommene alle, anfragen nur beteiligte" on public.duelle for select to authenticated using (
  (select public.ist_mitglied()) and (angenommen is not null or (select auth.uid()) in (von, an)));

-- Stand jedes Duells, immer frisch aus den Trainingsergebnissen: Wird ein Ergebnis berichtigt, stimmt auch das Duell.
-- Es zählt der erste Durchgang des Tages, der nach dem Annehmen eingetragen wurde. security_invoker: Es gelten die Rechte dessen, der fragt.
create view public.duell_stand with (security_invoker = true) as
select d.id, d.von, d.an, d.erstellt, d.angenommen, d.gemeldet, t.datum as tag, t.ges_von, t.ges_an,
       case when d.angenommen is null then (d.erstellt at time zone 'Europe/Berlin')::date + 7 else f.ab + 14 end as frist,
       case when d.abgelehnt is not null then 'abgelehnt'
            when d.angenommen is null then case when d.erstellt > now() - interval '7 days' then 'angefragt' else 'abgelaufen' end
            when t.datum is not null then 'fertig'
            when (now() at time zone 'Europe/Berlin')::date <= f.ab + 14 then 'laeuft' else 'ohne' end as stand
  from public.duelle d
  cross join lateral (select (d.angenommen at time zone 'Europe/Berlin')::date as ab) f
  left join lateral (
    select a.datum, a.ges as ges_von, b.ges as ges_an
      from public.training_ergebnisse a join public.training_ergebnisse b on b.datum = a.datum
     where a.profile_id = d.von and b.profile_id = d.an and a.wurf = 120 and b.wurf = 120
       and a.datum between f.ab and f.ab + 14 and a.created_at >= d.angenommen and b.created_at >= d.angenommen
     order by a.datum, a.id, b.id limit 1) t on true;
revoke all on table public.duell_stand from public, anon, authenticated, service_role;
grant select on table public.duell_stand to authenticated, service_role;

create function public.duell_fordern(gegner uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare ich uuid := (select auth.uid());
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  if gegner is null or gegner = ich or not exists (select 1 from public.profiles p where p.id = gegner and p.konto and p.freigegeben) then
    raise exception 'Dieses Mitglied kannst du nicht herausfordern.';
  end if;
  perform pg_advisory_xact_lock(hashtext('duell'), hashtext(least(ich, gegner)::text || greatest(ich, gegner)::text));
  -- Eine Ablehnung gilt bis zum Ende der 7 Tage, damit niemand gleich noch einmal gefragt wird
  if exists (select 1 from public.duell_stand d where least(d.von, d.an) = least(ich, gegner) and greatest(d.von, d.an) = greatest(ich, gegner)
               and (d.stand in ('angefragt', 'laeuft') or d.stand = 'abgelehnt' and d.erstellt > now() - interval '7 days')) then
    raise exception 'Zwischen euch gibt es schon eine Anfrage oder ein laufendes Duell.';
  end if;
  insert into public.duelle (von, an) values (ich, gegner);
end $$;

create function public.duell_antworten(duell bigint, ja boolean) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  if ja is null then raise exception 'Die Antwort fehlt.'; end if;
  update public.duelle d set angenommen = case when ja then now() end, abgelehnt = case when not ja then now() end
   where d.id = duell and d.an = (select auth.uid()) and d.angenommen is null and d.abgelehnt is null and d.erstellt > now() - interval '7 days';
  if not found then raise exception 'Diese Anfrage ist nicht mehr offen.'; end if;
end $$;

create function public.duell_zurueckziehen(duell bigint) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.ist_mitglied() then raise exception 'Nur für Mitglieder.'; end if;
  delete from public.duelle d where d.id = duell and d.von = (select auth.uid()) and d.angenommen is null and d.abgelehnt is null;
  if not found then raise exception 'Diese Anfrage ist nicht mehr offen.'; end if;
end $$;

revoke all on function public.duell_fordern(uuid), public.duell_antworten(bigint, boolean), public.duell_zurueckziehen(bigint) from public, anon, authenticated, service_role;
grant execute on function public.duell_fordern(uuid), public.duell_antworten(bigint, boolean), public.duell_zurueckziehen(bigint) to authenticated;

-- Nachrichten: Anfrage an den Gefragten, Zusage an den Herausforderer, Ergebnis an beide. Jede nur einmal.
create function public.duell_faellig() returns setof public.duell_stand
language sql stable security definer set search_path to '' as $$
  select d.* from public.duell_stand d
   where (d.stand = 'angefragt' and d.gemeldet < 1 or d.stand = 'laeuft' and d.gemeldet < 2 or d.stand = 'fertig' and d.gemeldet < 3)
     and not exists (select 1 from public.einstellungen e where e.schluessel = 'push_aus' and e.wert @> '["duell"]')
$$;
create function public.duell_nachrichten() returns table (art text, an uuid, gegner text, eigen integer, fremd integer)
language plpgsql security definer set search_path to '' as $$
declare d public.duell_stand; v text; a text;
begin
  perform pg_advisory_xact_lock(hashtext('duell_nachrichten'));
  for d in select * from public.duell_faellig() f order by f.id loop
    update public.duelle x set gemeldet = case d.stand when 'angefragt' then 1 when 'laeuft' then 2 else 3 end where x.id = d.id;
    select trim(p.vorname || ' ' || p.nachname) into v from public.profiles p where p.id = d.von;
    select trim(p.vorname || ' ' || p.nachname) into a from public.profiles p where p.id = d.an;
    if d.stand = 'angefragt' then return query select 'anfrage', d.an, v, null::integer, null::integer;
    elsif d.stand = 'laeuft' then return query select 'zusage', d.von, a, null::integer, null::integer;
    else return query values ('ergebnis', d.von, a, d.ges_von, d.ges_an), ('ergebnis', d.an, v, d.ges_an, d.ges_von); end if;
  end loop;
end $$;
revoke all on function public.duell_faellig(), public.duell_nachrichten() from public, anon, authenticated, service_role;
grant execute on function public.duell_nachrichten() to service_role;

-- Alle 2 Minuten nachsehen, die Push-Funktion nur aufrufen, wenn etwas fällig ist.
select cron.schedule('duell-nachricht', '*/2 * * * *',
  $c$select public.cron_senden('push', '{"typ":"duell"}') where exists (select 1 from public.duell_faellig());$c$);

-- RÜCKNAHME:
-- select cron.unschedule('duell-nachricht');
-- drop function public.duell_nachrichten(), public.duell_faellig(), public.duell_fordern(uuid), public.duell_antworten(bigint, boolean), public.duell_zurueckziehen(bigint);
-- drop view public.duell_stand;
-- drop table public.duelle;
