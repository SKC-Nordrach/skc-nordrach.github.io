// Holt die Ligatabellen unserer Mannschaften automatisch von kegel-sport.info und speichert sie in liga_tabellen.
// Außerdem lädt sie die Spielbericht-PDFs unserer neuen Spiele herunter (Tabelle bericht_pdfs); der Vorstand
// prüft sie in der App unter Verwaltung → Spielberichte und speichert sie dort (Einzelergebnisse für die Schnittliste).
// Aufruf 1: per Cron (Sa/So abends, Mo früh) mit Header x-cron-secret
// Aufruf 2: aus der App durch den Vorstand („Jetzt abrufen“) mit dessen Anmeldung
// kegel-sport.info ist eine Oracle-APEX-Anwendung ohne Schnittstelle: Wir bauen eine Browser-Sitzung nach
// (Startseite → Verband → Ligaseite) und lesen die Karten-Bereiche (Tabelle, Spiele) über deren Ajax-Abruf.
// Ändert der Verband seine Seite, schlägt der Abruf fehl; dann bekommt der Vorstand eine Push-Nachricht
// und lädt das PDF wie bisher von Hand hoch.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const BASIS = "https://kegel-sport.info/pro26/";
const UA = "SKC-Nordrach-Vereinsapp (Tabellenabruf, wenige Male pro Woche)";
// oeh = Verband/Bezirk auf kegel-sport.info, lga = Liga-ID
const LIGEN = [
  { oeh: "6674", lga: "393", liga: "Bezirksklasse B", mannschaft: 2 },
  { oeh: "6674", lga: "395", liga: "Bezirksklasse 4er", mannschaft: 3 },
  { oeh: "1", lga: "384", liga: "Landesliga Männer", mannschaft: 1 },
];
const MANNSCHAFT_NAME: Record<number, string> = { 1: "Männer 1", 2: "Mixed 1", 3: "Mixed 2" };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret" };
const antwort = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Quelltext ist HTML-kodiert (&#x3F;, &#x2F; usw.)
const dekodiere = (h: string) => h.replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCharCode(parseInt(x, 16))).replace(/&amp;/g, "&");
type Zeile = (string | null | Record<string, unknown>)[];

