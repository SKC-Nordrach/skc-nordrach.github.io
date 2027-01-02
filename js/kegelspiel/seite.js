// Gäste starten ein Kegelspiel am Tisch und bedienen es am Handy (spiel.html). Kein Konto, nichts von der Vereins-App ist hier zu sehen.
// Gesprochen wird nur mit kegelspiel_lage, _starten, _stand und _griff. Die Nummer des Auftrags liegt auf diesem Handy und ist der Ausweis für das Spiel.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js?v=223';
import { SPIELE, bahnenJeTeam, bahnHinweis, namenHinweis, namenListe, teamzahlen } from './spiele.js?v=223';

const $ = s => document.querySelector(s), E = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const KEY = 'skc-kegelspiel', FARBEN = ['#D9480F', '#1546D8', '#2E7D32', '#C62828'];
const lese = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const merke = m => { try { m ? localStorage.setItem(KEY, JSON.stringify(m)) : localStorage.removeItem(KEY); } catch { /* privates Fenster: gilt bis zum Schließen */ } };
let mein = lese(), lage = null, schritt = 'wahl', bahnen = [], spiel = null, namen = [], teams = 0, code = '', fehler = '', stand = null, uhr, gemeldet = '', team = 0, sendet = false;

async function rpc(name, werte = {}) {
  const a = new AbortController(), t = setTimeout(() => a.abort(), 10000);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/kegelspiel_${name}`, { method: 'POST', cache: 'no-store', signal: a.signal,
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, body: JSON.stringify(werte) });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

const wahlen = () => SPIELE.filter(s => (lage?.spiele || []).includes(s.id));
const frei = b => lage?.bahnen?.[b - 1] === 'frei';
const kopf = t => { $('#titel').textContent = t; document.title = `${t} – SKC Nordrach`; };

// Nur neu zeichnen, wenn sich etwas geändert hat: Sonst verliert ein Feld beim Tippen den Fokus
let bild = '';
function zeige(html) { if (html !== bild) { bild = html; $('#inhalt').innerHTML = html; } }

function zeichne() {
  if (mein) return laufend();
  if (!lage) { kopf('Kegelspiel starten'); return zeige(`<section class="karte"><p>${fehler ? E(fehler) : 'Einen Moment, die Bahnen werden abgefragt.'}</p></section>`); }
  if (!lage.an || !wahlen().length) {
    kopf('Kegelspiel starten');
    return zeige('<section class="karte"><h2>Gerade nicht möglich</h2><p>Der Liveticker an der Bahn ist aus, oder heute ist ein Heimspiel. Sobald es geht, erscheint hier die Auswahl.</p></section>');
  }
  schritt === 'wahl' ? auswahl() : formular();
}

function auswahl() {
  kopf('Kegelspiel starten');
  bahnen = bahnen.filter(frei);
  const w = wahlen(); if (!w.includes(spiel)) spiel = w.length === 1 ? w[0] : null;
  const keine = ![1, 2, 3, 4].some(frei);
  zeige(`<h2 id="hb">Eure Bahnen</h2><div class="bahnen" role="group" aria-labelledby="hb">${[1, 2, 3, 4].map(b => `<button type="button" data-bahn="${b}" aria-pressed="${bahnen.includes(b)}" ${frei(b) ? '' : 'disabled'}><b>${b}</b>${frei(b) ? '' : `<small>${lage.bahnen?.[b - 1] === 'spiel' ? 'Spiel läuft' : 'Training'}</small>`}</button>`).join('')}</div>
  <p class="leise">${keine ? 'Gerade sind alle Bahnen belegt.' : 'Auf einer Bahn wechselt ihr euch ab. Mit zwei Bahnen hat jedes Team seine eigene.'}</p>
  <h2 id="hs">Spiel</h2><div class="spiele" role="group" aria-labelledby="hs">${w.map(s => `<button type="button" data-spiel="${s.id}" aria-pressed="${s === spiel}"><b>${E(s.name)}</b><span>${E(s.satz)}</span></button>`).join('')}</div>
  <p class="fehler" role="alert">${E(fehler)}</p><button type="button" class="haupt" data-tu="weiter">Weiter</button>`);
}

function felder(t) {
  return namen[t].map((n, i) => `<input data-t="${t}" data-i="${i}" value="${E(n)}" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="next" aria-label="${E(spiel.teams[t])}, Name ${i + 1}" placeholder="Name ${i + 1}">`).join('');
}
function formular() {
  kopf(spiel.name);
  const b = [...bahnen].sort(), z = teamzahlen(spiel, bahnen), frei = spiel.namen[0] === 0;
  if (!z.includes(teams)) teams = z[0];
  zeige(`<button type="button" class="zurueck" data-tu="zurueck">‹ Bahn und Spiel ändern</button>
  <section class="karte"><h2>So stellt ihr die Bahn ein</h2><ol>${spiel.tasten.map(t => `<li>Taste <kbd>${E(t)}</kbd> drücken</li>`).join('')}</ol><p class="leise">${b.length > 1 ? `An Bahn ${b.join(' und an Bahn ')}.` : `An Bahn ${b[0]}.`} Hilfe gibt es an der Theke.</p></section>
  <section class="karte"><h2>So geht es</h2><ul>${spiel.regeln.map(r => `<li>${E(r)}</li>`).join('')}</ul></section>
  ${z.length > 1 ? `<h2 id="ht">Wie viele Teams?</h2><div class="wahl" role="group" aria-labelledby="ht">${z.map(n => `<button type="button" data-teams="${n}" aria-pressed="${n === teams}">${n}</button>`).join('')}</div>` : ''}
  ${spiel.teams.slice(0, teams).map((t, i) => `<h2>${spiel.teams.length > 1 ? `<i style="background:${FARBEN[i]}"></i>` : ''}${E(t)}${b.length > 1 ? `, Bahn ${b[i]}` : ''}</h2><div class="namen" data-namen="${i}">${felder(i)}</div>`).join('')}
  <p class="leise">${frei ? 'Namen sind freiwillig.' : spiel.teams.length > 1 ? `Je Team ${spiel.namen[0]} bis ${spiel.namen[1]} Namen.` : `${spiel.namen[0]} bis ${spiel.namen[1]} Mitspieler, in der Reihenfolge, in der ihr werft.`} Sie stehen auf dem Fernseher und werden nach dem Spiel gelöscht. Vornamen genügen.</p>
  <h2><label for="code">Code vom Fernseher</label></h2><input id="code" inputmode="numeric" autocomplete="off" maxlength="4" value="${E(code)}" placeholder="0000" aria-describedby="ch"><p class="leise" id="ch">Vier Ziffern, oben rechts auf dem Fernseher.</p>
  <p class="fehler" id="ff" role="alert"></p><button type="button" class="haupt" data-tu="start">Spiel starten</button>`);
}

async function starte() {
  const f = t => { $('#ff').textContent = t; };
  if (sendet) return;
  if (!/^\d{4}$/.test(code)) { $('#code').focus(); return f('Bitte den Code vom Fernseher eintragen, vier Ziffern.'); }
  const listen = namen.slice(0, teams).map(namenListe), hinweis = namenHinweis(spiel, listen);
  if (hinweis) return f(hinweis);
  f(''); const k = $('[data-tu=start]'); sendet = k.disabled = true; k.textContent = 'Wird gestartet';
  try {
    const r = await rpc('starten', { tv: code, spiel: spiel.id, bahnen: bahnenJeTeam(bahnen, teams), programm: spiel.programm, spieler: listen });
    if (r.fehler) f(r.fehler);
    else { mein = { id: r.id, spiel: spiel.id, namen: spiel.teams.length === 1 ? listen[0] : [] }; merke(mein); stand = { status: 'neu' }; code = ''; schritt = 'wahl'; zeichne(); scrollTo(0, 0); return plane(1000); }
  } catch { f('Keine Verbindung. Bitte noch einmal versuchen.'); } finally { sendet = false; }
  k.disabled = false; k.textContent = 'Spiel starten';
}

function laufend() {
  const s = SPIELE.find(x => x.id === mein.spiel), S = stand?.stand, name = s?.name || 'Kegelspiel';
  kopf(name);
  if (!stand) return zeige(`<section class="karte"><p>${fehler ? E(fehler) : 'Einen Moment, euer Spiel wird geladen.'}</p></section>`);
  if (stand.status === 'abgelehnt') return zeige(`<section class="karte"><h2>Das Spiel konnte nicht starten</h2><p>${E(stand.grund)}</p></section><button type="button" class="haupt" data-tu="neu">Zurück zur Auswahl</button>`);
  if (stand.status === 'ende') return zeige('<section class="karte"><h2>Das Spiel ist beendet</h2><p>Die Namen sind gelöscht. Gut Holz.</p></section><button type="button" class="haupt" data-tu="neu">Neues Spiel</button>');
  if (stand.status === 'neu' || !S) return zeige('<section class="karte"><h2>Gleich geht es los</h2><p>Der Fernseher holt euer Spiel ab, das dauert bis zu 20 Sekunden. Bitte erst werfen, wenn es dort zu sehen ist.</p></section>');
  const T = S.teams, eine = T.length > 1 && T.every(t => t.bahn === T[0].bahn);
  // Die Namen kennt nur dieses Handy. Spielt jeder für sich, stehen die Zahlen in S.zahlen in der Reihenfolge der Namen
  const sieger = [S.sieger ?? []].flat(), wer = i => T.length > 1 ? T[i].name : mein.namen?.[i] || `Name ${i + 1}`;
  const ohne = T.findIndex(x => x.unklar);
  // Auf einer Bahn ergibt sich von selbst, wer gemeint ist: eingetragen wird für das Team, das dran ist, gestrichen beim letzten Wurf
  const dran = Math.max(0, T.findIndex(x => x.dran));
  if (eine) team = ohne >= 0 ? ohne : dran; else if (team >= T.length) team = 0;
  const t = T[team], weg = eine ? S.zuletzt ?? dran : team;
  zeige(`${stand.an === false ? '<p class="hinweis" role="status">Der Fernseher meldet sich gerade nicht. Der Stand hier ist vielleicht alt.</p>' : ''}
  ${S.ende ? `<section class="karte ende" style="background:${sieger.length === 1 && T.length > 1 ? FARBEN[sieger[0]] : '#0A1F44'}"><h2>${sieger.length ? `${sieger.map(i => E(wer(i))).join(' und ')} ${sieger.length > 1 ? 'gewinnen' : 'gewinnt'}` : 'Unentschieden'}</h2></section>` : ''}
  ${T.filter((x, i) => x.neustart && T.findIndex(y => y.bahn === x.bahn && y.neustart) === i).map(x => `<p class="hinweis" role="status">Bitte Bahn ${x.bahn} neu einstellen: ${(s?.tasten || []).map(E).join(', dann ')}.</p>`).join('')}
  ${ohne >= 0 ? `<p class="hinweis" role="status">Die Kamera hat bei ${E(T[ohne].name)} einen Wurf nicht erkannt. Bitte unten die Kegel antippen.</p>` : ''}
  <div class="teams">${T.map((x, i) => `<section class="karte" style="border-top:6px solid ${FARBEN[i]}"><h3>${E(x.name)}</h3><p>${eine ? (x.dran && !S.ende ? 'Jetzt dran' : '&nbsp;') : `Bahn ${x.bahn}`}</p><b>${E(x.rest ?? x.zahl ?? '')}</b>${x.rest != null ? '<small>noch am Baum</small>' : ''}<p>${x.wurf} ${x.wurf === 1 ? 'Wurf' : 'Würfe'}</p><p>${x.letzter ? E(x.letzter.text || `Letzter Wurf: ${x.letzter.k ?? 'nicht erkannt'}`) : 'Noch kein Wurf'}</p></section>`).join('')}</div>
  ${T.length === 1 && S.zahlen?.length ? `<section class="karte"><h2>Stand</h2><ul class="stand">${S.zahlen.map((z, i) => `<li><span>${E(wer(i))}</span><b>${E(z)}</b></li>`).join('')}</ul></section>` : ''}
  <section class="karte"><h2>Etwas stimmt nicht?</h2><p class="leise">Die Kamera zählt von selbst mit. Nur wenn ein Wurf fehlt oder falsch ist, hier berichtigen.</p>
  ${eine ? `<p><b>${E(t.name)}</b>: Kegel antippen, um einen Wurf einzutragen.</p>` : T.length > 1 ? `<div class="wer" role="group" aria-label="Team">${T.map((x, i) => `<button type="button" data-team="${i}" aria-pressed="${i === team}">${E(x.name)}</button>`).join('')}</div>` : ''}
  <div class="zahlen" role="group" aria-label="Kegel nachtragen">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button type="button" data-griff="wurf" data-kegel="${k}" ${S.ende && !t.unklar ? 'disabled' : ''}>${k}</button>`).join('')}</div>
  <div class="zwei"><button type="button" data-griff="streichen" data-fuer="${weg}" ${T[weg].wurf ? '' : 'disabled'}>Letzten Wurf streichen</button><button type="button" data-griff="weiter" ${S.ende || eine && !t.dran ? 'disabled' : ''}>Person überspringen</button></div>
  <p class="leise" role="status">${E(gemeldet)}</p></section>
  <div class="zwei"><button type="button" data-griff="nochmal" data-frage="Wirklich von vorn?">Noch einmal von vorn</button><button type="button" data-griff="ende" data-frage="Wirklich beenden?">Spiel beenden</button></div>`);
}

