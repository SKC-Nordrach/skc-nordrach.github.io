-- Bahnbelegung im Kegelstüble (02.01.2027)
--
-- Die Pächterin sieht im Kalender Training und Heimspiele und trägt Vermietungen ein, einmalig oder wöchentlich, je Bahn.
-- Training und Heimspiele werden NICHT gespeichert, sondern bei jedem Öffnen aus training_tage, Regeln und Spielplan berechnet.
--
-- Rechte: Lesen dürfen Pächter und Amtsträger, schreiben nur der Pächter. Die Notiz (Name, Telefon des Gastes)
-- bekommt nur der Pächter. Beide Tabellen sind für die App gesperrt, es geht nur über die drei Funktionen unten.
-- Der Pächter bekommt vom Verein nur Tag und Uhrzeit, keine Namen, keinen Gegner. Ein Pächter-Konto ohne Freigabe sieht weiter sonst nichts.
-- Die Notiz liegt im Schema „intern“: nicht über die Schnittstelle erreichbar und nicht in der wöchentlichen Datensicherung,
-- sonst bliebe sie dort länger als die 30 Tage liegen.

create table public.bahn_belegung (
  id bigint generated always as identity primary key,
  datum date not null check (datum between '2026-01-01' and '2099-12-31'),          -- bei Wiederholung der erste Tag
  von time not null,
  bis time not null,
  bahnen smallint[] not null check (cardinality(bahnen) between 1 and 4 and bahnen <@ '{1,2,3,4}'::smallint[]),
  anlass text not null check (char_length(anlass) between 1 and 60 and anlass !~ '[[:cntrl:]]'),
  woechentlich boolean not null default false,
  serie_bis date,                                   -- letzter Tag der Wiederholung, leer: läuft weiter
  ausnahmen date[] not null default '{}' check (cardinality(ausnahmen) <= 200),      -- Tage, an denen die Wiederholung ausfällt
  geaendert_am timestamptz not null default now(),
  check (bis > von),
  check (serie_bis is null or (woechentlich and serie_bis >= datum))
);
alter table public.bahn_belegung enable row level security;   -- keine Regel: über die Schnittstelle gesperrt
revoke all on table public.bahn_belegung from public, anon, authenticated;

create table intern.bahn_notiz (
  belegung_id bigint primary key references public.bahn_belegung(id) on delete cascade,
  notiz text not null check (char_length(notiz) between 1 and 300)
);
alter table intern.bahn_notiz enable row level security;
revoke all on table intern.bahn_notiz from public, anon, authenticated;

-- Alles für den Kalender in einer Antwort
create function public.bahn_kalender(p_von date, p_bis date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare paechter boolean := public.ist_paechter(); zeiten jsonb := public.training_regel() -> 'zeiten'; t_von time; t_bis time;
begin
  if not (paechter or public.ist_vorstand()) then raise exception 'Die Bahnbelegung sehen nur die Pächterin und Amtsträger.'; end if;
  if p_von is null or p_bis is null or p_bis < p_von or p_bis - p_von > 500 then raise exception 'Zeitraum ungültig'; end if;
  -- Training: von der ersten Uhrzeit bis eine Stunde nach der letzten
  select make_time(min(z::int), 0, 0), least(make_time(max(z::int), 0, 0) + interval '59 minutes', time '22:59') + interval '1 minute'
    into t_von, t_bis from jsonb_array_elements_text(zeiten) z;
  return jsonb_build_object(
    'training', coalesce((
      select jsonb_agg(jsonb_build_object('tag', x.tag, 'von', to_char(t_von, 'HH24:MI'), 'bis', to_char(t_bis, 'HH24:MI')) order by x.tag)
      from (select coalesce(tt.datum, d.di) as tag
            from (select g::date as di from generate_series(p_von - 7, p_bis + 7, interval '1 day') g where extract(isodow from g) = 2) d
            left join public.training_tage tt on tt.regeltag = d.di
            where not coalesce(tt.ausfall, false)) x
      where x.tag between p_von and p_bis), '[]'::jsonb),
    'spiele', coalesce((
      select jsonb_agg(jsonb_build_object('tag', s.a::date, 'beginn', to_char(s.a, 'HH24:MI')) order by s.a)
      from (select anpfiff at time zone 'Europe/Berlin' as a from public.spiele where heim and anpfiff is not null
            union all
            select anpfiff at time zone 'Europe/Berlin' from public.pokalspiele where not test and ort ~* '(nordrach|kegelst)') s
      where s.a::date between p_von and p_bis), '[]'::jsonb),
    'vermietet', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'datum', b.datum, 'von', to_char(b.von, 'HH24:MI'), 'bis', to_char(b.bis, 'HH24:MI'),
               'bahnen', to_jsonb(b.bahnen), 'anlass', b.anlass, 'woechentlich', b.woechentlich, 'serie_bis', b.serie_bis, 'ausnahmen', to_jsonb(b.ausnahmen))
               || case when paechter then jsonb_build_object('notiz', coalesce(n.notiz, '')) else '{}'::jsonb end order by b.datum, b.von)
      from public.bahn_belegung b left join intern.bahn_notiz n on n.belegung_id = b.id
      where b.datum <= p_bis and case when b.woechentlich then coalesce(b.serie_bis, p_von) >= p_von else b.datum >= p_von end), '[]'::jsonb));
