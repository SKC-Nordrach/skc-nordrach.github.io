// Supabase Edge Function "push": verschickt Web-Push-Nachrichten an die App.
// Aufruf 1: aus der App durch den Vorstand  -> { titel, text, url, an?: [profile_id] }
// Der Admin bekommt zusätzlich jede Push, die an mehrere Personen geht (auch als passives Mitglied), nicht aber Einzelnachrichten
// und Termin-Erinnerungen nur, wenn seine eigene Antwort fehlt, die Montags-Erinnerung (rueckmeldung) nur ohne eigene Absage
// Aufruf 2: per Cron                        -> { typ: "training" | "erinnerung" } mit Header x-cron-secret
//   training:   Sonntag 12 Uhr, an alle außer Passiven
//   erinnerung: täglich 18 Uhr, an die Aufgestellten der Spiele von morgen
//   rueckmeldung: Montag 18 Uhr, an alle Aktiven mit Konto ohne Absage: „du bist eingeplant, wer nicht kann, sagt mit Grund ab“
//   geburtstag: täglich 8 Uhr, Geburtstage (nur mit Einwilligung) und runde Vereinsjubiläen an alle
//   berichte_neu: an den Vorstand, wenn neue Spielberichte zum Prüfen bereitliegen
//   abruf_fehler: an den Vorstand, wenn der automatische Tabellenabruf fehlschlägt
//   aufgaben:   täglich 8 Uhr, an alle Amtsträger (Vorstandschaft) für offene Aufgaben (2 Tage vorher und am Fälligkeitstag)
//   stau:       alle 15 Minuten; ab 60 Min. vor bis zur Abfahrt zu Auswärtsspielen Fahrzeit bei TomTom prüfen, ab 10 Min. mehr Push an die Aufgestellten; Ergebnis steht in der Tabelle verkehr (Anzeige auf der Seite des Spiels)
//   termin_erinnerung: alle 15 Minuten; fällige Erinnerungen (erinnerung_am) an Termine ohne Antwort und einzeln an die Eingeteilten eines Arbeitseinsatzes
//   wuerfe:     alle 2 Minuten, wenn etwas fällig ist; „Deine Würfe sind da“ nach dem Durchgang, Empfänger bestimmt wurf_nachrichten()
//   spieltag:   täglich 7 Uhr, an die Aufgestellten der heutigen Spiele (Treffpunkt/Abfahrt, Wetter, Fahrzeit laut TomTom)
//   news_geplant: alle 5 Minuten, wenn eine geplante Nachricht fällig ist: veröffentlicht sie und schickt auf Wunsch den Push an alle
//   tabellen:   an den Vorstand, wenn Tabellen vom Wochenende fehlen (derzeit kein Cron-Job eingeplant)
// Aufruf 3: aus der App durch jedes Mitglied -> { typ: "absage", saison, spieltag, profile_id }
//   meldet dem Vorstand, wenn ein Aufgestellter absagt
// Aufruf 3b: aus der App durch einen Aufgestellten -> { typ: "notiz", spiel } meldet seine Notiz an Vorstände, Sportwarte und die Mitspieler
// Jede Art (body.typ bzw. body.art bei Pushs aus der App) kann der Admin unter Verwaltung abschalten (einstellungen.push_aus).
// Aufruf 4: aus der App durch einen noch nicht Freigeschalteten -> { typ: "registrierung" }
//   meldet dem Vorstand die neue Registrierung (höchstens einmal pro Tag)
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const antwort = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const MANNSCHAFTEN: Record<number, string> = { 1: "Männer 1", 2: "Mixed 1", 3: "Mixed 2" };
// Ämter: alle außer Kassenprüfer bekommen Vorstands-Pushs, Aufstellungssachen nur Vorstände und Sportwarte (rolle "vorstand" = Altbestand)
const AMT_V = ["vorstand1", "vorstand2", "sportwart1", "sportwart2", "kassierer", "schriftfuehrer", "eventmanager"];
const AMT_S = ["vorstand1", "vorstand2", "sportwart1", "sportwart2"];
type Person = { id: string; rolle?: string; amt?: string | null; admin?: boolean; freigegeben?: boolean };
const istAmt = (l: Person | null | undefined, liste = AMT_V) => !!l && !!l.freigegeben && (!!l.admin || l.rolle === "vorstand" || liste.includes(l.amt ?? ""));

function berlin(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
    day: "2-digit", month: "2-digit", year: "numeric",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { wd: p.weekday, h: Number(p.hour) % 24, min: p.minute, tag: p.day, monat: p.month, jahr: p.year,
    iso: `${p.year}-${p.month}-${p.day}`, zeit: `${p.hour}:${p.minute}` };
}
// Treffpunkt für Auswärtsfahrten (Hansjakob-Halle / Kegelstüble Nordrach, Im Dorf 29)
const START = { lat: 48.398517, lon: 8.079627 };
// Wetterbeschreibung zu den WMO-Codes von Open-Meteo
const WETTER = (c: number) => c === 0 ? "sonnig" : c <= 2 ? "leicht bewölkt" : c === 3 ? "bewölkt" : c <= 48 ? "Nebel" : c <= 57 ? "Nieselregen"
  : c <= 67 ? "Regen" : c <= 77 ? "Schnee" : c <= 82 ? "Regenschauer" : c <= 86 ? "Schneeschauer" : "Gewitter";
// Abfahrt = Spielbeginn - 1 Stunde - Fahrtzeit, auf 15 Minuten abgerundet
const abfahrt = (anpfiff: string, minuten: number) => {
  const ms = new Date(anpfiff).getTime() - (60 + minuten) * 60000;
  return new Date(Math.floor(ms / 900000) * 900000);
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const body = await req.json().catch(() => ({}));
  const r = await bearbeite(req, body, admin);
  // Letzten automatischen Lauf für den Admin-Tab merken (Tabelle automatik_lauf); r.status 403 = falsches Geheimnis
  if (req.headers.get("x-cron-secret") && r.status !== 403 && !body.test && !body.spiel && body.typ) {
    try {
      const d = await r.clone().json(), jetzt = new Date().toISOString(), ok = r.status < 400 && !d.fehler;
      // Ein übersprungener Lauf (falsche Stunde bei Sommer- oder Winterzeit) merkt nur den Aufruf: „ok“ bleibt, sonst würde er einen Fehler des echten Laufs überdecken
      if (ok && d.uebersprungen) await admin.from("automatik_lauf").update({ aufruf: jetzt }).eq("typ", String(body.typ));
      else await admin.from("automatik_lauf").upsert({ typ: String(body.typ), aufruf: jetzt, ok,
        ...(ok ? { zuletzt: jetzt, ergebnis: JSON.stringify(d).slice(0, 400) } : { fehler_am: jetzt, fehler_text: String(d.fehler ?? r.status).slice(0, 300) }) });
    } catch { /* Protokoll darf den Versand nie stören */ }
  }
  return r;
});

