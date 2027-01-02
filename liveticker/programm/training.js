// Tab „Training“ der Bedienseite: laufende Bahnen, Wurfliste, Auswertung und Video.
import { werte, raeumt, prozent, komma, GASSEN } from '/wurfauswertung.js';
const LAGE = { 1: [50, 92], 2: [29, 71], 3: [71, 71], 4: [8, 50], 5: [50, 50], 6: [92, 50], 7: [29, 29], 8: [71, 29], 9: [50, 8] };
const FARBE = { r: '#0A1F44', l: '#1546D8', v: '#5B6472', x: '#b01515' };
const datum = t => new Date(t * 1000).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const kegelbild = f => `<svg viewBox="-6 -6 112 112" style="display:block;width:100%;max-width:230px;margin:auto" role="img" aria-label="Kegelbild">${Object.entries(LAGE).map(([k, [x, y]]) => f(+k, x, y)).join('')}</svg>`;
let liste = [], durchgaenge = [], jetzt = null, daten = null, wahl = null, film = null, gelesen = 0;

const holeJson = async p => (await fetch(p)).json();
holeJson('/api/eigene').then(n => { $('eigene').innerHTML = n.map(x => `<option value="${E(x)}">`).join(''); });

// Oben: was gerade läuft
$('tlive').innerHTML = [0, 1, 2, 3].map(b => `<div><b>Bahn ${b + 1}</b> <span class="leise" id="tl-${b}"></span><input id="tn-${b}" list="eigene" placeholder="Name (freiwillig)" aria-label="Name auf Bahn ${b + 1}" autocomplete="off"></div>`).join('');
for (let b = 0; b < 4; b++) $('tn-' + b).onchange = async e => { const p = S.training.bahnen[b]; e.target.blur(); if (p) { await tu('training_name', { id: S.training.id, spieler: p.spieler, name: e.target.value }); laden(); } };
$('tmodus').onclick = () => tu('modus', { art: S.training.modus === 'training' ? 'spiel' : 'training' });
$('astart').onchange = e => tu('autostart', { an: e.target.checked });
// Livestream auf YouTube, siehe stream.py
$('stansp').onchange = e => tu('stream', { an_spiel: e.target.checked });
$('ytb').onclick = e => S.stream.laeuft ? sicher(e.target, 'Stream wirklich beenden?', () => tu('stream', { heute: false })) : tu('stream', { heute: S.stream.heute_aus });
$('stan').onchange = e => tu('stream', { an: e.target.checked });
$('strb').onclick = () => tu('stream', { heute: S.stream.heute_aus });
$('stf').onsubmit = async e => { e.preventDefault(); if (await tu('stream', { kennung: $('sti').value, geheim: $('sts').value })) { e.target.reset(); $('std').open = false; } };
$('stv').onclick = async () => { const f = window.open('', '_blank'), r = await tu('stream', { verbinden: true }); if (r?.adresse) f.location = r.adresse; else f?.close(); };
$('stw').onclick = e => sicher(e.target, 'Vorhandene Videos löscht das Programm dann nicht mehr. Trotzdem?', () => tu('stream', { trennen: true }));
// Highlights als Short, siehe highlights.py
$('hlan').onchange = async e => { if (!await tu('highlights', { an: e.target.checked })) e.target.checked = !e.target.checked; };
$('hll').onclick = () => tu('highlights', { laden: true });
$('hlp').onclick = () => tu('highlights', { probe: true });

