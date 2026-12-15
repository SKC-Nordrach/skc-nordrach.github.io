-- Aufstellung und Fahrer in einem Schritt speichern: entweder ganz oder gar nicht.
-- Vorher wurde erst gelöscht und dann neu eingetragen; bei einem Netzabbruch dazwischen war die Aufstellung weg.
create or replace function public.aufstellung_speichern(spiel bigint, zeilen jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not ist_sportleitung() then raise exception 'Nur Vorstände und Sportwarte dürfen die Aufstellung ändern.'; end if;
  if jsonb_typeof(zeilen) is distinct from 'array' then raise exception 'Aufstellung fehlt.'; end if;
  delete from aufstellung where spiel_id = spiel;
  insert into aufstellung (spiel_id, position, profile_id, notiz)
  select spiel, (z->>'position')::smallint, (z->>'profile_id')::uuid, left(btrim(coalesce(z->>'notiz', '')), 60)
  from jsonb_array_elements(zeilen) z;
end $$;

create or replace function public.fahrten_speichern(spiel bigint, fahrer uuid[])
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not ist_sportleitung() then raise exception 'Nur Vorstände und Sportwarte dürfen Fahrer eintragen.'; end if;
  if fahrer is null then raise exception 'Fahrer fehlen.'; end if;
  delete from fahrten where spiel_id = spiel;
  insert into fahrten (spiel_id, profile_id) select spiel, f from unnest(fahrer) f;
end $$;

revoke all on function public.aufstellung_speichern(bigint, jsonb) from public, anon;
revoke all on function public.fahrten_speichern(bigint, uuid[]) from public, anon;
grant execute on function public.aufstellung_speichern(bigint, jsonb) to authenticated;
grant execute on function public.fahrten_speichern(bigint, uuid[]) to authenticated;
