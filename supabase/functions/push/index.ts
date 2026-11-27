// Supabase Edge Function "push": verschickt Web-Push-Nachrichten an die App.
// Aufruf 1: aus der App durch den Vorstand  -> { titel, text, url, an?: [profile_id] }
// Aufruf 2: per Cron am Sonntag             -> { typ: "training" } mit Header x-cron-secret
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const antwort = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function berlin(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", weekday: "short", hour: "2-digit", hour12: false, day: "2-digit", month: "2-digit",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { wd: p.weekday, h: Number(p.hour) % 24, tag: p.day, monat: p.month };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const body = await req.json().catch(() => ({}));
  let titel = "", text = "", url = "./", an: string[] | null = null;

  const cron = req.headers.get("x-cron-secret");
  if (cron) {
    if (cron !== Deno.env.get("CRON_SECRET")) return antwort({ fehler: "Falsches Cron-Geheimnis" }, 403);
    const b = berlin();
    // Cron läuft um 10 und 11 Uhr UTC: nur senden, wenn es in Deutschland Sonntag 12 Uhr ist
    if (body.typ !== "training" || b.wd !== "Sun" || b.h !== 12) return antwort({ uebersprungen: true, berlin: b });
    const di = berlin(new Date(Date.now() + 2 * 864e5));
    titel = "Trainingsumfrage ist offen";
    text = `Dienstag, ${di.tag}.${di.monat}.: Trag dich für 17, 18, 19 oder 20 Uhr ein (max. 4 pro Uhrzeit).`;
    url = "./?tab=training";
  } else {
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return antwort({ fehler: "Nicht angemeldet" }, 401);
    const { data: p } = await admin.from("profiles").select("rolle, freigegeben").eq("id", u.user.id).single();
    if (!p?.freigegeben || p.rolle !== "vorstand") return antwort({ fehler: "Nur der Vorstand darf Push senden" }, 403);
    titel = String(body.titel ?? "SKC Nordrach").slice(0, 80);
    text = String(body.text ?? "").slice(0, 200);
    url = String(body.url ?? "./");
    an = Array.isArray(body.an) ? body.an : null;
  }

  let q = admin.from("push_abos").select("endpoint, p256dh, auth, profiles!inner(freigegeben)").eq("profiles.freigegeben", true);
  if (an) q = q.in("profile_id", an);
  const { data: abos, error } = await q;
  if (error) return antwort({ fehler: error.message }, 500);

  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") ?? "mailto:vorstand@example.com",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );
  const nutzlast = JSON.stringify({ titel, text, url });
  let gesendet = 0, entfernt = 0, fehler = 0;
  await Promise.all((abos ?? []).map(async (a) => {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, nutzlast, { TTL: 86400 });
      gesendet++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await admin.from("push_abos").delete().eq("endpoint", a.endpoint); entfernt++; }
      else fehler++;
    }
  }));
  return antwort({ gesendet, entfernt, fehler });
});