function laufend() {
  if (!S) return;
  const t = S.training;
  if (!tabHand && t.modus) { const n = t.modus === 'training' ? 'training' : 'spieltag'; if ($(n).hidden) zeige(n); }
  $('astart').checked = S.autostart;
  const y = S.stream;
  $('stansp').checked = y.an_spiel; $('stansp').disabled = !y.kanal;
  $('stan').checked = y.an; $('stan').disabled = !y.kanal; $('stv').hidden = !y.kennung; $('stw').hidden = !y.kanal;
  $('stv').textContent = y.kanal ? 'Neu verbinden' : 'Mit YouTube verbinden';
  $('stk').textContent = y.kanal ? `Verbunden mit dem Kanal „${y.kanal}“.` : y.kennung ? 'Zugang gespeichert, jetzt verbinden.' : 'Zuerst unten den Zugang zum Google-Projekt eintragen.';
  $('stk').className = y.kanal ? 'gut' : '';
  const h = S.highlights, mal = (n, t) => n ? ` ${n} ${t}.` : '';
  $('hlan').checked = h.an; $('hlan').disabled = !y.kanal || !h.ffmpeg && !h.an;
  $('hll').hidden = h.ffmpeg; $('hll').disabled = h.laedt; $('hlp').disabled = !y.kanal || !h.ffmpeg || h.probe || y.laeuft;
  $('hlt').textContent = (h.text || (!y.kanal ? 'Zuerst oben mit YouTube verbinden.' : h.ffmpeg ? '' : 'Zuerst den Videoschnitt laden.')) + mal(h.wartet, 'noch nicht hochgeladen') + mal(h.oben, 'in den letzten 30 Tagen hochgeladen') + mal(h.kaputt, 'nicht gelungen');
  $('hlt').className = h.text && !h.gut ? 'schlecht' : '';
  $('strz').hidden = !y.an || S.training.modus !== 'training';
  $('strt').textContent = 'YouTube: ' + y.text; $('strt').className = y.gut ? 'gut' : 'schlecht';
  $('strb').textContent = y.laeuft ? 'Stream beenden' : y.heute_aus ? 'Heute doch streamen' : 'Heute nicht streamen'; $('strb').className = y.laeuft ? 'jetzt' : '';
  $('tgrund').innerHTML = t.modus === 'training' ? `<b>Training läuft von selbst mit.</b> <span class="leise">${E(t.grund)}</span>` : `<b>Heute wird der Liveticker geführt.</b> <span class="leise">${E(t.grund)}</span>`;
  $('tmodus').textContent = t.modus === 'training' ? 'Heute doch ein Spiel' : 'Heute doch Training';
  $('tlive').hidden = !t.an;
  for (let b = 0; b < 4; b++) {
    const p = t.bahnen[b], f = $('tn-' + b);
    $('tl-' + b).textContent = p?.wurf ? `${p.wurf} Wurf, ${p.kegel}` : 'noch kein Wurf';
    f.disabled = !p;
    if (document.activeElement !== f) f.value = p?.name ?? '';
  }
  if (!$('training').hidden && Date.now() - gelesen > 5000) laden();
}
setInterval(laufend, 1000);

