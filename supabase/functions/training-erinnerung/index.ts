// Supabase Edge Function "training-erinnerung": erinnert Trainierende 1 Stunde nach ihrer Trainingszeit an ihr Ergebnis.
// Aufruf nur per Cron (Job "training-ergebnis", stündlich) mit Header x-cron-secret; { test: true } zeigt nur die Empfänger, ohne zu senden.
// Empfänger: wer heute in der Trainingsumfrage für die vorige volle Stunde steht (17 Uhr -> Push um 18 Uhr usw.) und für heute
// noch kein Ergebnis eingetragen hat. Verlegte Trainings ziehen in der Tabelle training mit um, abgesagte sind dort gelöscht.
// Abschaltbar: vereinsweit über einstellungen.push_aus, persönlich über profiles.push_aus (jeweils "training_ergebnis").
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const ART = "training_ergebnis";
const antwort = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), { status, headers: { "Content-Type": "application/json" } });

function berlin(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", hour: "2-digit", hour12: false, day: "2-digit", month: "2-digit", year: "numeric",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { h: Number(p.hour) % 24, iso: `${p.year}-${p.month}-${p.day}` };
}

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const geheim = req.headers.get("x-cron-secret");
  if (!geheim || !(await admin.rpc("cron_pruefen", { schluessel: geheim })).data) return antwort({ fehler: "Falsches Cron-Geheimnis" }, 403);
  const body = await req.json().catch(() => ({}));
  const test = body.test === true;
  const r = await bearbeite(body, test, admin);
  // Letzten Lauf für den Admin-Tab merken (Tabelle automatik_lauf)
  if (!test) try {
    const d = await r.clone().json(), jetzt = new Date().toISOString(), ok = r.status < 400;
    await admin.from("automatik_lauf").upsert({ typ: ART, aufruf: jetzt, ok,
      ...(ok ? { zuletzt: jetzt, ergebnis: JSON.stringify(d).slice(0, 400) } : { fehler_am: jetzt, fehler_text: String(d.fehler ?? r.status).slice(0, 300) }) });
  } catch { /* Protokoll darf den Versand nie stören */ }
  return r;
});

// deno-lint-ignore no-explicit-any
async function bearbeite(body: any, test: boolean, admin: any): Promise<Response> {
  try {
    const b = berlin();
    const stunde = test && body.stunde ? Number(body.stunde) : b.h - 1;
    const { data: e, error: e0 } = await admin.from("einstellungen").select("wert").eq("schluessel", "push_aus").maybeSingle();
    if (e0) throw e0;
    if (Array.isArray(e?.wert) && e.wert.includes(ART) && !test) return antwort({ abgeschaltet: ART });

    const [{ data: da, error: e1 }, { data: fertig, error: e2 }] = await Promise.all([
      admin.from("training").select("profile_id").eq("datum", b.iso).eq("uhrzeit", stunde),
      admin.from("training_ergebnisse").select("profile_id").eq("datum", b.iso),
    ]);
    if (e1 || e2) throw e1 ?? e2;
    const hat = new Set((fertig ?? []).map((x: { profile_id: string }) => x.profile_id));
    const an: string[] = [...new Set<string>((da ?? []).map((x: { profile_id: string }) => x.profile_id))].filter((id) => !hat.has(id));
    if (!an.length) return antwort({ stunde, eingetragen: da?.length ?? 0, empfaenger: 0 });

    const { data: alle, error: e3 } = await admin.from("push_abos")
      .select("endpoint, profile_id, p256dh, auth, profiles!inner(freigegeben, push_aus)").eq("profiles.freigegeben", true).in("profile_id", an);
    if (e3) throw e3;
    // deno-lint-ignore no-explicit-any
    const abos = (alle ?? []).filter((a: any) => !((a.profiles as unknown as { push_aus?: string[] })?.push_aus ?? []).includes(ART));
    if (test) return antwort({ stunde, eingetragen: da?.length ?? 0, empfaenger: an.length, geraete: abos.length });

    // Pro Tag und Trainingszeit nur einmal senden
    const { error: e4 } = await admin.from("meldungen").insert({ schluessel: `training-ergebnis-${b.iso}-${stunde}` });
    if (e4) { if (e4.code === "23505") return antwort({ stunde, schon_gesendet: true }); throw e4; }

    // Absenderangabe fest eingetragen: Apple lehnt den Wert aus dem Secret VAPID_SUBJECT ab (enthält Leerraum, BadJwtToken)
    webpush.setVapidDetails("https://skc-nordrach.github.io",
      Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);
    const nutzlast = JSON.stringify({ titel: "🎳 Trainingsergebnis eintragen",
      text: `Wie lief dein Training um ${stunde} Uhr? Trag dein Ergebnis kurz in der App ein.`, url: "./?tab=training&sub=schnitt" });
    let gesendet = 0, entfernt = 0, fehler = 0;
    const erreicht = new Set<string>(), gescheitert = new Set<string>();
    // deno-lint-ignore no-explicit-any
    await Promise.all(abos.map(async (a: any) => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, nutzlast, { TTL: 43200 });
        gesendet++; erreicht.add(a.profile_id);
      } catch (x) {
        gescheitert.add(a.profile_id);
        const code = (x as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) { await admin.from("push_abos").delete().eq("endpoint", a.endpoint); entfernt++; }
        else fehler++;
      }
    }));
    const mitAbo = new Set<string>((alle ?? []).map((a: { profile_id: string }) => a.profile_id)), angeschrieben = new Set<string>(abos.map((a: { profile_id: string }) => a.profile_id));
    try { await admin.from("push_log").insert({ art: ART, quelle: "automatisch", titel: "🎳 Trainingsergebnis eintragen", gesendet, entfernt, fehler, empfaenger: {
      erreicht: [...erreicht], fehler: [...gescheitert].filter((x) => !erreicht.has(x)), abgewaehlt: [...mitAbo].filter((x) => !angeschrieben.has(x)), ohne: an.filter((x) => !mitAbo.has(x)) } });
    } catch { /* Protokoll darf den Versand nie stören */ }
    return antwort({ stunde, empfaenger: an.length, gesendet, entfernt, fehler });
  } catch (x) {
    return antwort({ fehler: String((x as Error)?.message ?? x) }, 500);
  }
}