// deno-lint-ignore no-explicit-any
async function bearbeite(req: Request, body: any, admin: any): Promise<Response> {
  // Trainingszeiten und Plätze aus den Einstellungen
  const regel = async () => (await admin.rpc("training_regel")).data ?? { zeiten: [17, 18, 19, 20], max: 4 };
  // Treffpunkte: Vorgaben wie in js/config.js, der Admin kann sie in der App ändern (einstellungen, Schlüssel "orte")
  const treffpunkte = async () => {
    const { data } = await admin.from("einstellungen").select("wert").eq("schluessel", "orte").maybeSingle();
    return { heim: String(data?.wert?.heim ?? "").trim() || "Kegelstüble", auswaerts: String(data?.wert?.auswaerts ?? "").trim() || "Hansjakob-Halle" };
  };
  // für das Push-Protokoll
  const protokoll = { art: String(body.art ?? body.typ ?? ""), quelle: req.headers.get("x-cron-secret") ? "automatisch" : body.jetzt === true ? "manuell" : "app", von: null as string | null };
  // Absenderangabe fest eingetragen: Apple lehnt den Wert aus dem Secret VAPID_SUBJECT ab (enthält Leerraum, BadJwtToken)
  webpush.setVapidDetails(
    "https://skc-nordrach.github.io",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );

  // Verschickt eine Nachricht an alle (an = null) oder an bestimmte Profile
  // kat: Kategorie, die Mitglieder unter Profil → Push abschalten können (profiles.push_aus)
  const KATEGORIEN = ["training", "erinnerung", "rueckmeldung", "news", "ergebnisse", "termine", "geburtstag", "stau", "aufgaben"];
  async function sende(titel: string, text: string, url: string, an: string[] | null, kat: string | null = null, geantwortet = new Set<string>()) {
    // Der Admin bekommt jede Push, die an mehrere geht (auch als Passiver); Einzelnachrichten an eine Person nicht
    // geantwortet: wer schon zu- oder abgesagt hat, auch der Admin wird dann nicht ergänzt
    if (an && an.length > 1) {
      const { data: adm } = await admin.from("profiles").select("id").eq("admin", true).eq("freigegeben", true);
      an = [...new Set([...an, ...(adm ?? []).map((x: { id: string }) => x.id).filter((id: string) => !geantwortet.has(id))])];
    }
    let q = admin.from("push_abos").select("endpoint, profile_id, p256dh, auth, profiles!inner(freigegeben, push_aus)").eq("profiles.freigegeben", true);
    if (an) q = q.in("profile_id", an);
    const { data: alleAbos, error } = await q;
    if (error) throw error;
    // deno-lint-ignore no-explicit-any
    const abos = (alleAbos ?? []).filter((a: any) => !kat || !((a.profiles as unknown as { push_aus?: string[] })?.push_aus ?? []).includes(kat));
    const nutzlast = JSON.stringify({ titel, text, url });
    let gesendet = 0, entfernt = 0, fehler = 0;
    const erreicht = new Set<string>(), gescheitert = new Set<string>();
    // deno-lint-ignore no-explicit-any
    await Promise.all((abos ?? []).map(async (a: any) => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, nutzlast, { TTL: 86400, urgency: "high" });
        gesendet++; erreicht.add(a.profile_id);
      } catch (e) {
        gescheitert.add(a.profile_id);
        const code = (e as { statusCode?: number }).statusCode;
        console.error("push abgelehnt", code ?? "ohne Status", String((e as { body?: string }).body ?? "").slice(0, 200));
        if (code === 404 || code === 410) { await admin.from("push_abos").delete().eq("endpoint", a.endpoint); entfernt++; }
        else fehler++;
      }
    }));
    // Push-Protokoll: Titel und Empfänger, nicht der Text (kann Persönliches wie Absagegründe enthalten)
    try {
      const mitAbo = new Set<string>((alleAbos ?? []).map((a: { profile_id: string }) => a.profile_id)), angeschrieben = new Set<string>(abos.map((a: { profile_id: string }) => a.profile_id));
      let ziel = an;
      if (!ziel) ziel = ((await admin.from("profiles").select("id").eq("freigegeben", true)).data ?? []).map((x: { id: string }) => x.id);
      await admin.from("push_log").insert({ ...protokoll, titel: titel.slice(0, 120), gesendet, entfernt, fehler, empfaenger: {
        erreicht: [...erreicht], fehler: [...gescheitert].filter((x) => !erreicht.has(x)),
        abgewaehlt: [...mitAbo].filter((x) => !angeschrieben.has(x)), ohne: [...new Set(ziel)].filter((x) => !mitAbo.has(x as string)) } });
    } catch { /* Protokoll darf den Versand nie stören */ }
    return { gesendet, entfernt, fehler };
  }

  try {
    // Vom Admin abgeschaltete Push-Arten (Tabelle einstellungen, Schlüssel push_aus); Test-Pushs laufen immer
    // manuell: der Admin löst eine automatische Push-Art per Knopf sofort aus (ohne Uhrzeit-Prüfung, auch wenn sie abgeschaltet ist)
    const MANUELL = ["training", "erinnerung", "rueckmeldung", "spieltag", "geburtstag", "aufgaben"];
    const manuell = body.jetzt === true;
    const art = String(body.art ?? body.typ ?? "");
    if (art && !body.test && !manuell) {
      const { data: e } = await admin.from("einstellungen").select("wert").eq("schluessel", "push_aus").maybeSingle();
      if (Array.isArray(e?.wert) && e.wert.includes(art)) return antwort({ abgeschaltet: art });
    }
    const cron = req.headers.get("x-cron-secret");
    if (!cron && manuell) {
      const { data: u } = await admin.auth.getUser((req.headers.get("Authorization") ?? "").replace("Bearer ", ""));
      const { data: ich } = u?.user ? await admin.from("profiles").select("admin, freigegeben").eq("id", u.user.id).single() : { data: null };
      if (!ich?.admin || !ich.freigegeben) return antwort({ fehler: "Nur der Admin darf Pushs manuell auslösen" }, 403);
      protokoll.von = u!.user!.id;
      if (!MANUELL.includes(body.typ)) return antwort({ fehler: "Diese Art kann nicht manuell ausgelöst werden" }, 400);
    }
    if (cron || manuell) {
      if (cron && !(await admin.rpc("cron_pruefen", { schluessel: cron })).data) return antwort({ fehler: "Falsches Cron-Geheimnis" }, 403);
      const b = berlin();

      if (body.typ === "training") {
        // Cron läuft um 10 und 11 Uhr UTC: nur senden, wenn es in Deutschland Sonntag 12 Uhr ist
        if ((b.wd !== "Sun" || b.h !== 12) && !manuell) return antwort({ uebersprungen: true, berlin: b });
        // normal Sonntag -> Dienstag in 2 Tagen; manuell der nächste Dienstag (heute, falls Dienstag)
        const WT: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
        const di = berlin(new Date(Date.now() + (manuell ? (2 - WT[b.wd] + 7) % 7 : 2) * 864e5));
        // Passive Mitglieder trainieren nicht und bekommen die Umfrage nicht
        const { data: aktive, error } = await admin.from("profiles").select("id").eq("freigegeben", true).neq("rolle", "passiv");
        if (error) throw error;
        const an = (aktive ?? []).map((p) => p.id);
        // Verlegt oder abgesagt? (Tabelle training_tage, Schlüssel = eigentlicher Dienstag)
        const { data: ab } = await admin.from("training_tage").select("datum, ausfall, hinweis").eq("regeltag", di.iso).maybeSingle();
        const zusatz = ab?.hinweis ? ` ${ab.hinweis}` : "";
        if (ab?.ausfall) return antwort(await sende("Kein Training diese Woche", `Das Training am Dienstag, ${di.tag}.${di.monat}. fällt aus.${zusatz}`, "./?tab=training", an));
        const tagText = ab?.datum && ab.datum !== di.iso
          ? new Date(ab.datum + "T12:00:00Z").toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", weekday: "long", day: "2-digit", month: "2-digit" }) + " (verlegt)"
          : `Dienstag, ${di.tag}.${di.monat}.`;
        const rg = await regel(), z = (rg.zeiten as number[]).map(String);
        return antwort(await sende("Trainingsumfrage ist offen",
          `${tagText}: Trag dich für ${z.length > 1 ? `${z.slice(0, -1).join(", ")} oder ${z.at(-1)}` : z[0]} Uhr ein (max. ${rg.max} pro Uhrzeit).${zusatz}`, "./?tab=training", an, "training"));
      }

      if (body.typ === "erinnerung") {
        // Cron läuft um 16 und 17 Uhr UTC: nur um 18 Uhr deutscher Zeit senden
        if (b.h !== 18 && !body.test && !manuell) return antwort({ uebersprungen: true, berlin: b });
        const morgen = berlin(new Date(Date.now() + 864e5)).iso;
        const von = new Date(Date.now() - 864e5).toISOString(), bis = new Date(Date.now() + 3 * 864e5).toISOString();
        const { data: spiele, error } = await admin.from("spiele")
          .select("id, mannschaft, heim, gegner, anpfiff, spielorte(name, minuten_einfach), aufstellung(profile_id, position)")
          .gte("anpfiff", von).lte("anpfiff", bis);
        if (error) throw error;
        const ergebnis = [], treff = await treffpunkte();
        for (const s of (spiele ?? []).filter((s) => berlin(new Date(s.anpfiff)).iso === morgen)) {
          const an = (s.aufstellung ?? []).map((a: { profile_id: string }) => a.profile_id);
          if (!an.length) continue;
          const ort = s.spielorte as unknown as { name: string; minuten_einfach: number } | null;
          const beginn = berlin(new Date(s.anpfiff)).zeit;
          const text = s.heim
            ? `Heimspiel gegen ${s.gegner}, Spielbeginn ${beginn} Uhr. Treffpunkt ${berlin(new Date(new Date(s.anpfiff).getTime() - 3600000)).zeit} Uhr, ${treff.heim}.`
            : `Auswärts gegen ${s.gegner}, Spielbeginn ${beginn} Uhr. Abfahrt ${berlin(abfahrt(s.anpfiff, ort?.minuten_einfach ?? 0)).zeit} Uhr, ${treff.auswaerts}${ort ? `. Spielort: ${ort.name}` : ""}.`;
          if (body.test) { ergebnis.push({ spiel: s.id, an: an.length, text }); continue; }
          ergebnis.push({ spiel: s.id, ...(await sende(`Morgen: ${MANNSCHAFTEN[s.mannschaft]}`, text, "./?tab=spiele", an, "erinnerung")) });
        }
        return antwort({ morgen, ergebnis });
      }
      if (body.typ === "rueckmeldung") {
        if ((b.wd !== "Mon" || b.h !== 18) && !body.test && !manuell) return antwort({ uebersprungen: true, berlin: b });
        const { data: naechste, error } = await admin.from("spiele").select("spieltag, anpfiff")
          .gte("anpfiff", new Date().toISOString()).lte("anpfiff", new Date(Date.now() + 7 * 864e5).toISOString())
          .order("anpfiff");
        if (error) throw error;
        if (!naechste?.length) return antwort({ kein_spieltag: true });
        const { spieltag, anpfiff } = naechste[0];
        const tage = new Set((naechste ?? []).filter((s: { spieltag: number }) => s.spieltag === spieltag).map((s: { anpfiff: string }) => berlin(new Date(s.anpfiff)).iso));
        const d = new Date(anpfiff), y = d.getUTCFullYear();
        const saison = d.getUTCMonth() >= 6 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
        // Alle Aktiven mit Konto gelten als zugesagt: Hinweis an alle, die nicht abgesagt haben
        const [{ data: leute }, { data: abgesagt }] = await Promise.all([
          admin.from("profiles").select("id").eq("konto", true).eq("freigegeben", true).neq("rolle", "passiv"),
          admin.from("verfuegbarkeit").select("profile_id, nur_tag").eq("saison", saison).eq("spieltag", spieltag).eq("status", "nein"),
        ]);
        // Absage nur für einen von mehreren Tagen: am anderen Tag ist man weiter eingeplant
        const nein = new Set<string>((abgesagt ?? []).filter((a: { nur_tag: string | null }) => !a.nur_tag || [...tage].every((t) => t === a.nur_tag)).map((a: { profile_id: string }) => a.profile_id));
        const an = (leute ?? []).map((p) => p.id).filter((id) => !nein.has(id));
        if (body.test) return antwort({ saison, spieltag, eingeplant: an.length });
        if (!an.length) return antwort({ saison, spieltag, eingeplant: 0 });
        return antwort({ saison, spieltag, ...(await sende(`Spieltag ${spieltag}: Du bist eingeplant`,
          "Du bist für das kommende Wochenende automatisch zugesagt. Kannst du nicht, tippe hier und sag in der App mit Grund ab.", "./?tab=spiele", an, "rueckmeldung", nein)) });
      }
      if (body.typ === "aufgaben") {
        // 8 Uhr deutscher Zeit (Cron 6 und 7 Uhr UTC): Erinnerung an offene Aufgaben, 2 Tage vorher und am Fälligkeitstag
        if (b.h !== 8 && !body.test && !manuell) return antwort({ uebersprungen: true, berlin: b });
        const in2 = berlin(new Date(Date.now() + 2 * 864e5)).iso;
        const { data: auf, error } = await admin.from("aufgaben").select("titel, faellig")
          .eq("erledigt", false).in("faellig", [b.iso, in2]);
        if (error) throw error;
        // Aufgaben gehören der ganzen Vorstandschaft: Erinnerung an alle Amtsträger mit App-Konto
        const { data: vs } = await admin.from("profiles").select("id, rolle, amt, admin, freigegeben, konto").eq("freigegeben", true).eq("konto", true);
        const vorstandschaft = (vs ?? []).filter((l) => istAmt(l)).map((l) => l.id);
        const ergebnis = [];
        for (const x of auf ?? []) {
          const heute = x.faellig === b.iso;
          const text = `${x.titel} – ${heute ? "heute fällig" : "fällig in 2 Tagen"}.`;
          if (body.test) { ergebnis.push({ an: vorstandschaft.length, text }); continue; }
          if (!vorstandschaft.length) continue;
          ergebnis.push(await sende(heute ? "📋 Aufgabe heute fällig" : "📋 Aufgabe bald fällig", text, "./?tab=profil&seite=aufgaben", vorstandschaft, "aufgaben"));
        }
        return antwort({ ergebnis });
      }
      if (body.typ === "spieltag") {
        // Cron 5:30 und 6:30 UTC: nur um 7 Uhr deutscher Zeit senden
        if (b.h !== 7 && !body.test && !manuell) return antwort({ uebersprungen: true, berlin: b });
        const key = Deno.env.get("TOMTOM_KEY");
        const tag = body.test && body.tag ? String(body.tag) : b.iso;
        const { data: spiele, error } = await admin.from("spiele")
          .select("id, mannschaft, heim, gegner, anpfiff, spielorte(id, name, adresse, minuten_einfach, lat, lon), aufstellung(profile_id, position)")
          .gte("anpfiff", `${tag}T00:00:00+03:00`).lte("anpfiff", `${tag}T23:59:59-03:00`);
        if (error) throw error;
        const ergebnis = [], treff = await treffpunkte();
        for (const s of (spiele ?? []).filter((s) => berlin(new Date(s.anpfiff)).iso === tag && (body.test || new Date(s.anpfiff).getTime() > Date.now()))) {
          const an = (s.aufstellung ?? []).map((a: { profile_id: string }) => a.profile_id);
          if (!an.length && !body.test) continue;
          const o = s.spielorte as unknown as { id: number; name: string; adresse: string; minuten_einfach: number; lat: number | null; lon: number | null } | null;
          // Koordinaten: daheim Nordrach, auswärts die Halle (bei Bedarf einmalig über TomTom ermitteln)
          let ziel: { lat: number; lon: number } | null = s.heim || !o ? START : (o.lat != null && o.lon != null ? { lat: o.lat, lon: o.lon } : null);
          if (!ziel && key && o?.adresse) {
            const g = await fetch(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(o.adresse)}.json?key=${key}&limit=1&language=de-DE`).then((r) => r.json()).catch(() => null);
            const pos = g?.results?.[0]?.position;
            if (pos) { ziel = { lat: pos.lat, lon: pos.lon }; await admin.from("spielorte").update({ lat: pos.lat, lon: pos.lon }).eq("id", o.id); }
          }
          const beginn = berlin(new Date(s.anpfiff)).zeit, ab = !s.heim && o ? abfahrt(s.anpfiff, o.minuten_einfach ?? 0) : null;
          const teile = [s.heim
            ? `Heimspiel gegen ${s.gegner} um ${beginn} Uhr, Treffpunkt ${berlin(new Date(new Date(s.anpfiff).getTime() - 3600e3)).zeit} Uhr, ${treff.heim}.`
            : `Auswärts bei ${s.gegner} um ${beginn} Uhr, Abfahrt ${ab ? berlin(ab).zeit : "?"} Uhr, ${treff.auswaerts}.`];
          // Wetter zur Spielzeit (Open-Meteo, ohne Schlüssel)
          if (ziel) {
            const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${ziel.lat}&longitude=${ziel.lon}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=Europe%2FBerlin&start_date=${tag}&end_date=${tag}`).then((r) => r.json()).catch(() => null);
            const i = (w?.hourly?.time ?? []).indexOf(`${tag}T${beginn.slice(0, 2)}:00`);
            if (i >= 0) {
              const regen = w.hourly.precipitation_probability?.[i];
              teile.push(`Wetter${s.heim ? "" : ` in ${o?.name ?? "der Halle"}`}: ${Math.round(w.hourly.temperature_2m[i])} °C, ${WETTER(w.hourly.weather_code[i])}${regen >= 30 ? `, Regen ${regen} %` : ""}.`);
            }
          }
          // voraussichtliche Fahrzeit zur Abfahrtszeit
          if (!s.heim && ab && ziel && key && ab.getTime() > Date.now()) {
            const r = await fetch(`https://api.tomtom.com/routing/1/calculateRoute/${START.lat},${START.lon}:${ziel.lat},${ziel.lon}/json?key=${key}&traffic=true&travelMode=car&departAt=${ab.toISOString()}`).then((r) => r.json()).catch(() => null);
            const sek = r?.routes?.[0]?.summary?.travelTimeInSeconds;
            if (sek) { const min = Math.round(sek / 60); teile.push(`Fahrzeit laut TomTom etwa ${min} Min.${min - (o?.minuten_einfach ?? 0) >= 10 ? " Plant etwas mehr Zeit ein." : ""}`); }
          }
          const text = teile.join(" ");
          if (body.test) { ergebnis.push({ spiel: s.id, an: an.length, text }); continue; }
          ergebnis.push({ spiel: s.id, ...(await sende(`🎳 Heute: ${MANNSCHAFTEN[s.mannschaft]}`, text, "./?tab=spiele", an, "erinnerung")) });
        }
        return antwort({ heute: tag, ergebnis });
      }
      if (body.typ === "news_geplant") {
        const jetzt = new Date().toISOString();
        const { data: faellig, error } = await admin.from("news").select("id, geplant").lte("geplant", jetzt).order("geplant");
        if (error) throw error;
        // Hat der Admin Pushs zu Nachrichten abgeschaltet, erscheint die Nachricht trotzdem, nur ohne Push
        const { data: e } = await admin.from("einstellungen").select("wert").eq("schluessel", "push_aus").maybeSingle();
        const ohnePush = Array.isArray(e?.wert) && e.wert.includes("news");
        const ergebnis = [];
        for (const n of faellig ?? []) {
          // erst veröffentlichen, dann senden: überschneiden sich zwei Läufe, sendet nur einer. Text und Haken kommen aus dieser Zeile, falls sie eben noch geändert wurde
          const { data: neu, error: f } = await admin.from("news").update({ geplant: null, created_at: n.geplant }).eq("id", n.id).eq("geplant", n.geplant).select("id, titel, text, geplant_push");
          if (f) throw f;
          if (!neu?.length) continue;
          const x = neu[0];
          // mehr als einen Tag überfällig (z. B. aus einer zurückgespielten Sicherung): ohne Push
          if (!x.geplant_push || ohnePush || Date.now() - new Date(n.geplant).getTime() > 864e5) { ergebnis.push({ news: x.id, push: false }); continue; }
          protokoll.art = "news";
          ergebnis.push({ news: x.id, ...(await sende(x.titel.slice(0, 80), x.text.slice(0, 120), "./?tab=news", null, "news")) });
        }
        return antwort({ ergebnis });
      }
      if (body.typ === "termin_erinnerung") {
        // alle 15 Minuten: fällige Erinnerungen an Termine (wer noch nicht geantwortet hat) und Arbeitseinsätze (Eingeteilte).
        // erinnerung_am legt der Vorstand in der App fest, erinnert_am verhindert doppelten Versand
        const jetzt = new Date().toISOString(), morgen = berlin(new Date(Date.now() + 864e5)).iso;
        const TAGE: Record<string, string> = { Mon: "Mo.", Tue: "Di.", Wed: "Mi.", Thu: "Do.", Fri: "Fr.", Sat: "Sa.", Sun: "So." };
        const tagText = (iso: string) => { const d = berlin(new Date(iso + "T12:00:00Z")); return iso === b.iso ? "Heute" : iso === morgen ? "Morgen" : `${TAGE[d.wd]}, ${d.tag}.${d.monat}.`; };
        type Faellig = { id: number; erinnerung_am: string; erinnert_am: string | null };
        const offen = (x: Faellig) => !x.erinnert_am || new Date(x.erinnert_am) < new Date(x.erinnerung_am);
        // erst als erinnert vermerken, dann senden: überschneiden sich zwei Läufe, sendet nur einer
        const reserviert = async (tabelle: string, x: Faellig) => {
          const q = admin.from(tabelle).update({ erinnert_am: jetzt }).eq("id", x.id).eq("erinnerung_am", x.erinnerung_am);
          const { data, error } = await (x.erinnert_am ? q.eq("erinnert_am", x.erinnert_am) : q.is("erinnert_am", null)).select("id");
          if (error) throw error;
          return !!data?.length;
        };
        const [te, ei] = await Promise.all([
          admin.from("termine").select("id, titel, beginn, ort, zusage_bis, erinnerung_am, erinnert_am, termin_antworten(profile_id)").lte("erinnerung_am", jetzt).gt("beginn", jetzt),
          admin.from("einsaetze").select("id, titel, datum, von, bis, ort, erinnerung_am, erinnert_am, einsatz_personen(profile_id, aufgabe)").lte("erinnerung_am", jetzt).gte("datum", b.iso),
        ]);
        if (te.error ?? ei.error) throw te.error ?? ei.error;
        const ergebnis = [];
        for (const t of (te.data ?? []).filter(offen)) {
          if (t.zusage_bis && t.zusage_bis < b.iso) continue;   // Antworten sind nicht mehr möglich
          const { data: leute, error } = await admin.from("profiles").select("id").eq("konto", true).eq("freigegeben", true);
          if (error) throw error;
          const da = new Set<string>((t.termin_antworten ?? []).map((a: { profile_id: string }) => a.profile_id));
          const an = (leute ?? []).map((p: { id: string }) => p.id).filter((id: string) => !da.has(id));
          const d = berlin(new Date(t.beginn)), frist = t.zusage_bis ? ` bis ${t.zusage_bis.slice(8, 10)}.${t.zusage_bis.slice(5, 7)}.` : "";
          const text = `${tagText(d.iso)}, ${d.zeit} Uhr${t.ort ? `, ${t.ort}` : ""}. Deine Antwort fehlt noch. Bitte${frist} in der App zu- oder absagen.`;
          if (body.test) { ergebnis.push({ termin: t.id, an: an.length, text }); continue; }
          if (!(await reserviert("termine", t)) || !an.length) continue;
          ergebnis.push({ termin: t.id, ...(await sende(`📅 Kommst du? ${t.titel}`, text, "./?tab=einsatz&sub=termine", an, "termine", da)) });
        }
        for (const e of (ei.data ?? []).filter(offen)) {
          const leute = (e.einsatz_personen ?? []).filter((p: { profile_id: string | null }) => p.profile_id);
          const zeit = e.von ? `${e.von.slice(0, 5)}${e.bis ? `–${e.bis.slice(0, 5)}` : ""} Uhr` : "", wo = [zeit, e.ort].filter(Boolean).join(", ");
          const text = (aufgabe: string) => [wo ? `${wo}.` : "", aufgabe ? `Deine Aufgabe: ${aufgabe}.` : "Du bist eingeteilt."].filter(Boolean).join(" ");
          if (body.test) { ergebnis.push({ einsatz: e.id, an: leute.length, text: text(leute[0]?.aufgabe ?? "") }); continue; }
          if (!(await reserviert("einsaetze", e))) continue;
          // jeder bekommt seine eigene Aufgabe, deshalb einzeln
          for (const p of leute) ergebnis.push({ einsatz: e.id, ...(await sende(`${tagText(e.datum)}: ${e.titel}`, text(p.aufgabe ?? ""), "./?tab=einsatz&sub=einsaetze", [p.profile_id])) });
        }
        return antwort({ ergebnis });
      }
      if (body.typ === "wuerfe") {
        const { data: faellig, error } = await admin.rpc("wurf_nachrichten");
        if (error) throw error;
        const ergebnis = [];
        for (const w of (faellig ?? []) as { an: string[]; ges: number | null; titel: string }[]) {
          ergebnis.push(w.ges != null
            ? await sende("🎳 Deine Würfe sind da", `${w.ges} Holz ${w.titel || "beim Heimspiel"}. Tippe hier und sieh dir jeden Wurf an.`, "./?tab=training&sub=wuerfe", w.an, "wuerfe")
            : await sende("🎳 Würfe vom Training sind da", "Schon fertig? Tippe hier und wähle bei deinem Ergebnis „Das war ich“. Dann siehst du jeden Wurf.", "./?tab=training&sub=umfrage", w.an, "wuerfe"));
        }
        return antwort({ ergebnis });
      }
      if (body.typ === "duell") {
        const { data: faellig, error } = await admin.rpc("duell_nachrichten");
        if (error) throw error;
        const ergebnis = [];
        for (const d of (faellig ?? []) as { art: string; an: string; gegner: string; eigen: number | null; fremd: number | null }[]) {
          const seite = "./?tab=training&sub=duell";
          const wie = (d.eigen ?? 0) > (d.fremd ?? 0) ? "Du hast gewonnen" : (d.eigen ?? 0) < (d.fremd ?? 0) ? "Du hast verloren" : "Unentschieden";
          // jeder einzeln, weil jeder seine eigene Sicht bekommt
          ergebnis.push(d.art === "anfrage" ? await sende(`🎳 ${d.gegner} fordert dich heraus`, "Trainings-Duell über 120 Wurf. In der App annehmen oder ablehnen.", "./?tab=news", [d.an], "duell")
            : d.art === "zusage" ? await sende(`🎳 ${d.gegner} nimmt dein Duell an`, "Es zählt der erste Trainingstag, an dem ihr beide 120 Wurf spielt. Ihr habt 14 Tage Zeit.", seite, [d.an], "duell")
            : await sende("🎳 Trainings-Duell entschieden", `${wie}: ${d.eigen}:${d.fremd} gegen ${d.gegner}.`, seite, [d.an], "duell"));
        }
        return antwort({ ergebnis });
      }
      if (body.typ === "stau") {
        // alle 15 Minuten: vor Auswärtsfahrten die aktuelle Fahrzeit bei TomTom abfragen (60, 45, 30 und 15 Minuten vorher und zur Abfahrt)
        const key = Deno.env.get("TOMTOM_KEY");
        if (!key) return antwort({ fehler: "TOMTOM_KEY fehlt" }, 500);
        const jetzt = Date.now();
        let q = admin.from("spiele").select("id, mannschaft, gegner, anpfiff, spielorte!inner(id, name, adresse, minuten_einfach, heim, lat, lon), aufstellung(profile_id)")
          .eq("heim", false).eq("spielorte.heim", false);
        q = body.spiel ? q.eq("id", body.spiel) : q.gte("anpfiff", new Date(jetzt).toISOString()).lte("anpfiff", new Date(jetzt + 8 * 3600e3).toISOString());
        const { data: spiele, error } = await q;
        if (error) throw error;
        const ergebnis = [];
        for (const s of spiele ?? []) {
          const o = s.spielorte as unknown as { id: number; name: string; adresse: string; minuten_einfach: number; lat: number | null; lon: number | null };
          const plan = abfahrt(s.anpfiff, o.minuten_einfach ?? 0).getTime();
          const bis = (plan - jetzt) / 60000;
          const stufe = body.spiel ? "test" : bis <= 60 && bis > -7.5 ? String(Math.abs(Math.round(bis / 15) * 15)) : null;
          if (!stufe) continue;
          const { data: schon } = await admin.from("meldungen").select("schluessel").like("schluessel", `stau-${s.id}-%`);
          const merk = (schon ?? []).map((m) => m.schluessel);
          if (!body.spiel && merk.some((k) => k.startsWith(`stau-${s.id}-${stufe}-`))) continue;
          // Koordinaten der Halle einmalig ermitteln und speichern
          if (o.lat == null || o.lon == null) {
            const g = await fetch(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(o.adresse)}.json?key=${key}&limit=1&language=de-DE`).then((r) => r.json());
            const pos = g?.results?.[0]?.position;
            if (!pos) { ergebnis.push({ spiel: s.id, fehler: "Adresse nicht gefunden" }); continue; }
            o.lat = pos.lat; o.lon = pos.lon;
            await admin.from("spielorte").update({ lat: pos.lat, lon: pos.lon }).eq("id", o.id);
          }
          const r = await fetch(`https://api.tomtom.com/routing/1/calculateRoute/${START.lat},${START.lon}:${o.lat},${o.lon}/json?key=${key}&traffic=true&travelMode=car&routeType=fastest`).then((r) => r.json());
          const sum = r?.routes?.[0]?.summary;
          if (!sum) { ergebnis.push({ spiel: s.id, fehler: "keine Route" }); continue; }
          const min = Math.round(sum.travelTimeInSeconds / 60), mehr = min - (o.minuten_einfach ?? 0);
          // Für die Anzeige auf der Seite des Spiels und der Startseite (alle Mitglieder), auch wenn kein Push nötig ist
          const { error: vFehler } = await admin.from("verkehr").upsert({ spiel_id: s.id, minuten: min, stand: new Date().toISOString() });
          if (vFehler) console.error("verkehr", vFehler.message);
          // höchste Verzögerung, die schon per Push gemeldet wurde
          const vorher = Math.max(0, ...merk.filter((k) => k.startsWith(`stau-${s.id}-push-`)).map((k) => Number(k.split("-").pop())));
          if (!body.spiel) await admin.from("meldungen").insert({ schluessel: `stau-${s.id}-${stufe}-${Math.max(0, mehr)}` });
          // Push ab 10 Minuten mehr; danach nur, wenn es seit der letzten Meldung nochmal 10 Minuten schlimmer wurde
          const melden = mehr >= 10 && (vorher < 10 || mehr >= vorher + 10);
          const neu = new Date(Math.floor((new Date(s.anpfiff).getTime() - (60 + min) * 60000) / 900000) * 900000);
          const text = `Richtung ${o.name} brauchst du gerade etwa ${min} statt ${o.minuten_einfach} Minuten (${mehr} Min. mehr, TomTom). ` +
            (neu.getTime() <= jetzt ? "Am besten sofort losfahren." : neu.getTime() < plan ? `Besser schon um ${berlin(neu).zeit} Uhr losfahren statt ${berlin(new Date(plan)).zeit} Uhr.` : "Lieber etwas früher losfahren.");
          const an = (s.aufstellung ?? []).map((a: { profile_id: string }) => a.profile_id);
          if (body.test || body.spiel || !melden || !an.length) { ergebnis.push({ spiel: s.id, stufe, min, mehr, melden, an: an.length, text }); continue; }
          await admin.from("meldungen").insert({ schluessel: `stau-${s.id}-push-${mehr}` });
          ergebnis.push({ spiel: s.id, stufe, mehr, ...(await sende(`🚗 Stau: ${MANNSCHAFTEN[s.mannschaft]} bei ${s.gegner}`, text, "./?tab=spiele", an, "stau")) });
        }
        return antwort({ ergebnis });
      }
      if (body.typ === "geburtstag") {
        // 8 Uhr deutscher Zeit: Geburtstage und runde Vereinsjubiläen (Cron 6 und 7 Uhr UTC)
        if (b.h !== 8 && !body.test && !manuell) return antwort({ uebersprungen: true, berlin: b });
        const { data: personen, error } = await admin.from("profiles").select("id, vorname, nachname, eintritt, freigegeben, konto");
        if (error) throw error;
        // Geburtstage nur mit Einwilligung des Mitglieds (Tabelle geburtstage, sichtbar = true)
        const { data: geb, error: gebFehler } = await admin.from("geburtstage").select("profile_id, datum").eq("sichtbar", true);
        if (gebFehler) throw gebFehler;
        const gebVon = new Map((geb ?? []).map((g) => [g.profile_id, g.datum as string]));
        const leute = (personen ?? []).map((p) => ({ ...p, geburtstag: gebVon.get(p.id) ?? null }));
        const jahr = Number(b.jahr), md = `${b.monat}-${b.tag}`;
        const schalt = (jahr % 4 === 0 && jahr % 100 !== 0) || jahr % 400 === 0;
        // Wer am 29.2. Geburtstag hat, wird in Nicht-Schaltjahren am 28.2. erwähnt
        const heute = (d: string | null) => !!d && (d.slice(5) === md || (!schalt && md === "02-28" && d.slice(5) === "02-29"));
        const alle = (leute ?? []).filter((l) => l.freigegeben).map((l) => l.id);
        const JUBILAEEN = [10, 20, 25, 30, 40, 50, 60, 70];
        const ergebnis: Record<string, unknown>[] = [];
        for (const l of leute ?? []) {
          const nm = `${l.vorname} ${l.nachname}`.trim();
          if (heute(l.geburtstag)) {
            if (body.test) ergebnis.push({ geburtstag: nm });
            else {
              ergebnis.push({ geburtstag: nm, ...(await sende("🎂 Geburtstag", `Heute wird ${nm} ${jahr - Number(l.geburtstag!.slice(0, 4))}. Herzlichen Glückwunsch!`, "./?tab=news", alle.filter((id) => id !== l.id), "geburtstag")) });
              if (l.freigegeben) await sende("🎂 Alles Gute!", `Der SKC Nordrach wünscht dir alles Gute zum Geburtstag, ${l.vorname}!`, "./?tab=news", [l.id]);
            }
          }
          const jahre = l.eintritt ? jahr - Number(l.eintritt.slice(0, 4)) : 0;
          if (heute(l.eintritt) && JUBILAEEN.includes(jahre) && (l.freigegeben || !l.konto)) {   // gesperrte Konten nicht nennen
            if (body.test) ergebnis.push({ jubilaeum: nm, jahre });
            else ergebnis.push({ jubilaeum: nm, jahre, ...(await sende("🎉 Vereinsjubiläum", `${nm} ist heute seit ${jahre} Jahren im SKC Nordrach. Herzlichen Glückwunsch!`, "./?tab=news", alle, "geburtstag")) });
          }
        }
        return antwort({ tag: md, ergebnis });
      }
      if (body.typ === "berichte_neu") {
        // Neue Spielberichte von kegel-sport.info liegen zum Prüfen bereit
        const { data: vsAlle } = await admin.from("profiles").select("id, rolle, amt, admin, freigegeben").eq("freigegeben", true);
        const vs = (vsAlle ?? []).filter((l) => istAmt(l));
        return antwort(await sende("📥 Neue Spielberichte",
          `${String(body.text ?? "").slice(0, 120)} von kegel-sport.info geholt. Unter Verein → Vorstand prüfen und speichern.`,
          "./?tab=schnitt&sub=berichte", (vs ?? []).map((v) => v.id)));
      }
      if (body.typ === "kontakt") {
        // Jemand hat das Kontaktformular der Homepage ausgefüllt. Der Text der Anfrage steht bewusst nicht im Push.
        const { data: vsAlle } = await admin.from("profiles").select("id, rolle, amt, admin, freigegeben").eq("freigegeben", true);
        const vs = (vsAlle ?? []).filter((l) => istAmt(l));
        return antwort(await sende("📬 Neue Anfrage über die Homepage",
          "Jemand hat das Kontaktformular ausgefüllt. Unter Verein → Vorstand ansehen und antworten.",
          "./?tab=vorstand&sub=anfragen", (vs ?? []).map((v) => v.id)));
      }
      if (body.typ === "abruf_fehler") {
        // Der automatische Tabellenabruf von kegel-sport.info ist fehlgeschlagen: Vorstand informieren
        const { data: vsAlle } = await admin.from("profiles").select("id, rolle, amt, admin, freigegeben").eq("freigegeben", true);
        const vs = (vsAlle ?? []).filter((l) => istAmt(l));
        return antwort(await sende("Tabellenabruf fehlgeschlagen",
          `Automatischer Abruf von kegel-sport.info hat nicht geklappt (${String(body.text ?? "").slice(0, 120)}). Bitte unter Verein → Vorstand das PDF hochladen.`,
          "./?tab=profil", (vs ?? []).map((v) => v.id)));
      }
      if (body.typ === "tabellen") {
        // Sonntag 19 Uhr: Vorstand erinnern, wenn für eine Mannschaft vom Wochenende noch keine Tabelle hochgeladen ist
        if ((b.wd !== "Sun" || b.h !== 19) && !body.test) return antwort({ uebersprungen: true, berlin: b });
        const { data: wochenende, error } = await admin.from("spiele").select("mannschaft, spieltag, anpfiff")
          .gte("anpfiff", new Date(Date.now() - 3 * 864e5).toISOString()).lte("anpfiff", new Date().toISOString());
        if (error) throw error;
        if (!wochenende?.length) return antwort({ kein_spieltag: true });
        const d = new Date(wochenende[0].anpfiff), y = d.getUTCFullYear();
        const saison = d.getUTCMonth() >= 6 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
        const { data: tabs } = await admin.from("liga_tabellen").select("mannschaft, spieltag").eq("saison", saison);
        const fehlt = [...new Set(wochenende.map((s) => s.mannschaft))].sort().filter((m) => {
          const st = Math.max(...wochenende.filter((s) => s.mannschaft === m).map((s) => s.spieltag));
          const hoch = Math.max(0, ...(tabs ?? []).filter((t) => t.mannschaft === m).map((t) => t.spieltag));
          return hoch < st;
        });
        if (body.test) return antwort({ saison, fehlt });
        if (!fehlt.length) return antwort({ saison, fehlt: [] });
        const { data: vsAlle } = await admin.from("profiles").select("id, rolle, amt, admin, freigegeben").eq("freigegeben", true);
        const vs = (vsAlle ?? []).filter((l) => istAmt(l));
        const namen = fehlt.map((m) => MANNSCHAFTEN[m]).join(", ");
        return antwort({ saison, fehlt, ...(await sende("Tabellen hochladen",
          `Für ${namen} fehlt noch die aktuelle Tabelle. Unter Verein → Vorstand das PDF hochladen.`, "./?tab=profil", (vs ?? []).map((v) => v.id))) });
      }
      return antwort({ fehler: "Unbekannter Typ" }, 400);
    }

    // Sperre gegen Wiederholung: dieselbe Meldung aus der App geht innerhalb der Frist nur einmal raus (Tabelle meldungen)
    const schonGemeldet = async (schluessel: string, minuten: number) => {
      const { data } = await admin.from("meldungen").select("am").eq("schluessel", schluessel).maybeSingle();
      if (data && Date.now() - new Date(data.am).getTime() < minuten * 60000) return true;
      await admin.from("meldungen").upsert({ schluessel, am: new Date().toISOString() });
      return false;
    };

    // Aufruf aus der App
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return antwort({ fehler: "Nicht angemeldet" }, 401);
    protokoll.von = u.user.id;
    const { data: p } = await admin.from("profiles").select("rolle, amt, admin, freigegeben, konto, vorname, nachname, freigabe_gemeldet").eq("id", u.user.id).single();

    // Neue Registrierung: der noch nicht Freigeschaltete meldet sich selbst beim Vorstand (höchstens einmal pro Tag)
    if (body.typ === "registrierung") {
      if (!p || p.freigegeben) return antwort({ kein_alarm: "schon freigeschaltet" });
      if (p.freigabe_gemeldet && Date.now() - new Date(p.freigabe_gemeldet).getTime() < 864e5) return antwort({ kein_alarm: "schon gemeldet" });
      await admin.from("profiles").update({ freigabe_gemeldet: new Date().toISOString() }).eq("id", u.user.id);
      const { data: vsAlle } = await admin.from("profiles").select("id, rolle, amt, admin, freigegeben").eq("freigegeben", true);
        const vs = (vsAlle ?? []).filter((l) => istAmt(l));
      const an = (vs ?? []).map((v) => v.id);
      if (!an.length) return antwort({ kein_alarm: "kein Vorstand" });
      const wer = `${p.vorname ?? ""} ${p.nachname ?? ""}`.trim() || u.user.email || "Jemand";
      return antwort(await sende("Neue Registrierung", `${wer} hat sich registriert und wartet auf Freischaltung. Unter Verein → Vorstand freigeben.`, "./?tab=profil", an));
    }

    // Absage-Alarm: darf jedes Mitglied auslösen, die Daten werden hier selbst geprüft
    if (body.typ === "absage") {
      if (!p?.freigegeben) return antwort({ fehler: "Nicht freigeschaltet" }, 403);
      const { saison, spieltag, profile_id } = body;
      const { data: v } = await admin.from("verfuegbarkeit").select("status, abwesenheit_id, nur_tag")
        .eq("saison", saison).eq("spieltag", spieltag).eq("profile_id", profile_id).maybeSingle();
      if (v?.status !== "nein") return antwort({ kein_alarm: "keine Absage" });
      const { data: spiele, error } = await admin.from("spiele")
        .select("id, mannschaft, gegner, anpfiff, aufstellung(profile_id, position)")
        .eq("spieltag", spieltag).gte("anpfiff", new Date().toISOString());
      if (error) throw error;
      const tagSpiele = (spiele ?? []).filter((s) => {
        const d = new Date(s.anpfiff), y = d.getUTCFullYear();
        return (d.getUTCMonth() >= 6 ? `${y}/${y + 1}` : `${y - 1}/${y}`) === saison;
      });
      // Absage nur für einen Tag (nur_tag): Alarm nur, wenn er an genau diesem Tag aufgestellt ist
      const tagVon = (d: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date(d));
      // body.tag: der gerade neu abgesagte Tag (zweiter Tag einer Absage), damit der erste Tag nicht nochmal gemeldet wird
      const alarmTag: string | null = typeof body.tag === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.tag) ? body.tag : v.nur_tag;
      const anDemTag = (s: { anpfiff: string }) => !alarmTag || tagVon(s.anpfiff) === alarmTag;
      const betroffen = tagSpiele.filter((s) => anDemTag(s) && (s.aufstellung ?? []).some((a: { profile_id: string }) => a.profile_id === profile_id));
      if (!betroffen.length) return antwort({ kein_alarm: "nicht aufgestellt" });
      const aufgestellt = new Set(tagSpiele.filter(anDemTag).flatMap((s) => (s.aufstellung ?? []).map((a: { profile_id: string }) => a.profile_id)));
      const [{ data: rueck }, { data: leute }, { data: gr }, { data: abwG }] = await Promise.all([
        admin.from("verfuegbarkeit").select("profile_id, status, nur_tag").eq("saison", saison).eq("spieltag", spieltag),
        admin.from("profiles").select("id, vorname, nachname, rolle, amt, admin, freigegeben, konto"),
        admin.from("absage_gruende").select("grund").eq("saison", saison).eq("spieltag", spieltag).eq("profile_id", profile_id).maybeSingle(),
        v.abwesenheit_id ? admin.from("abwesenheit_gruende").select("grund").eq("abwesenheit_id", v.abwesenheit_id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const nm = (id: string) => { const x = (leute ?? []).find((l) => l.id === id); return x ? `${x.vorname} ${x.nachname}` : "?"; };
      // noch frei: alle Aktiven sind eingeplant, außer sie haben abgesagt; dazu nicht schon an dem Spieltag aufgestellt
      // wer nur an einem anderen Tag abgesagt hat, ist an diesem Tag frei
      const status = new Map((rueck ?? []).map((r) => [r.profile_id, r.status === "nein" && (!r.nur_tag || r.nur_tag === alarmTag) ? "nein" : "ja"]));
      const frei = (leute ?? []).filter((l) => (l.freigegeben || !l.konto) && l.rolle !== "passiv" && status.get(l.id) !== "nein")
        .map((l) => l.id).filter((id) => !aufgestellt.has(id)).map(nm);
      const grund = gr?.grund ?? (abwG?.grund ? `abwesend, ${abwG.grund}` : "");
      const wo = betroffen.map((s) => {
        const pos = (s.aufstellung ?? []).find((a: { profile_id: string }) => a.profile_id === profile_id)?.position;
        return `${MANNSCHAFTEN[s.mannschaft]} gegen ${s.gegner}${pos ? (pos === 7 ? ", Ersatz" : `, Pos. ${pos}`) : ""}`;
      }).join("; ");
      const vorstand = (leute ?? []).filter((l) => istAmt(l, AMT_S) && l.id !== u.user.id).map((l) => l.id);
      if (!vorstand.length) return antwort({ kein_alarm: "kein Vorstand" });
      if (await schonGemeldet(`absage-${saison}-${spieltag}-${profile_id}-${alarmTag ?? "alle"}`, 15)) return antwort({ kein_alarm: "gerade gemeldet" });
      const wann = alarmTag ? `am ${new Date(alarmTag + "T12:00:00Z").toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" })}` : `an Spieltag ${spieltag}`;
      const text = `${nm(profile_id)} kann ${wann} nicht (${wo})${grund ? `. Grund: ${grund}` : ""}. ` +
        (frei.length ? `Eingeplant und noch frei: ${frei.join(", ")}.` : "Niemand ist mehr frei.");
      return antwort(await sende("⚠️ Absage eines Aufgestellten", text.slice(0, 230), "./?tab=spiele", vorstand));
    }

    // Bahnzustand: Mitglied hat über bahn_melden() eine Aufgabe angelegt, der Vorstand bekommt einen Push
    if (body.typ === "bahnmeldung") {
      if (!p?.freigegeben) return antwort({ fehler: "Nicht freigeschaltet" }, 403);
      const { data: a } = await admin.from("aufgaben").select("titel, erstellt_von, erstellt").eq("id", body.id).maybeSingle();
      if (!a || a.erstellt_von !== u.user.id || !a.titel.startsWith("🔧") || Date.now() - new Date(a.erstellt).getTime() > 600000) return antwort({ kein_alarm: true });
      const { data: vsAlle } = await admin.from("profiles").select("id, rolle, amt, admin, freigegeben").eq("freigegeben", true);
      const an = (vsAlle ?? []).filter((l) => istAmt(l) && l.id !== u.user.id).map((l) => l.id);
      if (!an.length) return antwort({ kein_alarm: "kein Vorstand" });
      return antwort(await sende("🔧 Meldung zur Kegelbahn", `${a.titel.replace(/^🔧 Bahn: /, "")} – von ${p.vorname ?? "?"}`.slice(0, 200), "./?tab=profil&seite=aufgaben", an));
    }

    // Notiz eines Aufgestellten (z. B. „komme später“): Vorstände, Sportwarte und Mitspieler informieren
    if (body.typ === "notiz") {
      if (!p?.freigegeben) return antwort({ fehler: "Nicht freigeschaltet" }, 403);
      const { data: a } = await admin.from("aufstellung").select("notiz, position, spiele(mannschaft, gegner, anpfiff)")
        .eq("spiel_id", body.spiel).eq("profile_id", u.user.id).maybeSingle();
      if (!a?.notiz) return antwort({ kein_alarm: true });
      const sp = a.spiele as unknown as { mannschaft: number; gegner: string; anpfiff: string } | null;
      const [{ data: leute }, { data: team }] = await Promise.all([
        admin.from("profiles").select("id, rolle, amt, admin, freigegeben").eq("freigegeben", true),
        admin.from("aufstellung").select("profile_id").eq("spiel_id", body.spiel),
      ]);
      // Vorstände, Sportwarte und die anderen Aufgestellten desselben Spiels
      const an = [...new Set([...(leute ?? []).filter((l) => istAmt(l, AMT_S)).map((l) => l.id), ...(team ?? []).map((t) => t.profile_id)])]
        .filter((id) => id !== u.user.id);
      if (!an.length) return antwort({ kein_alarm: "niemand" });
      const pruefsumme = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a.notiz)))].slice(0, 6).map((x) => x.toString(16).padStart(2, "0")).join("");
      if (await schonGemeldet(`notiz-${body.spiel}-${u.user.id}-${pruefsumme}`, 60)) return antwort({ kein_alarm: "gerade gemeldet" });
      const wann = sp?.anpfiff ? `${berlin(new Date(sp.anpfiff)).tag}.${berlin(new Date(sp.anpfiff)).monat}.` : "";
      return antwort(await sende(`📝 ${p.vorname ?? ""} ${p.nachname ?? ""}`.trim(),
        `${a.notiz} – ${sp ? `${MANNSCHAFTEN[sp.mannschaft]} gegen ${sp.gegner} ${wann}` : "Aufstellung"}${a.position === 7 ? " (Ersatz)" : ` (Pos. ${a.position})`}`.slice(0, 200), "./?tab=spiele", an));
    }

    // Alles andere: nur Vorstand
    if (!istAmt(p as Person)) return antwort({ fehler: "Nur der Vorstand darf Push senden" }, 403);
    return antwort(await sende(
      String(body.titel ?? "SKC Nordrach").slice(0, 80),
      String(body.text ?? "").slice(0, 200),
      String(body.url ?? "./"),
      Array.isArray(body.an) ? body.an : null,
      KATEGORIEN.includes(body.kat) ? body.kat : null,
    ));
  } catch (e) {
    return antwort({ fehler: String((e as Error).message ?? e) }, 500);
  }
}

