// Supabase Edge Function "kontakt-push": meldet dem Admin eine neue Anfrage aus dem Kontaktformular der Homepage.
// Mit { typ: "bahn" } (bahn_anfrage_senden()) geht der Push stattdessen nur an die Pächterin des Kegelstüble, auch wenn sie kein Mitglied ist.
// Mit { typ: "neues", id } (kegelstueble_neues_speichern()) geht die Meldung an alle freigegebenen Mitglieder, die die Push-Art
// „kegelstueble“ nicht abgeschaltet haben (vereinsweit einstellungen.push_aus, persönlich profiles.push_aus).
// Mit { typ: "mitglied" } (interesse_senden()) erfährt der Admin, dass jemand Interesse am Verein hat.
// Aufruf nur aus der Datenbank (kontakt_senden() über cron_senden, Header x-cron-secret). Der Push geht nur an den Admin
// (Entscheidung 01.01.2027) und enthält nichts aus der Anfrage. Eigene kleine Funktion, damit "push" unberührt bleibt.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const antwort = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const cron = req.headers.get("x-cron-secret");
    if (!cron || !(await admin.rpc("cron_pruefen", { schluessel: cron })).data) return antwort({ fehler: "Falsches Cron-Geheimnis" }, 403);
    const body = await req.json().catch(() => ({}));
    const bahn = body.typ === "bahn", neues = body.typ === "neues", wer = admin.from("profiles").select("id");
    // Meldung aus dem Kegelstüble: Der Text kommt aus der Datenbank, nicht aus dem Aufruf
    let meldung: { titel: string; text: string } | null = null;
    if (neues) {
      const { data: e, error: f3 } = await admin.from("einstellungen").select("wert").eq("schluessel", "push_aus").maybeSingle();
      if (f3) throw f3;
      if (((e?.wert ?? []) as string[]).includes("kegelstueble")) return antwort({ gesendet: 0, grund: "Push-Art abgeschaltet" });
      const { data: m, error: f4 } = await admin.from("kegelstueble_neues").select("titel, text").eq("id", body.id).maybeSingle();
      if (f4) throw f4;
      if (!m) return antwort({ gesendet: 0, grund: "Meldung gelöscht" });
      meldung = m;
    }
    const { data: admins, error: f1 } = await (neues ? admin.from("profiles").select("id, push_aus").eq("freigegeben", true) : bahn ? wer.or("amt.eq.paechter,paechter.eq.true") : wer.eq("admin", true).eq("freigegeben", true));
    if (f1) throw f1;
    const ab = (x: { push_aus?: string[] | null }) => neues && (x.push_aus ?? []).includes("kegelstueble");
    const alle = (admins ?? []) as { id: string; push_aus?: string[] | null }[], abgewaehlt = alle.filter(ab).map((x) => x.id);
    const an = alle.filter((x) => !ab(x)).map((x) => x.id);
    if (!an.length) return antwort({ gesendet: 0, grund: neues ? "keine Empfänger" : bahn ? "keine Pächterin" : "kein Admin" });
    const { data: abos, error: f2 } = await admin.from("push_abos").select("endpoint, profile_id, p256dh, auth").in("profile_id", an);
    if (f2) throw f2;
    if (body.test) return antwort({ an: an.length, abos: (abos ?? []).length });
    // Absenderangabe wie in "push" fest eingetragen (Apple lehnt den Wert aus dem Secret ab)
    webpush.setVapidDetails("https://skc-nordrach.github.io", Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);
    const titel = meldung ? `🍽️ ${meldung.titel}` : body.typ === "mitglied" ? "🙋 Jemand möchte Mitglied werden" : bahn ? "🎳 Neue Anfrage: Bahn mieten" : "📬 Neue Anfrage über die Homepage";
    const nutzlast = JSON.stringify(meldung ? { titel, text: meldung.text || "Neues aus dem Kegelstüble", url: "./?tab=profil&seite=kegelstueble" } : bahn ? { titel, text: "Jemand möchte im Kegelstüble kegeln. Tippen, um die Anfrage zu sehen.", url: "./?tab=kegelstueble&sub=anfragen" } : { titel, text: body.typ === "mitglied" ? "Die Meldung kam über die Homepage. Unter Verein → Vorstand ansehen und antworten." : "Jemand hat das Kontaktformular ausgefüllt. Unter Verein → Vorstand ansehen und antworten.", url: "./?tab=vorstand&sub=anfragen" });
    let gesendet = 0, entfernt = 0, fehler = 0;
    const erreicht = new Set<string>();
    // deno-lint-ignore no-explicit-any
    await Promise.all((abos ?? []).map(async (a: any) => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, nutzlast, { TTL: 86400, urgency: "high" });
        gesendet++; erreicht.add(a.profile_id);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        console.error("push abgelehnt", code ?? "ohne Status");
        if (code === 404 || code === 410) { await admin.from("push_abos").delete().eq("endpoint", a.endpoint); entfernt++; }
        else fehler++;
      }
    }));
    try {
      await admin.from("push_log").insert({ art: neues ? "kegelstueble" : bahn ? "bahn" : "kontakt", quelle: "automatisch", von: null, titel, gesendet, entfernt, fehler,
        empfaenger: { erreicht: [...erreicht], fehler: [], abgewaehlt, ohne: an.filter((id: string) => !(abos ?? []).some((a: { profile_id: string }) => a.profile_id === id)) } });
    } catch { /* Protokoll darf den Versand nie stören */ }
    return antwort({ gesendet, entfernt, fehler });
  } catch (e) {
    return antwort({ fehler: String((e as Error).message ?? e) }, 500);
  }
});
