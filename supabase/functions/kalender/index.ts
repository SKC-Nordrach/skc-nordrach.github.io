// Supabase Edge Function "kalender": persönliches Kalender-Abo (iCal) für ein Mitglied.
// Aufruf: GET .../functions/v1/kalender?t=<token>   (Token aus Tabelle kalender_token, JWT-Prüfung aus)
// Enthält: Spiele der Stammmannschaft und alle Spiele, in denen man aufgestellt ist,
//          eigene Trainingszeiten, eigene Arbeitseinsätze und Vereinstermine (außer abgesagte).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const MANNSCHAFTEN: Record<number, string> = { 1: "Männer 1", 2: "Mixed 1", 3: "Mixed 2" };

const esc = (t: string) => String(t ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const lokal = (datum: string, zeit: string) => datum.replace(/-/g, "") + "T" + zeit.replace(/:/g, "").padEnd(6, "0").slice(0, 6);
// Zeilen nach 75 Bytes umbrechen (RFC 5545)
function falte(zeile: string) {
  const enc = new TextEncoder(), teile: string[] = [];
  let akt = "";
  for (const z of zeile) {
    if (enc.encode(akt + z).length > (teile.length ? 74 : 75)) { teile.push(akt); akt = ""; }
    akt += z;
  }
  teile.push(akt);
  return teile.join("\r\n ");
}
const abfahrt = (anpfiff: string, minuten: number) => {
  const ms = new Date(anpfiff).getTime() - (60 + minuten) * 60000;
  return new Date(Math.floor(ms / 900000) * 900000);
};
const zeitBerlin = (d: Date) => d.toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });

const VTIMEZONE = [
  "BEGIN:VTIMEZONE", "TZID:Europe/Berlin",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];

