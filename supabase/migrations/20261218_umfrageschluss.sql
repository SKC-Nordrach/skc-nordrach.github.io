-- Trainingsumfrage: Eintragen nur, solange die Umfrage offen ist (Roadmap P2.6).
-- Gleiche Regel wie in der App (js/logic.js, umfrageOffen): offen ab Sonntag 12 Uhr bis zur letzten
-- Trainingszeit am Trainingstag (normal Dienstag 20 Uhr; verlegte Tage aus training_tage zählen).
-- Austragen bleibt wie bisher möglich. Die festen Plätze trägt training_feste_eintragen() ohne diese Prüfung ein.
create or replace function public.training_umfrage_offen(jetzt timestamptz default now())
returns boolean language sql stable set search_path = public as $$
  with n as (select (jetzt at time zone 'Europe/Berlin') as t),
  r as (select (case when extract(isodow from t) = 7 and t::time >= time '12:00'
                     then t::date else date_trunc('week', t)::date - 1 end) + 2 as regeltag from n),
  d as (select coalesce((select datum from public.training_tage tt, r where tt.regeltag = r.regeltag and not tt.ausfall),
                        (select regeltag from r)) as tag),
  z as (select coalesce((select max(x::int) from jsonb_array_elements_text(public.training_regel() -> 'zeiten') x), 20) as letzte)
  select n.t::date < d.tag or (n.t::date = d.tag and extract(hour from n.t) < z.letzte) from n, d, z
$$;
revoke all on function public.training_umfrage_offen(timestamptz) from public, anon;
grant execute on function public.training_umfrage_offen(timestamptz) to authenticated;

drop policy if exists "training eintragen" on public.training;
create policy "training eintragen" on public.training as permissive for insert to authenticated
  with check ((( select ist_mitglied() as ist_mitglied) and (profile_id = ( select auth.uid() as uid))
    and (datum = aktueller_trainingstag()) and (not training_faellt_aus()) and public.training_umfrage_offen()));
