-- Feste Trainingsplätze stehen schon, wenn die Umfrage sonntags um 12:00 Uhr öffnet.
-- Bisher öffnete die Umfrage um 12:00 Uhr und die festen Plätze folgten um 12:01 Uhr. In dieser Minute konnte jemand
-- anderes den letzten freien Platz nehmen. Jetzt läuft das Eintragen um 11:59 Uhr für die kommende Woche. Mitglieder
-- können sich dann noch nicht eintragen, das sperrt die Regel „training eintragen“ bis 12:00 Uhr (unverändert).
-- Neu ist nur die Bestimmung der Woche und die Uhrzeit. Verlegte und abgesagte Trainings gelten wie bisher.
create or replace function public.training_feste_eintragen(erzwingen boolean default false) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare t timestamp := now() at time zone 'Europe/Berlin'; regel date; tag date; aus boolean; p record; n integer := 0;
begin
  if erzwingen then
    regel := public.regel_trainingstag();   -- laufende Umfrage, z. B. nach einer zurückgenommenen Absage
  elsif extract(isodow from t) = 7 and t::time >= time '11:55' then
    regel := t::date + 2;                   -- Dienstag der kommenden Woche, auch kurz vor dem Öffnen der Umfrage
  else
    return 0;
  end if;
  select datum, ausfall into tag, aus from public.training_tage where regeltag = regel;
  if aus then return 0; end if;
  tag := coalesce(tag, regel);
  if exists (select 1 from public.training_fest_lauf where datum = tag) then return 0; end if;
  insert into public.training_fest_lauf(datum) values (tag);
  for p in select pr.id, pr.training_fest from public.profiles pr
           where pr.training_fest is not null and pr.rolle <> 'passiv' and (pr.freigegeben or not pr.konto)
             and not exists (select 1 from public.training tr where tr.datum = tag and tr.profile_id = pr.id) loop
    begin
      insert into public.training(datum, uhrzeit, profile_id) values (tag, p.training_fest, p.id) on conflict do nothing;
      if found then n := n + 1; end if;
    exception when others then null;  -- Uhrzeit schon voll: überspringen
    end;
  end loop;
  return n;
end $$;
revoke all on function public.training_feste_eintragen(boolean) from public, anon, authenticated, service_role;

-- Sonntags 11:59 Uhr deutscher Zeit (Winter 10:59 UTC, Sommer 9:59 UTC). Die Läufe danach (12:01, 12:59 Uhr) sind nur
-- Rückfall, falls der erste ausfällt; frühere Läufe beendet die Funktion sofort. Eingetragen wird je Training nur einmal.
select cron.schedule('training-feste-plaetze', '1,59 9,10,11 * * 0', $cron$
select public.training_feste_eintragen();
$cron$);