Deno.serve(async (req) => {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response("Ungültiger Link", { status: 400 });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const { data: kt } = await db.from("kalender_token").select("profile_id").eq("token", token).maybeSingle();
    if (!kt) return new Response("Link ungültig oder erneuert", { status: 404 });
    const pid = kt.profile_id as string;
    const { data: ich } = await db.from("profiles").select("id, mannschaft, freigegeben, rolle").eq("id", pid).single();
    if (!ich?.freigegeben) return new Response("Nicht freigeschaltet", { status: 403 });

    const ab = new Date(Date.now() - 90 * 864e5);
    const [{ data: spiele }, { data: training }, { data: einsatzP }, { data: termine }, { data: pokal }, { data: einst }] = await Promise.all([
      db.from("spiele").select("id, spieltag, mannschaft, heim, gegner, anpfiff, hinweis, spielorte(name, adresse, minuten_einfach), aufstellung(profile_id, position)")
        .gte("anpfiff", ab.toISOString()).order("anpfiff"),
      db.from("training").select("id, datum, uhrzeit").eq("profile_id", pid).gte("datum", ab.toISOString().slice(0, 10)),
      db.from("einsatz_personen").select("aufgabe, einsaetze(id, titel, datum, von, bis, ort, beschreibung)").eq("profile_id", pid),
      db.from("termine").select("id, titel, beginn, ende, ort, beschreibung, termin_antworten(profile_id, status)").gte("beginn", ab.toISOString()),
      ich.rolle === "passiv" ? { data: [] } : db.from("pokalspiele").select("id, anpfiff, runde, ort, gegner").eq("test", false).gte("anpfiff", ab.toISOString()),
      db.from("einstellungen").select("wert").eq("schluessel", "orte").maybeSingle(),
    ]);
    // Treffpunkte: Vorgaben wie in js/config.js, der Admin kann sie in der App ändern
    const heimOrt = String(einst?.wert?.heim ?? "").trim() || "Kegelstüble", abfahrtOrt = String(einst?.wert?.auswaerts ?? "").trim() || "Hansjakob-Halle";

    // Eigene Absagen (ganzer Spieltag oder nur ein Tag), damit dort nicht „noch nicht aufgestellt“ steht
    const { data: rueck } = await db.from("verfuegbarkeit").select("saison, spieltag, nur_tag").eq("profile_id", pid).eq("status", "nein");
    const tagBerlin = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d);
    const abgesagt = (spieltag: number, d: Date) => {
      const tag = tagBerlin(d), j = Number(tag.slice(0, 4)), saison = Number(tag.slice(5, 7)) >= 7 ? `${j}/${j + 1}` : `${j - 1}/${j}`;
      return (rueck ?? []).some((r: { saison: string; spieltag: number; nur_tag: string | null }) => r.saison === saison && r.spieltag === spieltag && (!r.nur_tag || r.nur_tag === tag));
    };

    const stamp = utc(new Date());
    const ev: string[] = [];
    const event = (uid: string, felder: string[]) => ev.push("BEGIN:VEVENT", `UID:${uid}@skc-nordrach`, `DTSTAMP:${stamp}`, ...felder, "END:VEVENT");

    for (const s of spiele ?? []) {
      if (!s.anpfiff) continue;
      const auf = (s.aufstellung ?? []).find((a: { profile_id: string }) => a.profile_id === pid) as { position: number } | undefined;
      if (s.mannschaft !== ich.mannschaft && !auf) continue;
      const ort = s.spielorte as unknown as { name: string; adresse: string; minuten_einfach: number } | null;
      const beginn = new Date(s.anpfiff);
      const start = !s.heim && ort ? abfahrt(s.anpfiff, ort.minuten_einfach) : new Date(beginn.getTime() - 60 * 60000);
      const ende = new Date(beginn.getTime() + 3 * 3600000 + (!s.heim && ort ? ort.minuten_einfach * 60000 : 0));
      const rolle = auf ? (auf.position === 7 ? "Du bist Ersatz." : `Du bist aufgestellt (Pos. ${auf.position}).`) : abgesagt(s.spieltag, beginn) ? "Du hast für diesen Spieltag abgesagt." : "Du bist (noch) nicht aufgestellt.";
      const text = [
        `Spieltag ${s.spieltag}, Spielbeginn ${zeitBerlin(beginn)} Uhr.`,
        !s.heim && ort ? `Abfahrt ${zeitBerlin(start)} Uhr, ${abfahrtOrt}, Fahrtzeit ca. ${ort.minuten_einfach} Min.` : `Treffpunkt 1 Stunde vor Spielbeginn, ${heimOrt}.`,
        rolle, s.hinweis ?? "",
      ].filter(Boolean).join("\n");
      event(`spiel-${s.id}`, [
        `DTSTART:${utc(start)}`, `DTEND:${utc(ende)}`,
        `SUMMARY:${esc(`${auf ? "🎳 " : ""}${MANNSCHAFTEN[s.mannschaft]}: ${s.heim ? "Heim gegen" : "Auswärts bei"} ${s.gegner}`)}`,
        `LOCATION:${esc(s.heim ? (ort?.adresse || "Kegelstüble Nordrach") : (ort ? `${ort.name}, ${ort.adresse}` : ""))}`,
        `DESCRIPTION:${esc(text)}`,
      ]);
    }
    for (const p of pokal ?? []) {
      const beginn = new Date(p.anpfiff), gegner = ((p.gegner ?? []) as { n: string }[]).map((g) => g.n).filter(Boolean);
      event(`pokal-${p.id}`, [`DTSTART:${utc(beginn)}`, `DTEND:${utc(new Date(beginn.getTime() + 4 * 3600000))}`,
        `SUMMARY:${esc(`Pokal${p.runde ? `: ${p.runde}` : ""}`)}`, `LOCATION:${esc(p.ort ?? "")}`,
        `DESCRIPTION:${esc(gegner.length ? `Gegner: ${gegner.join(", ")}` : "")}`]);
    }
    for (const t of training ?? []) {
      if (!t.datum) continue;
      const h = String(t.uhrzeit).padStart(2, "0");
      event(`training-${t.id}`, [
        `DTSTART;TZID=Europe/Berlin:${lokal(t.datum, `${h}:00`)}`, `DTEND;TZID=Europe/Berlin:${lokal(t.datum, `${String(t.uhrzeit + 1).padStart(2, "0")}:00`)}`,
        `SUMMARY:${esc(`Training ${t.uhrzeit} Uhr`)}`, `LOCATION:${esc("Kegelstüble Nordrach")}`,
      ]);
    }
    for (const p of einsatzP ?? []) {
      const e = p.einsaetze as unknown as { id: number; titel: string; datum: string; von: string | null; bis: string | null; ort: string; beschreibung: string } | null;
      if (!e || e.datum < ab.toISOString().slice(0, 10)) continue;
      // Ende vor dem Beginn heißt: am nächsten Tag (z. B. 18 bis 1 Uhr)
      const endTag = e.von && e.bis && e.bis <= e.von ? new Date(Date.parse(`${e.datum}T12:00:00Z`) + 864e5).toISOString().slice(0, 10) : e.datum;
      const zeit = e.von
        ? [`DTSTART;TZID=Europe/Berlin:${lokal(e.datum, e.von)}`, `DTEND;TZID=Europe/Berlin:${lokal(endTag, e.bis ?? e.von)}`]
        : [`DTSTART;VALUE=DATE:${e.datum.replace(/-/g, "")}`];
      event(`einsatz-${e.id}`, [...zeit, `SUMMARY:${esc(`Arbeitseinsatz: ${e.titel}`)}`, `LOCATION:${esc(e.ort ?? "")}`,
        `DESCRIPTION:${esc([p.aufgabe ? `Deine Aufgabe: ${p.aufgabe}` : "", e.beschreibung].filter(Boolean).join("\n"))}`]);
    }

    for (const t of termine ?? []) {
      const meine = (t.termin_antworten ?? []).find((a: { profile_id: string }) => a.profile_id === pid) as { status: string } | undefined;
      if (meine?.status === "nein") continue;
      const beginn = new Date(t.beginn);
      const zusage = meine ? (meine.status === "ja" ? "Du hast zugesagt." : "Du hast „vielleicht“ geantwortet.") : "Bitte in der App zu- oder absagen.";
      event(`termin-${t.id}`, [`DTSTART:${utc(beginn)}`, `DTEND:${utc(t.ende ? new Date(t.ende) : new Date(beginn.getTime() + 3 * 3600000))}`,
        `SUMMARY:${esc(`📅 ${t.titel}`)}`, `LOCATION:${esc(t.ort ?? "")}`,
        `DESCRIPTION:${esc([t.beschreibung, zusage].filter(Boolean).join("\n"))}`]);
    }

    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SKC Nordrach//Vereins-App//DE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "X-WR-CALNAME:SKC Nordrach", "X-WR-TIMEZONE:Europe/Berlin", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
      ...VTIMEZONE, ...ev, "END:VCALENDAR"].map(falte).join("\r\n") + "\r\n";
    return new Response(ics, { headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="skc-nordrach.ics"',
      "Cache-Control": "no-cache",
    } });
  } catch (e) {
    return new Response("Fehler: " + String((e as Error).message ?? e), { status: 500 });
  }
});
