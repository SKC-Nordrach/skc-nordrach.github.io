-- Migration „cron_schluessel“ (vorbereitet am 25.12.2026)
-- Der interne Schlüssel für die automatischen Nachrichten entsteht in der Datenbank und liegt im Tresor (Vault).
-- Reihenfolge: 1. diese Migration, 2. Edge Functions „push“ und „training-erinnerung“ bereitstellen, 3. cron_jobs.sql ausführen.

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_schluessel', 'Aufruf der Edge Functions durch die Cron-Jobs');

-- Nur für die Cron-Jobs (laufen als postgres)
create function public.cron_senden(ziel text, inhalt jsonb) returns bigint
language sql security definer set search_path to '' as $$
  select net.http_post(
    url := 'https://ceernszwvpddpexnjmuj.supabase.co/functions/v1/' || ziel,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_schluessel')),
    body := inhalt);
$$;
-- Nur für die Edge Functions (service_role)
create function public.cron_pruefen(schluessel text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'cron_schluessel' and decrypted_secret = schluessel);
$$;
revoke all on function public.cron_senden(text, jsonb), public.cron_pruefen(text) from public, anon, authenticated, service_role;
grant execute on function public.cron_pruefen(text) to service_role;

-- RÜCKNAHME: vorige Fassung der Edge Functions und der Jobs wiederherstellen, danach
-- drop function public.cron_senden(text, jsonb), public.cron_pruefen(text);
-- delete from vault.secrets where name = 'cron_schluessel';