end $$;

-- Anlegen (p_id leer) oder ändern, zusammen mit der Notiz
create function public.bahn_speichern(p_id bigint, p_datum date, p_von time, p_bis time, p_bahnen smallint[], p_anlass text,
  p_woechentlich boolean, p_serie_bis date, p_notiz text) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare nr bigint; b smallint[]; n text := btrim(coalesce(p_notiz, '')); a text := btrim(coalesce(p_anlass, '')); w boolean := coalesce(p_woechentlich, false);
begin
  if not public.ist_paechter() then raise exception 'Vermietungen trägt nur die Pächterin ein.'; end if;
  select array_agg(distinct x order by x) into b from unnest(p_bahnen) x where x between 1 and 4;
  if b is null then raise exception 'Bitte mindestens eine Bahn wählen.'; end if;
  if char_length(a) not between 1 and 60 then raise exception 'Bitte einen Anlass eintragen (höchstens 60 Zeichen).'; end if;
  if char_length(n) > 300 then raise exception 'Die Notiz ist zu lang.'; end if;
  if p_datum is null or p_von is null or p_bis is null then raise exception 'Bitte Tag und Uhrzeiten eintragen.'; end if;
  if p_bis <= p_von then raise exception 'Das Ende muss nach dem Beginn liegen.'; end if;
  if w and p_serie_bis < p_datum then raise exception 'Das Ende der Wiederholung liegt vor dem ersten Tag.'; end if;
  if p_id is null then
    if (select count(*) from public.bahn_belegung) >= 3000 then raise exception 'Es sind zu viele Einträge gespeichert.'; end if;
    insert into public.bahn_belegung (datum, von, bis, bahnen, anlass, woechentlich, serie_bis)
      values (p_datum, p_von, p_bis, b, a, w, case when w then p_serie_bis end) returning id into nr;
  else
    update public.bahn_belegung set datum = p_datum, von = p_von, bis = p_bis, bahnen = b, anlass = a, woechentlich = w,
        serie_bis = case when w then p_serie_bis end, geaendert_am = now(),
        ausnahmen = case when w and extract(isodow from datum) = extract(isodow from p_datum) then ausnahmen else '{}' end
      where id = p_id returning id into nr;
    if nr is null then raise exception 'Diesen Eintrag gibt es nicht mehr.'; end if;
  end if;
  if n = '' then delete from intern.bahn_notiz where belegung_id = nr;
  else insert into intern.bahn_notiz values (nr, n) on conflict (belegung_id) do update set notiz = excluded.notiz; end if;
  return nr;
end $$;

-- Ganz löschen oder (p_tag) bei einer Wiederholung nur einen Tag ausfallen lassen
create function public.bahn_loeschen(p_id bigint, p_tag date default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ist_paechter() then raise exception 'Vermietungen löscht nur die Pächterin.'; end if;
  if p_tag is null then delete from public.bahn_belegung where id = p_id;
  else update public.bahn_belegung set ausnahmen = ausnahmen || p_tag, geaendert_am = now()
    where id = p_id and woechentlich and p_tag >= datum and (p_tag - datum) % 7 = 0 and not p_tag = any(ausnahmen); end if;
  if not found then raise exception 'Diesen Eintrag gibt es nicht mehr.'; end if;
end $$;

revoke all on function public.bahn_kalender(date, date) from public, anon;
revoke all on function public.bahn_speichern(bigint, date, time, time, smallint[], text, boolean, date, text) from public, anon;
revoke all on function public.bahn_loeschen(bigint, date) from public, anon;
grant execute on function public.bahn_kalender(date, date) to authenticated;
grant execute on function public.bahn_speichern(bigint, date, time, time, smallint[], text, boolean, date, text) to authenticated;
grant execute on function public.bahn_loeschen(bigint, date) to authenticated;

-- Jede Nacht: Notizen 30 Tage nach dem (letzten) Termin löschen, ganze Einträge nach einem Jahr. Laufende Wiederholungen bleiben.
select cron.schedule('bahnbelegung-aufraeumen', '52 2 * * *', $cron$
delete from intern.bahn_notiz n using public.bahn_belegung b where b.id = n.belegung_id
  and case when b.woechentlich then b.serie_bis else b.datum end < current_date - 30;
delete from public.bahn_belegung b where case when b.woechentlich then b.serie_bis else b.datum end < current_date - 365;
$cron$);

-- RÜCKNAHME:
-- select cron.unschedule('bahnbelegung-aufraeumen');
-- drop function public.bahn_kalender(date, date); drop function public.bahn_loeschen(bigint, date);
-- drop function public.bahn_speichern(bigint, date, time, time, smallint[], text, boolean, date, text);
-- drop table intern.bahn_notiz; drop table public.bahn_belegung;