async function griff(was, kegel, fuer = team) {
  if (sendet) return;
  sendet = true; gemeldet = 'Wird übernommen.'; zeichne();
  try {
    const mit = ['wurf', 'streichen', 'weiter'].includes(was);
    const r = await rpc('griff', { auftrag: mein.id, was, ...(mit ? { team: fuer } : {}), ...(was === 'wurf' ? { kegel } : {}) });
    gemeldet = r.fehler || (was === 'wurf' ? `${kegel} eingetragen, gleich auf dem Fernseher.` : 'Gleich auf dem Fernseher.');
  } catch { gemeldet = 'Keine Verbindung. Bitte noch einmal versuchen.'; } finally { sendet = false; }
  zeichne(); plane(1500); setTimeout(() => { gemeldet = ''; }, 6000);
}

// Abfragen nur, solange die Seite zu sehen ist: im Spiel alle 5 Sekunden, auf der Auswahl alle 15
function plane(ms) { clearTimeout(uhr); uhr = setTimeout(hole, ms); }
async function hole() {
  if (document.hidden) return;
  const fuer = mein?.id;
  try {
    if (mein) { const r = await rpc('stand', { auftrag: mein.id }); if (mein?.id === fuer) stand = r; } else lage = await rpc('lage');
    fehler = '';
  } catch (e) {
    fehler = e.message === '404' ? 'Kegelspiele am Handy gibt es noch nicht.' : 'Keine Verbindung. Es wird gleich noch einmal versucht.';
    if (!mein && schritt === 'wahl') lage = null;
  }
  if (!(schritt === 'form' && !mein)) zeichne();   // beim Tippen nichts umbauen
  if (!mein || !['ende', 'abgelehnt'].includes(stand?.status)) plane(mein ? stand?.status === 'neu' ? 1500 : 5000 : 15000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) hole(); });

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.bahn) { const n = +d.bahn; bahnen = bahnen.includes(n) ? bahnen.filter(x => x !== n) : [...bahnen, n]; fehler = ''; return zeichne(); }
  if (d.spiel) { spiel = SPIELE.find(s => s.id === d.spiel); fehler = ''; return zeichne(); }
  if (d.teams) { teams = +d.teams; return zeichne(); }
  if (d.team) { team = +d.team; return zeichne(); }
  if (d.griff) {
    if (d.frage && !d.sicher) { const alt = b.textContent; d.sicher = 1; b.textContent = d.frage; setTimeout(() => { if (b.isConnected) { delete d.sicher; b.textContent = alt; } }, 4000); return; }
    return griff(d.griff, +d.kegel, d.fuer ? +d.fuer : team);
  }
  if (d.tu === 'weiter') {
    fehler = !bahnen.length ? 'Bitte zuerst eure Bahn antippen.' : !spiel ? 'Bitte ein Spiel antippen.' : bahnHinweis(spiel, bahnen);
    if (!fehler) { schritt = 'form'; if (namen.length !== spiel.teams.length) namen = spiel.teams.map(() => ['', '']); scrollTo(0, 0); }
    return zeichne();
  }
  if (d.tu === 'zurueck') { schritt = 'wahl'; zeichne(); return hole(); }
  if (d.tu === 'start') return starte();
  if (d.tu === 'neu') { mein = stand = null; merke(null); namen = []; schritt = 'wahl'; bahnen = []; lage = null; gemeldet = ''; team = 0; bild = ''; zeichne(); return hole(); }
});
document.addEventListener('input', e => {
  const f = e.target;
  if (f.id === 'code') { code = f.value = f.value.replace(/\D/g, ''); $('#ff').textContent = ''; return; }
  if (!f.dataset.t) return;
  const t = +f.dataset.t, liste = namen[t]; liste[+f.dataset.i] = f.value;
  if (liste.at(-1).trim() && liste.length < spiel.namen[1]) {   // immer ein leeres Feld mehr
    liste.push(''); const k = document.createElement('template'); k.innerHTML = felder(t); f.parentElement.append(k.content.lastElementChild);
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault(); if (e.target.id === 'code') return starte();
  const alle = [...document.querySelectorAll('#inhalt input')]; alle[alle.indexOf(e.target) + 1]?.focus();
});
zeichne(); hole();
