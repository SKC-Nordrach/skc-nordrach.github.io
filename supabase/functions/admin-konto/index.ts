// Supabase Edge Function "admin-konto": der Admin setzt das Passwort eines Mitglieds zurück; die Vorstandschaft lehnt eine Registrierung ab.
// Aufruf zum Ablehnen: { aktion: "ablehnen", profile_id } entfernt das Anmeldekonto einer Person, die noch nicht freigegeben ist.
// Aufruf aus der App: { aktion: "passwort", profile_id }. „Verify JWT“ aus, die Funktion prüft selbst: angemeldet, freigegeben und Admin.
// Antwort: Login-E-Mail und ein zufälliges Startpasswort (wird nur einmal angezeigt, nirgends gespeichert).
// Beim nächsten Anmelden verlangt die App ein eigenes Passwort (user_metadata.pw_neu).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const antwort = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

// 12 gut lesbare Zeichen (ohne 0/O, 1/l/I) in Vierergruppen, gleichverteilt
function startpasswort() {
  const z = "abcdefghjkmnpqrstuvwxyz23456789", aus: string[] = [];
  while (aus.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && aus.length < 12) aus.push(z[b % z.length]);
  return [0, 4, 8].map((i) => aus.slice(i, i + 4).join("")).join("-");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const body = await req.json().catch(() => ({}));
    const { data: u } = await admin.auth.getUser((req.headers.get("Authorization") ?? "").replace("Bearer ", ""));
    if (!u?.user) return antwort({ fehler: "Nicht angemeldet" }, 401);
    const { data: ich } = await admin.from("profiles").select("admin, freigegeben, rolle, amt").eq("id", u.user.id).maybeSingle();
    // Registrierung ablehnen: das Anmeldekonto einer noch nie freigegebenen Person entfernen. Darf, wer auch freigeben darf (wie ist_vorstand() in der Datenbank)
    if (body.aktion === "ablehnen") {
      const AEMTER = ["vorstand1", "vorstand2", "sportwart1", "sportwart2", "kassierer", "schriftfuehrer", "eventmanager"];
      if (!ich?.freigegeben || !(ich.admin || ich.rolle === "vorstand" || AEMTER.includes(ich.amt ?? ""))) return antwort({ fehler: "Nur die Vorstandschaft darf Anfragen ablehnen" }, 403);
      const { data: z } = await admin.from("profiles").select("id, konto, freigegeben, admin, amt, rolle").eq("id", String(body.profile_id ?? "")).maybeSingle();
      if (!z?.konto || z.freigegeben || z.admin || z.amt || z.rolle === "vorstand" || z.id === u.user.id) return antwort({ fehler: "Das ist keine offene Anfrage" }, 400);
      const { error } = await admin.auth.admin.deleteUser(z.id);
      if (error && !/not found/i.test(error.message)) throw error;
      await admin.from("aenderungen").insert({ wer: u.user.id, tabelle: "konto", aktion: "abgelehnt", neu: { profile_id: z.id } });
      return antwort({ ok: true });
    }
    if (!ich?.admin || !ich.freigegeben) return antwort({ fehler: "Nur der Admin darf Passwörter zurücksetzen" }, 403);
    if (body.aktion !== "passwort") return antwort({ fehler: "Unbekannte Aktion" }, 400);
    if (body.profile_id === u.user.id) return antwort({ fehler: "Das eigene Passwort lässt sich hier nicht zurücksetzen" }, 400);
    const { data: p } = await admin.from("profiles").select("id, konto").eq("id", String(body.profile_id ?? "")).maybeSingle();
    if (!p?.konto) return antwort({ fehler: "Dieses Mitglied hat kein App-Konto" }, 404);
    const { data: alt, error: e0 } = await admin.auth.admin.getUserById(p.id);
    if (e0 || !alt?.user) return antwort({ fehler: "Anmeldekonto nicht gefunden" }, 404);
    const passwort = startpasswort();
    const { error } = await admin.auth.admin.updateUserById(p.id, { password: passwort, user_metadata: { ...alt.user.user_metadata, pw_neu: true } });
    if (error) throw error;
    await admin.from("aenderungen").insert({ wer: u.user.id, tabelle: "konto", aktion: "passwort", neu: { profile_id: p.id } });
    return antwort({ email: alt.user.email, passwort });
  } catch (e) {
    return antwort({ fehler: String((e as Error)?.message ?? e) }, 500);
  }
});
