-- Migration „liveticker_bestwerte“ (vorbereitet am 27.12.2026)
-- Der Streaming-PC fragt die Bestwerte aus Ligaspielen ab, damit er „Neue Bestleistung“ einblenden kann.
-- Nur lesen, ändert keine Daten. Zugang wie bei den übrigen Liveticker-Funktionen: nur mit dem Code des Streaming-PCs.
-- Liefert Namen und Kegel, die in der App alle Mitglieder sehen. Keine Beträge, keine Kontaktdaten, nicht die eigene Angabe im Profil.

create function public.liveticker_bestwerte(code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform public.liveticker_code_pruefen(code);
  return jsonb_build_object(
    -- je Spieler: höchstes Ergebnis über 120 Wurf und Zahl der Ligaspiele
    'spieler', (select coalesce(jsonb_object_agg(x.name, jsonb_build_array(x.best, x.spiele)), '{}'::jsonb) from (
        select a.name, max(a.best) as best, greatest(sum(a.frueher), sum(a.jetzt)) as spiele from (
          select h.name, max(h.max) as best, sum(h.sp) as frueher, 0 as jetzt from public.vereins_historie h group by h.name
          union all
          select e.name, max(e.ges), 0, count(*) from public.ergebnisse e where e.gewertet and e.bahnen = 4 group by e.name) a
        group by a.name having max(a.best) > 0) x),
    -- je Mannschaft und Größe („1-6“, „3-4“), eine 4er-Mannschaft wird nie mit einer 6er verglichen
    'mannschaft', (select coalesce(jsonb_object_agg(y.art, y.best), '{}'::jsonb) from (
        select b.mannschaft || '-' || case when g.n <= 4 then 4 else 6 end as art, max(b.holz_wir) as best
        from public.spielberichte b
        join (select e.bericht_id, count(*) as n from public.ergebnisse e where e.gewertet group by e.bericht_id) g on g.bericht_id = b.id
        where b.mannschaft is not null and b.holz_wir > 0 group by 1) y));
end $$;

revoke all on function public.liveticker_bestwerte(text) from public, anon, authenticated, service_role;
-- anon: das Programm hat kein App-Konto, es weist sich mit dem Code aus
grant execute on function public.liveticker_bestwerte(text) to anon;

-- RÜCKNAHME: drop function public.liveticker_bestwerte(text);