// Darunter: die gespeicherten Durchgänge
async function laden() {
  gelesen = Date.now();
  liste = await holeJson('/api/wuerfe');
  durchgaenge = liste.flatMap(d => d.spieler.map(s => ({ id: d.id, i: s.i, name: s.name, wurf: s.wurf, am: d.am, titel: d.art === 'spiel' ? d.titel : 'Training' })));
  const namen = [...new Set(durchgaenge.map(d => d.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')), alt = $('twer').value;
  setze($('twer'), [['', 'Alle'], ...namen.map(n => [n, n])], namen.includes(alt) ? alt : '');
  fuelle();
}
function setze(feld, optionen, wert) {
  const h = optionen.map(([v, t]) => `<option value="${E(v)}">${E(t)}</option>`).join('');
  if (feld.dataset.h !== h) { feld.dataset.h = h; feld.innerHTML = h; }
  feld.value = wert;
}
function fuelle() {
  const wer = $('twer').value, l = durchgaenge.filter(d => !wer || d.name === wer), alt = $('twann').value;
  const o = l.map(d => [`${d.id}/${d.i}`, `${datum(d.am)}, ${d.titel}, ${wer ? '' : (d.name || 'ohne Namen') + ', '}${d.wurf} Wurf`]);
  if (wer && l.length > 1) o.unshift([`letzte/${wer}`, `Die letzten ${Math.min(5, l.length)} zusammen`]);
  setze($('twann'), o, o.some(([v]) => v === alt) ? alt : o.find(([v]) => !v.startsWith('letzte'))?.[0] ?? '');
  zeichne();
}
$('twer').onchange = () => { wahl = null; $('twann').value = ''; fuelle(); };
$('twann').onchange = () => { wahl = null; zeichne(); };

async function zeichne() {
  const v = $('twann').value, wer = $('twer').value;
  for (const i of ['terg', 'tk3', 'wv', 'tpers', 'tnl']) $(i).hidden = !v;
  if (!v) { $('terg').hidden = false; $('terg').innerHTML = '<p>Noch keine Würfe gespeichert. Sobald jemand spielt, erscheinen sie hier von selbst.</p>'; return; }
  const mehrere = v.startsWith('letzte/'), l = mehrere ? durchgaenge.filter(d => d.name === wer).slice(0, 5) : durchgaenge.filter(d => `${d.id}/${d.i}` === v);
  const neu = (await Promise.all(l.map(async d => ({ ...d, saetze: (await holeJson('/api/wuerfe/' + d.id)).spieler?.[d.i]?.saetze ?? [] })))).filter(d => d.saetze.length);
  if ($('twann').value !== v) return;
  const stempel = v + JSON.stringify(neu);
  if (stempel === jetzt) return;
  jetzt = stempel; daten = neu;
  const saetze = daten.flatMap(d => d.saetze.map(s => ({ d, s }))).filter(x => x.s.length), nur = saetze.map(x => x.s), a = werte(nur), d = daten[0];
  $('tnl').hidden = mehrere || d?.titel !== 'Training'; if (document.activeElement !== $('tname')) $('tname').value = d?.name ?? '';
  $('terg').innerHTML = `<div class="zahlen"><span><b>${a.kegel}</b> Kegel</span><span><b>${a.volle ?? '–'}</b> Volle</span><span><b>${a.abr ?? '–'}</b> Abräumen</span><span><b>${a.neuner}</b> Neuner</span><span><b>${a.fehl}</b> Fehlwürfe</span><span class="leise">${a.wurf} Wurf</span></div>` +
    (mehrere ? '' : saetze.map(({ s }, i) => { const m = new Map(s.map(w => [w.n, w])); return `<div class="satz"><b>Satz ${i + 1}</b>${Array.from({ length: 30 }, (_, n) => { const w = m.get(n + 1), k = `${i}-${n + 1}`; return w ? `<button type="button" class="w ${w.k === 9 ? 'n' : w.k === 0 ? 'f' : raeumt(w) ? 'r' : ''} ${w.video ? 'v' : ''}" data-w="${k}" aria-pressed="${wahl === k}" aria-label="Satz ${i + 1}, Wurf ${n + 1}: ${w.k ?? 'nicht gesehen'}${raeumt(w) ? ', Bild geräumt' : ''}">${w.k ?? '–'}</button>` : '<span></span>'; }).join('')}<b>${s.at(-1).s}</b></div>`; }).join('') +
      '<small>Dunkel ist eine Neun, rot umrandet ein Fehlwurf, grün unterstrichen ein geräumtes Bild, blaue Ecke heißt mit Video. Erst 15 Volle, dann 15 Abräumen.</small>');
  $('tk3').innerHTML = karten(a);
  $('tpers').hidden = mehrere; $('tvn').textContent = d?.name || ''; $('tvideo').closest('label').hidden = !d?.name; $('tvideo').checked = S.training.video_ja.includes(d?.name);
  zeigeWurf();
}
function karten(a) {
  const g = a.gasse, zeile = (n, x, rot) => `<tr><td>${n}<br><small>${x.t} von ${x.n} Würfen</small></td><td${rot ? ' class="schlecht"' : ''}>${x.n ? prozent(x.t, x.n) + ' %' : '–'}</td></tr>`;
  const schwach = a.links.n >= 8 && a.rechts.n >= 8 ? a.links.t / a.links.n - a.rechts.t / a.rechts.n : 0;
  return `<section><h2>Gasse</h2>${g ? `<small>Aus dem Lauf der Kugel, bei ${Object.values(g).reduce((s, x) => s + x.n, 0)} von ${a.neun} Würfen erkannt</small><div class="bal">${Object.keys(GASSEN).map(k => g[k].n ? `<i style="flex:${g[k].n};background:${FARBE[k]}">${g[k].anteil}</i>` : '').join('')}</div><table class="wert">${Object.keys(GASSEN).map(k => `<tr><td><span style="color:${FARBE[k]}">■</span> ${GASSEN[k]}<br><small>${g[k].n} Würfe, ${g[k].neuner} Neuner, im Schnitt ${komma(g[k].schnitt)}</small></td><td>${g[k].anteil} %</td></tr>`).join('')}</table>` : '<p class="leise">In diesen Würfen war die Kugel nicht klar genug zu sehen.</p>'}</section>
  <section><h2>Abräumen</h2><table class="wert"><tr><td>Bild ganz abgeräumt</td><td>${a.geraeumt} mal</td></tr><tr><td>Anwurf im Schnitt</td><td>${komma(a.anwurf)}</td></tr></table><p style="margin:8px 0 0"><b>Treffer auf den Rest</b></p><table class="wert">${zeile('Links (2, 4, 7)', a.links, schwach <= -.15)}${zeile('Rechts (3, 6, 8)', a.rechts, schwach >= .15)}${zeile('Alle anderen Bilder', a.andere)}</table></section>`;
}

// Rechts: der angeklickte Wurf
$('terg').onclick = e => { const k = e.target.dataset?.w; if (k) { wahl = k; document.querySelectorAll('#terg [data-w]').forEach(b => b.setAttribute('aria-pressed', b.dataset.w === k)); zeigeWurf(); } };
async function zeigeWurf() {
  const [i, n] = (wahl ?? '').split('-').map(Number), w = wahl && daten?.[0]?.saetze.filter(s => s.length)[i]?.find(x => x.n === n), kasten = $('wv');
  const schluessel = JSON.stringify([daten?.[0]?.id, wahl, w]);
  if (kasten.dataset.s === schluessel) return;
  kasten.dataset.s = schluessel;
  if (film) { URL.revokeObjectURL(film); film = null; }
  if (!w) { kasten.innerHTML = '<h2>Einzelner Wurf</h2><p class="leise">Einen Wurf anklicken, dann erscheinen hier Kegelbild und Video.</p>'; return; }
  const text = [w.k == null ? 'Kegelzahl nicht gesehen' : `${w.k} ${w.k === 1 ? 'Kegel' : 'Kegel'}`, GASSEN[w.g]].filter(Boolean).join(', ');
  kasten.innerHTML = `<h2>Satz ${i + 1}, Wurf ${n}</h2><div id="wfilm"></div><div class="unter">${w.steht ? kegelbild((k, x, y) => { const vorher = w.vor && !w.vor.includes(k), steht = w.steht.includes(k); return `<circle cx="${x}" cy="${y}" r="10" fill="${steht ? '#fff' : vorher ? '#d5dbe6' : '#0A1F44'}" stroke="${vorher ? '#d5dbe6' : '#0A1F44'}" stroke-width="3"/>`; }) : '<span></span>'}<div><b>${text}</b><br><span class="leise">${!w.steht ? 'Kegelbild nicht gesehen' : w.steht.length ? 'Es stehen noch: ' + w.steht.join(', ') : 'Alles abgeräumt'}</span></div></div>`;
  if (!w.video) return;
  const r = await fetch(`/video/${daten[0].id}/${w.video}`);
  if (kasten.dataset.s !== schluessel) return;
  if (!r.ok) { $('wfilm').innerHTML = '<p class="leise">Das Video ist nicht mehr da oder wird noch geschnitten.</p>'; return; }
  film = URL.createObjectURL(await r.blob());
  $('wfilm').innerHTML = `<video src="${film}" controls autoplay muted loop playsinline></video><div class="reihe" style="margin-top:6px"><button type="button" data-t="1">Normal</button><button type="button" data-t=".25">Zeitlupe</button><button type="button" data-t="0">Bild für Bild</button></div>`;
  const v = $('wfilm').firstChild;
  $('wfilm').onclick = e => { const t = e.target.dataset.t; if (t === '0') { v.pause(); v.currentTime = Math.min(v.duration, v.currentTime + .05); } else if (t) { v.playbackRate = +t; v.play(); } };
}
$('tname').onchange = async e => { const d = daten[0]; e.target.blur(); await tu('training_name', { id: d.id, spieler: d.i, name: e.target.value }); $('twer').value = ''; laden(); };
$('tvideo').onchange = async e => { await tu('video_ja', { name: daten[0].name, ja: e.target.checked }); laden(); };
$('tweg').onclick = e => sicher(e.target, 'Wirklich löschen?', async () => { const d = daten[0]; await tu('wuerfe_loeschen', { id: d.id, spieler: d.i }); wahl = null; laden(); });