class Sitzung {
  jar = new Map<string, string>();
  async hol(url: string, init: RequestInit = {}) {
    for (let i = 0; i < 6; i++) {
      const r = await fetch(url, { ...init, redirect: "manual", headers: { ...(init.headers ?? {}), "User-Agent": UA, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
      for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(";"); const [k, ...v] = kv.split("="); this.jar.set(k.trim(), v.join("=")); }
      const loc = r.headers.get("location");
      if (loc && r.status >= 300 && r.status < 400) { url = new URL(loc, url).toString(); init = {}; continue; }
      if (!r.ok) throw new Error(`kegel-sport.info antwortet mit ${r.status}`);
      return await r.text();
    }
    throw new Error("zu viele Weiterleitungen");
  }
  async holBytes(url: string) {
    const r = await fetch(url, { headers: { "User-Agent": UA, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
    if (!r.ok) throw new Error(`Spielbericht: ${r.status}`);
    return { bytes: new Uint8Array(await r.arrayBuffer()), datei: (r.headers.get("content-disposition") ?? "").match(/filename="([^"]+)"/)?.[1] ?? "" };
  }
  // Ligaseite laden und alle Karten-Bereiche abrufen
  async seite(lga: string, extra: Record<string, string> = {}) {
    const namen = ["P23_LGA_ID", ...Object.keys(extra)], werte = [lga, ...Object.values(extra)];
    const h = dekodiere(await this.hol(`${BASIS}f?p=490:23::::23:${namen.join(",")}:${werte.join(",")}`));
    if (/ORA-\d+/.test(h) && !/fetchedData/.test(h)) throw new Error("Ligaseite: " + (h.match(/ORA-\d+[^<]*/) ?? [""])[0]);
    const instanz = (h.match(/name="p_instance" value="(\d+)"/) ?? [])[1];
    const salt = (h.match(/value="(\d+)" id="pSalt"/) ?? [])[1];
    if (!instanz) throw new Error("Ligaseite ohne Sitzung");
    const zeilen: Zeile[] = [];
    for (const m of h.matchAll(/"ajaxIdentifier":"(UkVHSU9O[^"]+)"/g)) {
      const umfeld = h.slice(Math.max(0, m.index! - 1500), m.index! + 800);
      const id = (umfeld.match(/"regionId":"?(\d+)/) ?? [])[1];
      if (!id) continue;
      const ajax = m[1].replace(/\\u002F/g, "/");
      const body = new URLSearchParams({
        p_flow_id: "490", p_flow_step_id: "23", p_instance: instanz, p_debug: "", p_request: "PLUGIN=" + ajax,
        p_json: JSON.stringify({ regions: [{ id, ajaxIdentifier: ajax, fetchData: { version: 1, firstRow: 1, maxRows: 100 } }], salt }),
      });
      const t = await this.hol(`${BASIS}wwv_flow.ajax?p_context=490:23:${instanz}`, { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" } });
      if (!t.includes("fetchedData")) continue;
      const roh = t.trim();
      const j = JSON.parse(roh.startsWith("{") ? roh : "{" + roh + "}");
      zeilen.push(...(j.fetchedData?.values ?? []));
    }
    const saison = (h.match(/(20\d\d\/20\d\d)/) ?? [])[1];
    const stTxt = (h.match(/<option[^>]*selected[^>]*>\s*(\d+)\s*\|/) ?? [])[1]
      ?? String(Math.max(0, ...zeilen.map((z) => +((text(z[3]) + " " + text(z[5])).match(/(\d+)\. Spieltag/) ?? [])[1] || 0)) || "");
    const naechsteSt = (h.match(/id="P23_NEXT_STG_ID"[^>]*value="(\d+)"/) ?? h.match(/name="P23_NEXT_STG_ID"[^>]*value="(\d+)"/) ?? [])[1];
    return { zeilen, saison, spieltag: stTxt ? +stTxt : null, naechsteSt };
  }
}

const text = (x: unknown) => String(x ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const zahl = (x: unknown) => { const n = parseFloat(text(x).replace(",", ".")); return isNaN(n) ? null : n; };
const kurz = (x: unknown) => { const n = zahl(x); return n == null ? "" : String(n).replace(".", ","); };
const paar = (x: unknown) => text(x).split(":").map((s) => zahl(s));
const istTabelle = (z: Zeile) => /^\d+$/.test(text(z[0])) && /:/.test(text(z[6])) && /:/.test(text(z[5]));
const istErgebnis = (z: Zeile) => /\|/.test(text(z[3]));
const istKommend = (z: Zeile) => /Spieltag/.test(text(z[5])) && !/\|/.test(text(z[3]));
// "SA 12.12.2026 12:00" -> "Sa. 12.12. 12:00"
const datumKurz = (s: string) => s.replace(/^(\w)(\w)\s+(\d\d\.\d\d\.)\d{4}\s+(\d\d:\d\d).*$/, (_, a, b, d, z) => `${a}${b.toLowerCase()}. ${d} ${z}`);

function tabelleAus(zeilen: Zeile[]) {
  return zeilen.filter(istTabelle).map((z) => {
    const [mpP, mpM] = paar(z[5]);
    return { pl: +text(z[0]), team: text(z[1]), werte: { sp: zahl(z[2]), kegel: zahl(z[3]), mp: mpP, diff: mpP != null && mpM != null ? mpP - mpM : null, tp: text(z[6]).replace(/\s/g, "") } };
  });
}

async function holeLiga(s: Sitzung, l: typeof LIGEN[number]) {
  const g = await s.seite(l.lga, { P23_TAB_SEL: "G" });
  const gesamt = tabelleAus(g.zeilen);
  if (!gesamt.length) throw new Error(`${l.liga}: keine Tabelle gefunden`);
  if (!g.saison || !g.spieltag) throw new Error(`${l.liga}: Saison oder Spieltag nicht erkannt`);
  const heim = tabelleAus((await s.seite(l.lga, { P23_TAB_SEL: "H" })).zeilen);
  const ausw = tabelleAus((await s.seite(l.lga, { P23_TAB_SEL: "A" })).zeilen);
  const begegnungen = g.zeilen.filter(istErgebnis).map((z) => {
    const [termin, , ort] = text(z[3]).split("|").map((x) => x.trim());
    const mitErgebnis = zahl(z[4]) != null;
    return { heim: text(z[1]), gast: text(z[2]), mp: mitErgebnis ? `${kurz(z[6])}:${kurz(z[9])}` : "", sp: mitErgebnis ? `${kurz(z[5])}:${kurz(z[8])}` : "",
      kegel: mitErgebnis ? `${kurz(z[4])}:${kurz(z[7])}` : "", status: mitErgebnis ? "" : "Spiel beendet, noch kein Ergebnis", ort: ort ?? "", hinweis: mitErgebnis ? "" : `Spielende: ${datumKurz(termin)}` };
  });
  let naechster: { heim: string; gast: string; ort: string; datum: string }[] = [];
  if (g.naechsteSt) {
    const n = await s.seite(l.lga, { P23_STG_ID: g.naechsteSt, P23_TAB_SEL: "G" });
    naechster = n.zeilen.filter(istKommend).map((z) => ({ heim: text(z[1]), gast: text(z[2]), ort: text(z[4]), datum: datumKurz(text(z[3])) }));
  }
  const tabelle = gesamt.map((r) => ({ pl: r.pl, team: r.team, gesamt: r.werte, heim: heim.find((x) => x.team === r.team)?.werte ?? null, ausw: ausw.find((x) => x.team === r.team)?.werte ?? null }));
  // Unsere fertigen Spiele mit Download-Link zum Spielbericht (Spalte 0 = Spiel-ID wie im Bericht)
  const berichte = g.zeilen.filter((z) => istErgebnis(z) && zahl(z[4]) != null && /nordrach/i.test(text(z[1]) + text(z[2])) && /PDFDOWNLOAD/.test(text(z[11])))
    .map((z) => ({ id: text(z[0]), link: text(z[11]), spiel: `${text(z[1])} – ${text(z[2])}` }));
  return { saison: g.saison, liga: l.liga, spieltag: g.spieltag, tabelle, begegnungen, naechster, berichte };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const body = await req.json().catch(() => ({}));
  const test = !!body.test;   // test: nur abrufen und anzeigen, nichts speichern
  const cron = req.headers.get("x-cron-secret");
  let von: string | null = null;
  if (cron) {
    if (cron !== Deno.env.get("CRON_SECRET")) return antwort({ fehler: "Falsches Cron-Geheimnis" }, 403);
  } else {
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return antwort({ fehler: "Nicht angemeldet" }, 401);
    const { data: p } = await admin.from("profiles").select("rolle, amt, admin, freigegeben").eq("id", u.user.id).single();
    const amt = ["vorstand1", "vorstand2", "sportwart1", "sportwart2", "kassierer", "schriftfuehrer", "eventmanager"];
    if (!p?.freigegeben || !(p.admin || p.rolle === "vorstand" || amt.includes(p.amt ?? ""))) return antwort({ fehler: "Nur für den Vorstand" }, 403);
    von = u.user.id;
  }
  const stand = "automatisch " + new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(/,/g, "");
  const ergebnis: unknown[] = [], fehler: string[] = [], neueBerichte: string[] = [];
  const s = new Sitzung();
  try {
    // Startseite, dann je Verband den Verbandslink mit frischer Prüfsumme aus der Startseite nehmen
    let bekannt = dekodiere(await s.hol(BASIS + "f?p=490:100::::::"));
    let aktOeh = "";
    for (const l of LIGEN) {
      try {
        if (l.oeh !== aktOeh) {
          const link = (bekannt.match(new RegExp(`f\\?p=490:100:\\d*:SET_OEH:::A_OEH_ID:${l.oeh}&cs=[\\w-]+`)) ?? [])[0];
          if (!link) throw new Error(`Verband ${l.oeh} nicht auf der Startseite gefunden`);
          bekannt += dekodiere(await s.hol(BASIS + link));
          aktOeh = l.oeh;
        }
        const r = await holeLiga(s, l);
        if (test) { ergebnis.push(r); continue; }
        // Spielberichte unserer Spiele holen, die weder gespeichert noch schon abgeholt sind
        for (const b of r.berichte) {
          try {
            const [{ data: da }, { data: liegt }] = await Promise.all([
              admin.from("spielberichte").select("id").eq("ks_spiel_id", b.id).maybeSingle(),
              admin.from("bericht_pdfs").select("ks_spiel_id").eq("ks_spiel_id", b.id).maybeSingle(),
            ]);
            if (da || liegt) continue;
            const { bytes, datei } = await s.holBytes(BASIS + b.link);
            if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("kein PDF erhalten");
            let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
            const { error } = await admin.from("bericht_pdfs").insert({ ks_spiel_id: b.id, mannschaft: l.mannschaft, spieltag: r.spieltag, spiel: b.spiel, dateiname: datei, pdf_base64: btoa(bin) });
            if (error) throw error;
            neueBerichte.push(`${MANNSCHAFT_NAME[l.mannschaft]} ST ${r.spieltag}`);
          } catch (e) { fehler.push(`${l.liga} Spielbericht ${b.id}: ${(e as Error).message}`); }
        }
        const mitErgebnis = r.begegnungen.filter((b) => b.mp).length;
        if (!mitErgebnis) { ergebnis.push({ liga: l.liga, spieltag: r.spieltag, uebersprungen: "noch keine Ergebnisse" }); continue; }
        const { data: alt } = await admin.from("liga_tabellen").select("daten").eq("saison", r.saison).eq("liga", r.liga).eq("spieltag", r.spieltag).maybeSingle();
        const gleich = alt && JSON.stringify(alt.daten?.tabelle) === JSON.stringify(r.tabelle) && JSON.stringify(alt.daten?.begegnungen) === JSON.stringify(r.begegnungen);
        if (gleich) { ergebnis.push({ liga: l.liga, spieltag: r.spieltag, unveraendert: true }); continue; }
        const { error } = await admin.from("liga_tabellen").upsert({ saison: r.saison, liga: r.liga, spieltag: r.spieltag, mannschaft: l.mannschaft, stand,
          daten: { liga: r.liga, saison: r.saison, spieltag: r.spieltag, stand, begegnungen: r.begegnungen, tabelle: r.tabelle, naechster: r.naechster },
          hochgeladen_von: von, hochgeladen_am: new Date().toISOString() }, { onConflict: "saison,liga,spieltag" });
        if (error) throw error;
        const wir = r.tabelle.find((t) => /nordrach/i.test(t.team));
        ergebnis.push({ liga: l.liga, spieltag: r.spieltag, gespeichert: true, platz: wir?.pl, neu: !alt });
      } catch (e) { fehler.push(`${l.liga}: ${(e as Error).message}`); }
    }
  } catch (e) { fehler.push((e as Error).message); }

  // Neue Spielberichte: Vorstand zum Prüfen auffordern
  if (neueBerichte.length && !test) {
    await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/push", { method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-secret": Deno.env.get("CRON_SECRET")! },
      body: JSON.stringify({ typ: "berichte_neu", text: neueBerichte.join(", ") }) }).catch(() => {});
  }
  // Fehler beim Cron-Abruf: Vorstand per Push informieren
  if (fehler.length && cron && !test) {
    await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/push", { method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-secret": Deno.env.get("CRON_SECRET")! },
      body: JSON.stringify({ typ: "abruf_fehler", text: fehler.join("; ") }) }).catch(() => {});
  }
  return antwort({ ergebnis, neueBerichte, fehler });
});
