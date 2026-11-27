import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { SUPABASE_URL, SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY, VEREIN, EINSTELLUNGEN } from './config.js';
import { MANNSCHAFTEN, UHRZEITEN, MAX_PRO_UHRZEIT, trainingstag, umfrageOffen, abfahrt, ankunft,
         schnittliste, fahrgeld, parseSpielplanCsv, saisonVon, verlauf } from './logic.js';
import { parseSpielbericht } from './spielbericht.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const S = { session: null, ich: null, mitglieder: [], tab: 'news', sub: {}, cache: {}, entwurf: null };

// ---------- Helfer ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vorstand = () => S.ich?.rolle === 'vorstand';
const name = p => p ? `${p.vorname} ${p.nachname}`.trim() : '?';
const person = id => S.mitglieder.find(m => m.id === id);
const TZ = { timeZone: 'Europe/Berlin' };
const fDatum = d => d ? new Date(d).toLocaleDateString('de-DE', { ...TZ, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) : '–';
const fZeit = d => d ? new Date(d).toLocaleTimeString('de-DE', { ...TZ, hour: '2-digit', minute: '2-digit' }) : '–';
const fTag = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' });
const n2 = x => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const euro = x => `${n2(x)} €`;
const lokalInput = d => { if (!d) return ''; const x = new Date(d); return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };

function toast(text, fehler = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (fehler ? ' fehler' : ''); t.textContent = text;
  document.body.append(t); setTimeout(() => t.remove(), 3500);
}
async function pruef(res, ok) {
  const { error, data } = await res;
  if (error) { toast(error.message, true); throw error; }
  if (ok) toast(ok);
  return data;
}
async function sendePush(titel, text, url = '/', an = null) {
  const { error } = await sb.functions.invoke('push', { body: { titel, text, url, an } });
  if (error) toast('Push konnte nicht gesendet werden: ' + error.message, true);
}
async function ladeMitglieder() {
  S.mitglieder = await pruef(sb.from('profiles').select('*').order('nachname'));
}
const aktiv = () => S.mitglieder.filter(m => m.freigegeben);
// Für Aufstellung, Fahrer und Einsätze: freigeschaltete Mitglieder und Spieler ohne App-Konto
const waehlbar = () => S.mitglieder.filter(m => m.freigegeben || !m.konto)
  .sort((a, b) => (a.nachname + a.vorname).localeCompare(b.nachname + b.vorname, 'de'));
const ZEICHEN = { ja: '✅ ', nein: '❌ ' };
const personOptionen = (sel, leer = '– frei –', rueck = null) =>
  `<option value="">${leer}</option>` + waehlbar().map(m => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${rueck ? (ZEICHEN[rueck.get(m.id)] ?? '❔ ') : ''}${esc(m.nachname)} ${esc(m.vorname)}</option>`).join('');

// ---------- Start / Login ----------
async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  sb.auth.onAuthStateChange((ev, session) => {
    S.session = session;
    if (ev === 'PASSWORD_RECOVERY') return zeigePasswortNeu();
    if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') starteApp();
  });
  const tab = new URLSearchParams(location.search).get('tab');
  if (tab) S.tab = tab;
  starteApp();
}

async function starteApp() {
  if (!S.session) return zeigeLogin();
  const { data } = await sb.from('profiles').select('*').eq('id', S.session.user.id).single();
  S.ich = data;
  if (!S.ich?.freigegeben) return zeigeWarten();
  await ladeMitglieder();
  render();
}

function zeigeLogin(modus = 'login') {
  $('#app').innerHTML = `
  <div class="login">
    <img src="icons/icon-192.png" alt="" class="logo">
    <h1>${esc(VEREIN)}</h1>
    <form id="loginForm" class="karte">
      ${modus === 'registrieren' ? `
        <label>Vorname<input name="vorname" required autocomplete="given-name"></label>
        <label>Nachname<input name="nachname" required autocomplete="family-name"></label>` : ''}
      <label>E-Mail<input name="email" type="email" required autocomplete="email"></label>
      ${modus !== 'vergessen' ? `<label>Passwort<input name="pw" type="password" minlength="8" required autocomplete="${modus === 'login' ? 'current-password' : 'new-password'}"></label>` : ''}
      <button class="btn">${{ login: 'Anmelden', registrieren: 'Konto erstellen', vergessen: 'Link zum Zurücksetzen senden' }[modus]}</button>
    </form>
    <p class="klein">
      ${modus === 'login' ? `<a href="#" data-modus="registrieren">Neues Konto</a> · <a href="#" data-modus="vergessen">Passwort vergessen</a>`
                          : `<a href="#" data-modus="login">Zurück zur Anmeldung</a>`}
    </p>
  </div>`;
  document.querySelectorAll('[data-modus]').forEach(a => a.onclick = e => { e.preventDefault(); zeigeLogin(a.dataset.modus); });
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (modus === 'login') {
      const { error } = await sb.auth.signInWithPassword({ email: f.email, password: f.pw });
      if (error) toast('Anmeldung fehlgeschlagen: ' + error.message, true);
    } else if (modus === 'registrieren') {
      const { data, error } = await sb.auth.signUp({ email: f.email, password: f.pw,
        options: { data: { vorname: f.vorname.trim(), nachname: f.nachname.trim() }, emailRedirectTo: location.origin + location.pathname } });
      if (error) return toast(error.message, true);
      if (!data.session) toast('Bitte bestätige deine E-Mail-Adresse über den Link in der Mail.');
    } else {
      const { error } = await sb.auth.resetPasswordForEmail(f.email, { redirectTo: location.origin + location.pathname });
      error ? toast(error.message, true) : toast('Mail ist unterwegs.');
    }
  };
}

function zeigePasswortNeu() {
  $('#app').innerHTML = `<div class="login"><h1>Neues Passwort</h1>
    <form id="pwForm" class="karte"><label>Neues Passwort<input name="pw" type="password" minlength="8" required></label>
    <button class="btn">Speichern</button></form></div>`;
  $('#pwForm').onsubmit = async e => {
    e.preventDefault();
    await pruef(sb.auth.updateUser({ password: new FormData(e.target).get('pw') }), 'Passwort geändert');
    starteApp();
  };
}

function zeigeWarten() {
  $('#app').innerHTML = `<div class="login"><h1>${esc(VEREIN)}</h1>
    <div class="karte"><p>Hallo ${esc(S.ich?.vorname || '')}, dein Konto ist angelegt.</p>
    <p>Ein Vorstandsmitglied muss dich noch freischalten. Danach siehst du hier alle Bereiche.</p>
    <button class="btn" id="neu">Nochmal prüfen</button>
    <button class="btn zweit" id="raus">Abmelden</button></div></div>`;
  $('#neu').onclick = starteApp;
  $('#raus').onclick = () => sb.auth.signOut();
}

// ---------- Rahmen ----------
const TABS = [
  ['news', 'News', '📰'], ['training', 'Training', '🎳'], ['spiele', 'Aufstellung', '📋'],
  ['schnitt', 'Schnitt', '📊'], ['einsatz', 'Einsatz', '🛠️'],
];

async function render() {
  $('#app').innerHTML = `
    <header><span>${esc(VEREIN)}</span><button class="icon" data-tab="profil" aria-label="Profil">👤</button></header>
    <main id="inhalt"><p class="laden">Lädt …</p></main>
    <nav>${TABS.map(([id, t, i]) => `<button data-tab="${id}" class="${S.tab === id ? 'an' : ''}"><span>${i}</span>${t}</button>`).join('')}</nav>`;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); });
  const views = { news, training, spiele, schnitt, einsatz, profil };
  try { await (views[S.tab] ?? news)(); } catch (e) { console.error(e); $('#inhalt').innerHTML = `<p class="fehlertext">Fehler: ${esc(e.message)}</p>`; }
}
const inhalt = html => { $('#inhalt').innerHTML = html; };
const formDaten = f => Object.fromEntries(new FormData(f));

// ---------- News ----------
async function news() {
  const liste = await pruef(sb.from('news').select('*').order('created_at', { ascending: false }).limit(50));
  inhalt(`
    ${vorstand() ? `<details class="karte"><summary>Neue Nachricht</summary>
      <form id="newsForm"><label>Titel<input name="titel" required></label>
      <label>Text<textarea name="text" rows="4"></textarea></label>
      <label class="check"><input type="checkbox" name="push" checked> Push an alle senden</label>
      <button class="btn">Veröffentlichen</button></form></details>` : ''}
    ${liste.length ? liste.map(n => `<article class="karte">
      <div class="meta">${fDatum(n.created_at)} · ${esc(name(person(n.erstellt_von)))}</div>
      <h3>${esc(n.titel)}</h3><p class="text">${esc(n.text).replace(/\n/g, '<br>')}</p>
      ${vorstand() ? `<button class="link rot" data-del="${n.id}">Löschen</button>` : ''}</article>`).join('')
      : '<p class="leer">Noch keine Neuigkeiten.</p>'}`);
  $('#newsForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const f = formDaten(e.target);
    await pruef(sb.from('news').insert({ titel: f.titel, text: f.text, erstellt_von: S.ich.id }), 'Veröffentlicht');
    if (f.push) await sendePush(f.titel, f.text.slice(0, 120), '?tab=news');
    news();
  });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Nachricht löschen?')) return;
    await pruef(sb.from('news').delete().eq('id', b.dataset.del), 'Gelöscht'); news();
  });
}

// ---------- Training ----------
async function training() {
  const tag = trainingstag();
  const offen = umfrageOffen();
  const eintraege = await pruef(sb.from('training').select('*').eq('datum', tag).order('created_at'));
  const meine = eintraege.filter(e => e.profile_id === S.ich.id);
  inhalt(`
    <div class="karte kopf"><h2>Training ${fTag(tag)}</h2>
    <p class="klein">${offen ? 'Trag dich für eine Uhrzeit ein. Maximal 4 Spieler pro Uhrzeit.'
      : 'Die Umfrage ist geschlossen. Die nächste startet am Sonntag um 12 Uhr.'}</p></div>
    ${UHRZEITEN.map(h => {
      const da = eintraege.filter(e => e.uhrzeit === h);
      const ich = da.some(e => e.profile_id === S.ich.id);
      const voll = da.length >= MAX_PRO_UHRZEIT;
      return `<div class="karte slot ${voll ? 'voll' : ''}">
        <div class="slotkopf"><strong>${h}:00 Uhr</strong><span class="badge ${voll ? 'rot' : 'gruen'}">${da.length}/${MAX_PRO_UHRZEIT}</span></div>
        <ol class="namen">${da.map(e => `<li>${esc(name(person(e.profile_id)))}
          ${vorstand() && e.profile_id !== S.ich.id ? `<button class="link rot" data-raus="${e.id}">entfernen</button>` : ''}</li>`).join('')}
          ${Array.from({ length: MAX_PRO_UHRZEIT - da.length }, () => '<li class="frei">frei</li>').join('')}</ol>
        ${offen ? (ich ? `<button class="btn zweit" data-aus="${h}">Austragen</button>`
          : `<button class="btn" data-ein="${h}" ${voll ? 'disabled' : ''}>${voll ? 'Voll' : 'Eintragen'}</button>`) : ''}
      </div>`;
    }).join('')}
    ${meine.length ? `<p class="klein mitte">Du bist eingetragen um ${meine.map(m => m.uhrzeit + ':00').join(' und ')} Uhr.</p>` : ''}`);
  document.querySelectorAll('[data-ein]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('training').insert({ uhrzeit: +b.dataset.ein, profile_id: S.ich.id, datum: tag }), 'Eingetragen').catch(() => {});
    training();
  });
  document.querySelectorAll('[data-aus]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('training').delete().eq('datum', tag).eq('uhrzeit', +b.dataset.aus).eq('profile_id', S.ich.id), 'Ausgetragen');
    training();
  });
  document.querySelectorAll('[data-raus]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('training').delete().eq('id', b.dataset.raus), 'Entfernt'); training();
  });
}

// ---------- Saison ----------
// Gewählte Saison: Standard ist die aktuelle, sonst die neueste mit Daten
function saisonAuswahl(daten) {
  const liste = [...new Set([saisonVon(), ...daten.filter(Boolean).map(saisonVon)])].sort().reverse();
  if (!S.sub.saison || !liste.includes(S.sub.saison)) S.sub.saison = saisonVon();
  const html = liste.length > 1
    ? `<div class="saisonwahl"><label>Saison<select id="saisonSel">${liste.map(x => `<option ${x === S.sub.saison ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>`
    : '';
  return { saison: S.sub.saison, html };
}
function bindeSaison(neuZeichnen) {
  $('#saisonSel')?.addEventListener('change', e => { S.sub.saison = e.target.value; S.sub.spieltag = null; neuZeichnen(); });
}
const inSaison = (datum, saison) => saisonVon(datum) === saison;

// ---------- Aufstellung ----------
async function ladeSpiele() {
  const [spiele, orte, auf, fahrten] = await Promise.all([
    pruef(sb.from('spiele').select('*').order('spieltag').order('mannschaft')),
    pruef(sb.from('spielorte').select('*').order('name')),
    pruef(sb.from('aufstellung').select('*')),
    pruef(sb.from('fahrten').select('*')),
  ]);
  return { spiele, orte, auf, fahrten };
}

async function spiele() {
  const { spiele: alleSpiele, orte, auf, fahrten } = await ladeSpiele();
  const sw = saisonAuswahl(alleSpiele.map(s => s.anpfiff));
  const spListe = alleSpiele.filter(s => inSaison(s.anpfiff, sw.saison));
  const tage = [...new Set(spListe.map(s => s.spieltag))].sort((a, b) => a - b);
  if (S.sub.spieltag == null) {
    const bald = spListe.filter(s => s.anpfiff && new Date(s.anpfiff) > Date.now() - 864e5).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff))[0];
    S.sub.spieltag = bald?.spieltag ?? tage[tage.length - 1] ?? 1;
  }
  const st = S.sub.spieltag;
  const ort = id => orte.find(o => o.id === id);
  const rueckListe = await pruef(sb.from('verfuegbarkeit').select('*').eq('saison', sw.saison).eq('spieltag', st));
  const rueck = new Map(rueckListe.map(r => [r.profile_id, r.status]));
  const karten = [1, 2, 3].map(m => {
    const s = spListe.find(x => x.spieltag === st && x.mannschaft === m);
    if (!s) return `<div class="karte spiel frei"><div class="spielkopf"><strong>${MANNSCHAFTEN[m]}</strong><span class="badge grau">Spielfrei</span></div></div>`;
    const o = ort(s.spielort_id);
    const leute = auf.filter(a => a.spiel_id === s.id).sort((a, b) => a.position - b.position);
    const ab = !s.heim && o ? abfahrt(s.anpfiff, o.minuten_einfach) : null;
    const bearbeiten = S.sub.bearbeite === s.id;
    return `<div class="karte spiel ${s.heim ? 'heim' : 'auswaerts'}">
      <div class="spielkopf"><strong>${MANNSCHAFTEN[m]}</strong><span class="badge ${s.heim ? 'gruen' : 'orange'}">${s.heim ? 'Heimspiel' : 'Auswärts'}</span></div>
      <h3>gegen ${esc(s.gegner)}</h3>
      <dl class="fakten">
        <dt>Spielbeginn</dt><dd>${fDatum(s.anpfiff)} ${fZeit(s.anpfiff)} Uhr</dd>
        <dt>Spielort</dt><dd>${esc(o?.name ?? '–')}${o?.adresse ? `<br><a href="https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent('Im Dorf 29, 77787 Nordrach')}&destination=${encodeURIComponent(o.adresse)}" target="_blank" rel="noopener">${esc(o.adresse)}</a>` : ''}</dd>
        ${!s.heim && o ? `<dt>Abfahrt</dt><dd class="gross">${fZeit(ab)} Uhr an der Hansjakob-Halle</dd>
          <dt>Ankunft</dt><dd>${fZeit(ankunft(s.anpfiff))} Uhr (1 Std. vor Spielbeginn)</dd>
          <dt>Strecke</dt><dd>${n2(o.km_einfach * 2)} km hin und zurück, ca. ${o.minuten_einfach} Min. einfach</dd>` : ''}
        ${s.hinweis ? `<dt>Hinweis</dt><dd>${esc(s.hinweis)}</dd>` : ''}
      </dl>
      ${bearbeiten ? aufstellungEditor(s, leute, rueck) : `
        <ol class="namen aufst">${leute.length ? leute.map(a => `<li class="${a.position === 7 ? 'ersatz' : ''}">${a.position === 7 ? 'Ersatz: ' : ''}${esc(name(person(a.profile_id)))}</li>`).join('')
          : '<li class="frei">Aufstellung noch offen</li>'}</ol>
        ${vorstand() ? `<button class="btn zweit" data-bearb="${s.id}">Aufstellung bearbeiten</button>
          <button class="link" data-spieledit="${s.id}">Spieldaten ändern</button>` : ''}`}
      ${s.heim ? '' : fahrerBlock(s, o, fahrten.filter(f => f.spiel_id === s.id).map(f => f.profile_id))}
    </div>`;
  }).join('');
  inhalt(`
    ${sw.html}
    <div class="spieltagwahl">
      <button class="icon" data-st="-1" ${tage.indexOf(st) <= 0 ? 'disabled' : ''}>‹</button>
      <select id="stSel">${(tage.length ? tage : [st]).map(t => `<option value="${t}" ${t === st ? 'selected' : ''}>Spieltag ${t}</option>`).join('')}</select>
      <button class="icon" data-st="1" ${tage.indexOf(st) >= tage.length - 1 ? 'disabled' : ''}>›</button>
    </div>
    ${spListe.length ? verfuegbarkeitKarte(st, rueck, rueckListe) : ''}
    ${spListe.length ? karten : '<p class="leer">Noch kein Spielplan eingetragen.' + (vorstand() ? ' Unter 👤 → Verwaltung kannst du ihn importieren.' : '') + '</p>'}
    ${vorstand() ? `<details class="karte" ${S.sub.spielForm ? 'open' : ''}><summary>${S.sub.spielForm?.id ? 'Spiel ändern' : 'Spiel hinzufügen'}</summary>${spielFormular(S.sub.spielForm, orte, st)}</details>` : ''}`);

  bindeSaison(spiele);
  const melde = async (pid, status) => {
    if (status) await pruef(sb.from('verfuegbarkeit').upsert({ saison: sw.saison, spieltag: st, profile_id: pid, status, geaendert: new Date().toISOString() }));
    else await pruef(sb.from('verfuegbarkeit').delete().eq('saison', sw.saison).eq('spieltag', st).eq('profile_id', pid));
    spiele();
  };
  document.querySelectorAll('[data-melde]').forEach(b => b.onclick = () => melde(b.dataset.pid || S.ich.id, b.dataset.melde));
  $('#stSel').onchange = e => { S.sub.spieltag = +e.target.value; S.sub.bearbeite = null; spiele(); };
  document.querySelectorAll('[data-st]').forEach(b => b.onclick = () => {
    S.sub.spieltag = tage[tage.indexOf(st) + +b.dataset.st]; S.sub.bearbeite = null; spiele();
  });
  document.querySelectorAll('[data-bearb]').forEach(b => b.onclick = () => { S.sub.bearbeite = +b.dataset.bearb; spiele(); });
  document.querySelectorAll('[data-spieledit]').forEach(b => b.onclick = () => { S.sub.spielForm = spListe.find(s => s.id === +b.dataset.spieledit); spiele(); });
  $('#abbrechen')?.addEventListener('click', () => { S.sub.bearbeite = null; spiele(); });
  document.querySelectorAll('[data-fahrer]').forEach(b => b.onclick = () => { S.sub.fahrer = +b.dataset.fahrer; spiele(); });
  $('#fahrerAbbr')?.addEventListener('click', () => { S.sub.fahrer = null; spiele(); });
  $('#fahrerForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const sid = S.sub.fahrer;
    const ids = [...e.target.querySelectorAll('input[name=fahrer]:checked')].map(i => i.value);
    await pruef(sb.from('fahrten').delete().eq('spiel_id', sid));
    if (ids.length) await pruef(sb.from('fahrten').insert(ids.map(id => ({ spiel_id: sid, profile_id: id }))));
    toast('Fahrer gespeichert'); S.sub.fahrer = null; spiele();
  });
  $('#aufForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const sid = S.sub.bearbeite, fd = new FormData(e.target);
    const zeilen = [];
    for (let p = 1; p <= 7; p++) {
      const id = fd.get('p' + p);
      if (id) zeilen.push({ spiel_id: sid, position: p, profile_id: id });
    }
    if (new Set(zeilen.map(z => z.profile_id)).size !== zeilen.length) return toast('Ein Spieler ist doppelt eingetragen.', true);
    await pruef(sb.from('aufstellung').delete().eq('spiel_id', sid));
    if (zeilen.length) await pruef(sb.from('aufstellung').insert(zeilen));
    toast('Aufstellung gespeichert');
    if (fd.get('push') === 'on' && zeilen.length) {
      const s = spListe.find(x => x.id === sid), o = ort(s.spielort_id);
      const ab = !s.heim && o ? ` Abfahrt ${fZeit(abfahrt(s.anpfiff, o.minuten_einfach))} Uhr Hansjakob-Halle.` : '';
      await sendePush(`Aufstellung ${MANNSCHAFTEN[s.mannschaft]}`, `Du bist eingeteilt: ${s.heim ? 'Heimspiel' : 'Auswärts'} gegen ${s.gegner}, ${fDatum(s.anpfiff)} ${fZeit(s.anpfiff)} Uhr.${ab}`, '?tab=spiele', zeilen.map(z => z.profile_id));
    }
    S.sub.bearbeite = null; spiele();
  });
  $('#spielForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const f = formDaten(e.target);
    const row = { spieltag: +f.spieltag, mannschaft: +f.mannschaft, heim: f.heim === '1', gegner: f.gegner.trim(),
      anpfiff: f.anpfiff ? new Date(f.anpfiff).toISOString() : null, hinweis: f.hinweis ?? '',
      spielort_id: f.heim === '1' ? orte.find(o => o.heim)?.id ?? null : (+f.spielort || null) };
    if (f.id) await pruef(sb.from('spiele').update(row).eq('id', +f.id), 'Gespeichert');
    else await pruef(sb.from('spiele').insert(row), 'Spiel angelegt');
    S.sub.spielForm = null; S.sub.spieltag = row.spieltag; spiele();
  });
  $('#spielLoeschen')?.addEventListener('click', async () => {
    if (!confirm('Spiel samt Aufstellung löschen?')) return;
    await pruef(sb.from('spiele').delete().eq('id', S.sub.spielForm.id), 'Gelöscht'); S.sub.spielForm = null; spiele();
  });
}

function verfuegbarkeitKarte(st, rueck, liste) {
  const meins = rueck.get(S.ich.id);
  const knopf = (status, text, pid = '') => {
    const an = (pid ? rueck.get(pid) : meins) === status;
    return `<button class="btn klein ${an ? (status === 'ja' ? 'gruen' : 'rot') : 'zweit'}" data-melde="${an ? '' : status}" data-pid="${pid}">${text}</button>`;
  };
  const leute = waehlbar();
  const ja = leute.filter(m => rueck.get(m.id) === 'ja'), nein = leute.filter(m => rueck.get(m.id) === 'nein');
  const offen = leute.filter(m => !rueck.has(m.id));
  const namen = l => l.map(m => esc(name(m))).join(', ') || '–';
  return `<div class="karte verf">
    <div class="zeile-karte"><strong>Kannst du an Spieltag ${st} spielen?</strong></div>
    <div class="knoepfe">${knopf('ja', '✅ Ich kann')} ${knopf('nein', '❌ Ich kann nicht')}</div>
    <p class="klein">${meins ? 'Tippe nochmal, um deine Antwort zurückzunehmen.' : 'Noch keine Antwort von dir.'} Gilt für das ganze Wochenende.</p>
    <details><summary class="klein">Rückmeldungen: ${ja.length} ✅ · ${nein.length} ❌ · ${offen.length} ❔</summary>
      <p class="klein"><strong>Zugesagt:</strong> ${namen(ja)}</p>
      <p class="klein"><strong>Abgesagt:</strong> ${namen(nein)}</p>
      <p class="klein"><strong>Keine Antwort:</strong> ${namen(offen)}</p>
      ${vorstand() ? `<p class="klein">Als Vorstand kannst du für andere eintragen, z. B. wenn jemand Bescheid gibt, der die App nicht nutzt:</p>
        ${leute.map(m => `<div class="verfzeile"><span>${esc(m.nachname)} ${esc(m.vorname)}</span><span>${knopf('ja', '✅', m.id)} ${knopf('nein', '❌', m.id)}</span></div>`).join('')}` : ''}
    </details></div>`;
}

function fahrerBlock(s, o, fahrerIds) {
  const ab = EINSTELLUNGEN.fahrgeldAbSpieltag(s.anpfiff);
  const zaehlt = s.spieltag >= ab;
  const betrag = o ? o.km_einfach * 2 * EINSTELLUNGEN.euroProKm : 0;
  if (S.sub.fahrer === s.id) return `<form id="fahrerForm" class="fahrer">
    <h4>Wer ist gefahren?</h4>
    <div class="auswahl">${waehlbar().map(m => `<label class="check"><input type="checkbox" name="fahrer" value="${m.id}" ${fahrerIds.includes(m.id) ? 'checked' : ''}>${esc(m.nachname)} ${esc(m.vorname)}</label>`).join('')}</div>
    <button class="btn">Speichern</button> <button type="button" class="btn zweit" id="fahrerAbbr">Abbrechen</button>
  </form>`;
  return `<div class="fahrer"><h4>🚗 Gefahren</h4>
    <p>${fahrerIds.length ? fahrerIds.map(id => esc(name(person(id)))).join(', ') : '<span class="grau">noch nicht eingetragen</span>'}</p>
    <p class="klein">${zaehlt ? `${euro(betrag)} Fahrgeld pro Fahrer` : `Spieltag ${s.spieltag}: noch kein Fahrgeld (diese Saison erst ab Spieltag ${ab})`}</p>
    ${vorstand() ? `<button class="btn zweit klein" data-fahrer="${s.id}">Fahrer eintragen</button>` : ''}</div>`;
}

function aufstellungEditor(s, leute, rueck) {
  const bei = p => leute.find(a => a.position === p);
  return `<form id="aufForm" class="aufedit">
    ${[1, 2, 3, 4, 5, 6, 7].map(p => `<div class="zeile"><span class="nr">${p === 7 ? 'E' : p}</span>
      <select name="p${p}">${personOptionen(bei(p)?.profile_id, p === 7 ? '– kein Ersatz –' : '– frei –', rueck)}</select>
</div>`).join('')}
    <p class="klein">✅ hat zugesagt · ❌ hat abgesagt · ❔ keine Rückmeldung</p>
    <label class="check"><input type="checkbox" name="push" checked> Eingeteilte per Push benachrichtigen</label>
    <button class="btn">Speichern</button> <button type="button" class="btn zweit" id="abbrechen">Abbrechen</button>
  </form>`;
}

function spielFormular(s, orte, st) {
  s = s ?? { spieltag: st, mannschaft: 1, heim: true };
  return `<form id="spielForm">
    <input type="hidden" name="id" value="${s.id ?? ''}">
    <div class="zwei"><label>Spieltag<input name="spieltag" type="number" min="1" value="${s.spieltag}" required></label>
    <label>Mannschaft<select name="mannschaft">${[1, 2, 3].map(m => `<option value="${m}" ${s.mannschaft === m ? 'selected' : ''}>${MANNSCHAFTEN[m]}</option>`).join('')}</select></label></div>
    <div class="zwei"><label>Heim/Auswärts<select name="heim"><option value="1" ${s.heim ? 'selected' : ''}>Heimspiel</option><option value="0" ${!s.heim ? 'selected' : ''}>Auswärts</option></select></label>
    <label>Spielbeginn<input name="anpfiff" type="datetime-local" value="${lokalInput(s.anpfiff)}"></label></div>
    <label>Gegner<input name="gegner" value="${esc(s.gegner ?? '')}" required></label>
    <label>Spielort (bei Auswärts)<select name="spielort"><option value="">–</option>${orte.filter(o => !o.heim).map(o => `<option value="${o.id}" ${s.spielort_id === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
    <label>Hinweis<input name="hinweis" value="${esc(s.hinweis ?? '')}"></label>
    <button class="btn">Speichern</button> ${s.id ? '<button type="button" class="btn rot" id="spielLoeschen">Löschen</button>' : ''}
  </form>`;
}

// ---------- Schnittliste, Fehlwurf-Geld, Fahrgeld, Spielberichte ----------
async function schnitt() {
  const sub = S.sub.schnitt ?? 'liste';
  const reiter = [['liste', 'Schnittliste'], ['fwgeld', 'Fehlwurf-Geld'], ['fahrgeld', 'Fahrgeld'], ...(vorstand() ? [['berichte', 'Berichte']] : [])];
  const kopf = `<div class="reiter">${reiter.map(([id, t]) => `<button data-sub="${id}" class="${sub === id ? 'an' : ''}">${t}</button>`).join('')}</div>`;
  const binde = () => document.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { S.sub.schnitt = b.dataset.sub; S.sub.spieler = null; schnitt(); });
  if (sub === 'berichte') { inhalt(kopf + '<div id="berichte"></div>'); binde(); return berichte(); }
  const [ber, sp0] = await Promise.all([
    pruef(sb.from('spielberichte').select('datum')), pruef(sb.from('spiele').select('anpfiff')),
  ]);
  const sw = saisonAuswahl([...ber.map(b => b.datum), ...sp0.map(s => s.anpfiff)]);
  const kopfS = kopf + sw.html;
  const fertig = () => { binde(); bindeSaison(schnitt); bindeKasse(sw.saison); };
  if (sub === 'fahrgeld') { await fahrgeldAnsicht(kopfS, sw.saison); fertig(); return; }

  const erg = (await pruef(sb.from('ergebnisse').select('*, spielberichte(heim, mannschaft, spieltag, datum, gegner)').limit(5000)))
    .filter(e => inSaison(e.spielberichte.datum, sw.saison))
    .map(e => ({ ...e, heim: e.spielberichte.heim, mannschaft: e.spielberichte.mannschaft, datum: e.spielberichte.datum,
      spieltag: e.spielberichte.spieltag, gegner: e.spielberichte.gegner }));
  const liste = schnittliste(erg, S.mitglieder);
  const letzter = Math.max(0, ...erg.map(e => e.spieltag));

  if (sub === 'liste' && S.sub.spieler) { spielerAnsicht(kopfS, S.sub.spieler, erg, liste); fertig(); return; }

  if (sub === 'liste') {
    const z = (s) => s.spiele ? `<td>${s.spiele}</td><td>${n2(s.volle)}</td><td>${n2(s.abr)}</td><td>${n2(s.fw)}</td><td class="fett">${n2(s.ges)}</td>`
      : `<td>0</td><td colspan="4" class="grau">–</td>`;
    const pfeil = t => t == null || Math.abs(t) < 0.005 ? '' : t > 0
      ? `<span class="trend hoch" title="Schnitt um ${n2(t)} verbessert">▲</span>` : `<span class="trend runter" title="Schnitt um ${n2(-t)} verschlechtert">▼</span>`;
    inhalt(kopfS + `<div class="karte"><h2>${esc(VEREIN)} ${sw.saison}</h2><p class="klein">Stand nach Spieltag ${letzter || '–'}. Ausgewechselte Spiele zählen nicht zum Schnitt.
      <span class="trend hoch">▲</span>/<span class="trend runter">▼</span> zeigt, ob der Schnitt mit dem letzten Spiel gestiegen oder gefallen ist. „Vorspr.“ ist der Abstand zum nächsten Platz. Tippe auf einen Namen für den Verlauf.</p></div>
    ${liste.zeilen.length ? `<div class="tabelle"><table class="schnitt">
      <thead><tr><th rowspan="2">Pl.</th><th rowspan="2" class="links">Name</th><th rowspan="2">M.</th>
        <th colspan="5" class="gruppe heimf">Heim</th><th colspan="5" class="gruppe auswf">Auswärts</th><th colspan="6" class="gruppe">Gesamt</th></tr>
        <tr>${'<th>Sp.</th><th>Voll</th><th>Abr.</th><th>F</th><th>Ges.</th>'.repeat(3)}<th>Vorspr.</th></tr></thead>
      <tbody>${liste.zeilen.map(r => `<tr><td>${r.platz}</td><td class="links name"><a href="#" data-spieler="${esc(r.name)}">${esc(r.name)}</a> ${pfeil(r.trend)}</td><td>${r.mannschaft ?? ''}</td>${z(r.heim)}${z(r.auswaerts)}${z(r.gesamt)}
        <td class="grau">${r.vorsprung == null ? '' : '+' + n2(r.vorsprung)}</td></tr>`).join('')}</tbody>
    </table></div>` : '<p class="leer">Noch keine Spielberichte hochgeladen.</p>'}`);
    document.querySelectorAll('[data-spieler]').forEach(a => a.onclick = e => { e.preventDefault(); S.sub.spieler = a.dataset.spieler; schnitt(); scrollTo(0, 0); });
  } else {
    const status = await ladeKasse(sw.saison, 'fehlwurf');
    const zeilen = liste.zeilen.map(r => ({ name: r.name, fw: r.fw_euro, wechsel: r.fw_wechsel_euro, summe: r.fw_euro + r.fw_wechsel_euro }))
      .filter(r => r.summe > 0).sort((a, b) => b.summe - a.summe);
    inhalt(kopfS + `
    <div class="karte"><h2>Fehlwurf-Geld ${sw.saison}</h2><p class="klein">${euro(EINSTELLUNGEN.euroProFehlwurf)} pro Fehlwurf. Bei Auswechslungen zählen die Fehlwürfe extra. Fällig nach Saisonende.</p>
      ${kasseSumme(zeilen, status)}</div>
    ${zeilen.length ? `<div class="tabelle"><table><thead><tr><th class="links">Name</th><th>Fehlwürfe €</th><th>F. Auswechseln €</th><th>Summe</th><th>Bezahlt</th></tr></thead>
      <tbody>${zeilen.map(r => `<tr class="${status.has(r.name) ? 'erledigt' : ''}"><td class="links name">${esc(r.name)}</td>
        <td>${euro(r.fw)}</td><td>${r.wechsel ? euro(r.wechsel) : ''}</td><td class="fett">${euro(r.summe)}</td><td>${kasseHaken('fehlwurf', r.name, status)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="leer">Noch keine Spielberichte hochgeladen.</p>'}`);
  }
  fertig();
}

// ----- Bezahlt-Haken -----
async function ladeKasse(saison, art) {
  const l = await pruef(sb.from('kasse_status').select('*').eq('saison', saison).eq('art', art));
  return new Map(l.map(x => [x.name, x.erledigt_am]));
}
function kasseSumme(zeilen, status) {
  const ges = zeilen.reduce((a, r) => a + r.summe, 0);
  const bezahlt = zeilen.filter(r => status.has(r.name)).reduce((a, r) => a + r.summe, 0);
  return `<p class="summe">Gesamt: <strong>${euro(ges)}</strong></p>
    <p class="klein">Erledigt: ${euro(bezahlt)} · Offen: <strong>${euro(ges - bezahlt)}</strong></p>`;
}
function kasseHaken(art, nm, status) {
  const am = status.get(nm);
  if (!vorstand()) return am ? `<span title="erledigt am ${fDatum(am)}">✅</span>` : '';
  return `<input type="checkbox" class="haken" data-art="${art}" data-name="${esc(nm)}" ${am ? 'checked' : ''} title="${am ? 'erledigt am ' + fDatum(am) : 'offen'}">`;
}
function bindeKasse(saison) {
  document.querySelectorAll('input.haken').forEach(h => h.onchange = async () => {
    const z = { saison, art: h.dataset.art, name: h.dataset.name };
    if (h.checked) await pruef(sb.from('kasse_status').upsert({ ...z, erledigt_am: new Date().toISOString() }));
    else await pruef(sb.from('kasse_status').delete().eq('saison', saison).eq('art', z.art).eq('name', z.name));
    schnitt();
  });
}

// ----- Verlauf eines Spielers -----
function spielerAnsicht(kopf, nm, erg, liste) {
  const z = liste.zeilen.find(r => r.name === nm);
  const v = verlauf(nm, erg);
  const punkte = v.filter(x => x.gewertet);
  inhalt(kopf + `
    <button class="link" id="zurueck">‹ Zurück zur Schnittliste</button>
    <div class="karte"><h2>${esc(nm)}</h2>
      ${z ? `<p>Platz ${z.platz}${z.mannschaft ? ' · ' + MANNSCHAFTEN[z.mannschaft] : ''} · ${z.gesamt.spiele} gewertete Spiele</p>
      <div class="kennzahlen"><div><span>Schnitt</span><strong>${z.gesamt.spiele ? n2(z.gesamt.ges) : '–'}</strong></div>
        <div><span>Heim</span><strong>${z.heim.spiele ? n2(z.heim.ges) : '–'}</strong></div>
        <div><span>Auswärts</span><strong>${z.auswaerts.spiele ? n2(z.auswaerts.ges) : '–'}</strong></div>
        <div><span>Bestes Spiel</span><strong>${punkte.length ? Math.max(...punkte.map(p => p.ges)) : '–'}</strong></div></div>` : ''}
      ${punkte.length >= 2 ? verlaufsGrafik(punkte) : '<p class="klein">Die Kurve erscheint ab zwei gewerteten Spielen.</p>'}
    </div>
    <div class="tabelle"><table><thead><tr><th>ST</th><th class="links">Datum</th><th class="links">Gegner</th><th>Voll</th><th>Abr.</th><th>F</th><th>Ges.</th><th>Schnitt</th></tr></thead>
      <tbody>${v.slice().reverse().map(x => `<tr class="${x.gewertet ? '' : 'grau'}"><td>${x.spieltag}</td>
        <td class="links">${new Date(x.datum).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</td>
        <td class="links">${x.heim ? '' : '@ '}${esc(x.gegner)}${x.gewertet ? '' : ' <span class="badge grau">Wechsel</span>'}</td>
        <td>${x.volle}</td><td>${x.abr}</td><td>${x.fw}</td><td class="fett">${x.ges}</td><td>${x.schnitt != null ? n2(x.schnitt) : ''}</td></tr>`).join('')}</tbody></table></div>`);
  $('#zurueck').onclick = () => { S.sub.spieler = null; schnitt(); };
}

// Einfache Linien-Grafik: Ergebnis pro Spiel (Punkte) und laufender Schnitt (Linie)
function verlaufsGrafik(p) {
  const W = 340, H = 170, L = 34, R = 8, T = 10, B = 24;
  const werte = [...p.map(x => x.ges), ...p.map(x => x.schnitt)];
  let min = Math.floor((Math.min(...werte) - 5) / 10) * 10, max = Math.ceil((Math.max(...werte) + 5) / 10) * 10;
  if (max - min < 20) { min -= 10; max += 10; }
  const x = i => L + (p.length === 1 ? 0 : i * (W - L - R) / (p.length - 1));
  const y = v => T + (max - v) * (H - T - B) / (max - min);
  const schritte = 4, linien = Array.from({ length: schritte + 1 }, (_, i) => min + i * (max - min) / schritte);
  return `<svg class="grafik" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf">
    ${linien.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gitter"/><text x="${L - 4}" y="${y(v) + 3}" class="achse" text-anchor="end">${Math.round(v)}</text>`).join('')}
    <polyline class="schnittlinie" points="${p.map((q, i) => `${x(i)},${y(q.schnitt)}`).join(' ')}"/>
    ${p.map((q, i) => `<circle cx="${x(i)}" cy="${y(q.ges)}" r="3.5" class="punkt"><title>ST ${q.spieltag}: ${q.ges}</title></circle>`).join('')}
    ${p.map((q, i) => `<text x="${x(i)}" y="${H - 6}" class="achse" text-anchor="middle">${q.spieltag}</text>`).join('')}
  </svg>
  <p class="klein legende"><span class="l-punkt"></span> Ergebnis je Spiel <span class="l-linie"></span> Schnitt · unten: Spieltag</p>`;
}

async function fahrgeldAnsicht(kopf, saison) {
  const daten = await ladeSpiele();
  const { orte, fahrten } = daten;
  const sp = daten.spiele.filter(s => inSaison(s.anpfiff, saison));
  const fg = fahrgeld(sp, fahrten, orte);
  const kname = id => { const p = person(id); return p ? `${p.nachname} ${p.vorname}`.trim() : '?'; };
  const zeilen = [...fg.entries()].map(([id, v]) => ({ name: kname(id), ...v, summe: v.euro })).sort((a, b) => b.euro - a.euro);
  const status = await ladeKasse(saison, 'fahrgeld');
  const ort = id => orte.find(o => o.id === id);
  const fahrtenListe = fahrten.map(f => ({ ...f, s: sp.find(x => x.id === f.spiel_id) }))
    .filter(f => f.s && !f.s.heim && f.s.spieltag >= EINSTELLUNGEN.fahrgeldAbSpieltag(f.s.anpfiff))
    .sort((a, b) => a.s.spieltag - b.s.spieltag || a.s.mannschaft - b.s.mannschaft);
  inhalt(kopf + `
    <div class="karte"><h2>Fahrgeld ${saison}</h2><p class="klein">${euro(EINSTELLUNGEN.euroProKm)} pro km (hin und zurück) für jeden eingetragenen Fahrer bei Auswärtsspielen. In der Saison 2026/2027 zählt es ab Spieltag 4, ab der nächsten Saison ab Spieltag 1. Fahrer trägt der Vorstand unter „Aufstellung“ beim jeweiligen Spiel ein. Auszahlung nach Saisonende.</p>
      ${kasseSumme(zeilen, status)}</div>
    ${zeilen.length ? `<div class="tabelle"><table><thead><tr><th class="links">Fahrer</th><th>Fahrten</th><th>km</th><th>€</th><th>Ausgezahlt</th></tr></thead>
      <tbody>${zeilen.map(r => `<tr class="${status.has(r.name) ? 'erledigt' : ''}"><td class="links name">${esc(r.name)}</td><td>${r.fahrten}</td><td>${n2(r.km)}</td><td class="fett">${euro(r.euro)}</td><td>${kasseHaken('fahrgeld', r.name, status)}</td></tr>`).join('')}</tbody></table></div>
      <details class="karte"><summary>Alle Fahrten (${fahrtenListe.length})</summary>
        <div class="tabelle"><table><thead><tr><th>ST</th><th class="links">Mannschaft</th><th class="links">Spielort</th><th class="links">Fahrer</th><th>€</th></tr></thead>
        <tbody>${fahrtenListe.map(f => { const o = ort(f.s.spielort_id); return `<tr><td>${f.s.spieltag}</td><td class="links">${MANNSCHAFTEN[f.s.mannschaft]}</td>
          <td class="links">${esc(o?.name ?? '–')}</td><td class="links">${esc(kname(f.profile_id))}</td><td>${o ? euro(o.km_einfach * 2 * EINSTELLUNGEN.euroProKm) : '–'}</td></tr>`; }).join('')}</tbody></table></div></details>`
      : '<p class="leer">Noch keine Fahrten eingetragen.</p>'}`);
}

let pdfjsLib = null;
async function pdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  }
  return pdfjsLib;
}

async function berichte() {
  const box = $('#berichte');
  const liste = await pruef(sb.from('spielberichte').select('*').order('datum', { ascending: false }).order('mannschaft'));
  const e = S.entwurf;
  box.innerHTML = `
    <div class="karte"><h2>Spielbericht hochladen</h2>
      <p class="klein">PDF von kegel-sport.info. Du kannst mehrere auf einmal auswählen.</p>
      <input type="file" id="pdfDatei" accept="application/pdf" multiple></div>
    ${e ? e.map((b, i) => `<div class="karte entwurf">
      <h3>${MANNSCHAFTEN[b.mannschaft] ?? b.unser_team} · Spieltag ${b.spieltag} · ${b.datum}</h3>
      <p class="klein">${b.seite === 'heim' ? 'Heimspiel' : 'Auswärts'} gegen ${esc(b.gegner)} (${esc(b.liga)}), Spiel-ID ${b.spiel_id}
        ${b.schonDa ? '<br><strong class="rot">Dieser Bericht ist schon gespeichert und wird ersetzt.</strong>' : ''}</p>
      ${b.warnungen.map(w => `<p class="warnung">⚠️ ${esc(w)}</p>`).join('')}
      ${!b.mannschaft ? `<label>Mannschaft<select data-mann="${i}">${[1, 2, 3].map(m => `<option value="${m}">${MANNSCHAFTEN[m]}</option>`).join('')}</select></label>` : ''}
      <div class="tabelle"><table><thead><tr><th class="links">Name</th><th>Wertung</th><th>Voll</th><th>Abr.</th><th>F</th><th>Ges.</th></tr></thead>
      <tbody>${b.ergebnisse.map((r, j) => `<tr><td class="links">${esc(r.name)}</td><td>${r.gewertet ? 'Schnitt' : `Wechsel (${r.bahnen} Bahnen)`}</td>
        <td>${r.volle}</td><td>${r.abr}</td><td>${r.pruefen ? `<input type="number" min="0" class="mini" data-fw="${i}-${j}" value="${r.fw}">` : r.fw}</td><td>${r.ges}</td></tr>`).join('')}</tbody></table></div>
    </div>`).join('') + `<div class="karte"><label class="check"><input type="checkbox" id="pushSchnitt" checked> Push „Neue Schnittliste“ an alle</label>
      <button class="btn" id="speichern">Alle speichern</button> <button class="btn zweit" id="verwerfen">Verwerfen</button></div>` : ''}
    <h3 class="zwischen">Gespeicherte Berichte</h3>
    ${liste.length ? liste.map(b => `<div class="karte zeile-karte"><div><strong>ST ${b.spieltag}</strong> ${MANNSCHAFTEN[b.mannschaft] ?? ''} ${b.heim ? 'gegen' : 'bei'} ${esc(b.gegner)}<br>
      <span class="klein">${new Date(b.datum).toLocaleDateString('de-DE')} · ${esc(b.liga)}</span></div>
      <button class="link rot" data-delb="${b.id}">Löschen</button></div>`).join('') : '<p class="leer">Noch keine.</p>'}`;

  $('#pdfDatei').onchange = async ev => {
    const lib = await pdfjs(); const neu = [];
    for (const f of ev.target.files) {
      try {
        const r = await parseSpielbericht(lib, new Uint8Array(await f.arrayBuffer()), VEREIN);
        r.schonDa = liste.some(b => b.ks_spiel_id === r.spiel_id);
        neu.push(r);
      } catch (err) { toast(`${f.name}: ${err.message}`, true); }
    }
    S.entwurf = [...(S.entwurf ?? []), ...neu]; berichte();
  };
  $('#verwerfen')?.addEventListener('click', () => { S.entwurf = null; berichte(); });
  $('#speichern')?.addEventListener('click', async () => {
    document.querySelectorAll('[data-fw]').forEach(inp => { const [i, j] = inp.dataset.fw.split('-'); S.entwurf[i].ergebnisse[j].fw = +inp.value; });
    document.querySelectorAll('[data-mann]').forEach(sel => { S.entwurf[sel.dataset.mann].mannschaft = +sel.value; });
    for (const b of S.entwurf) {
      const [d, m, y] = b.datum.split('.');
      await pruef(sb.from('spielberichte').delete().eq('ks_spiel_id', b.spiel_id));
      const [neu] = await pruef(sb.from('spielberichte').insert({
        ks_spiel_id: b.spiel_id, datum: `${y}-${m}-${d}`, spieltag: b.spieltag, liga: b.liga ?? '',
        mannschaft: b.mannschaft, heim: b.seite === 'heim', gegner: b.gegner, hochgeladen_von: S.ich.id,
      }).select());
      await pruef(sb.from('ergebnisse').insert(b.ergebnisse.map(r => ({
        bericht_id: neu.id, name: r.name, gewertet: r.gewertet, volle: r.volle, abr: r.abr, fw: r.fw, ges: r.ges, bahnen: r.bahnen,
      }))));
    }
    toast(`${S.entwurf.length} Bericht(e) gespeichert`);
    if ($('#pushSchnitt').checked) await sendePush('Neue Schnittliste', `Spieltag ${Math.max(...S.entwurf.map(b => b.spieltag))} ist eingetragen.`, '?tab=schnitt');
    S.entwurf = null; berichte();
  });
  document.querySelectorAll('[data-delb]').forEach(b => b.onclick = async () => {
    if (!confirm('Bericht und seine Ergebnisse löschen?')) return;
    await pruef(sb.from('spielberichte').delete().eq('id', b.dataset.delb), 'Gelöscht'); berichte();
  });
}

// ---------- Arbeitseinsatz ----------
async function einsatz() {
  const [liste, pers] = await Promise.all([
    pruef(sb.from('einsaetze').select('*').order('datum')),
    pruef(sb.from('einsatz_personen').select('*')),
  ]);
  const heute = new Date().toISOString().slice(0, 10);
  const kommend = liste.filter(e => e.datum >= heute), vorbei = liste.filter(e => e.datum < heute).reverse();
  const karte = e => {
    const leute = pers.filter(p => p.einsatz_id === e.id);
    const ich = leute.some(p => p.profile_id === S.ich.id);
    return `<div class="karte ${ich ? 'markiert' : ''}">
      <div class="meta">${fDatum(e.datum + 'T12:00:00Z')}${e.von ? ` · ${e.von.slice(0, 5)}${e.bis ? '–' + e.bis.slice(0, 5) : ''} Uhr` : ''}${e.ort ? ' · ' + esc(e.ort) : ''}</div>
      <h3>${esc(e.titel)}</h3>${e.beschreibung ? `<p class="text">${esc(e.beschreibung).replace(/\n/g, '<br>')}</p>` : ''}
      <ul class="namen">${leute.map(p => `<li>${esc(name(person(p.profile_id)))}${p.aufgabe ? ` <span class="grau">– ${esc(p.aufgabe)}</span>` : ''}</li>`).join('') || '<li class="frei">Noch niemand eingeteilt</li>'}</ul>
      ${ich ? '<p class="badge gruen">Du bist eingeteilt</p>' : ''}
      ${vorstand() ? `<button class="link" data-edit="${e.id}">Bearbeiten</button> <button class="link rot" data-dele="${e.id}">Löschen</button>` : ''}
    </div>`;
  };
  const f = S.sub.einsatzForm, fp = f ? pers.filter(p => p.einsatz_id === f.id) : [];
  inhalt(`
    ${vorstand() ? `<details class="karte" ${f ? 'open' : ''}><summary>${f?.id ? 'Einsatz bearbeiten' : 'Neuer Arbeitseinsatz'}</summary>
      <form id="einsatzForm"><input type="hidden" name="id" value="${f?.id ?? ''}">
        <label>Titel<input name="titel" value="${esc(f?.titel ?? '')}" required></label>
        <div class="drei"><label>Datum<input type="date" name="datum" value="${f?.datum ?? ''}" required></label>
        <label>von<input type="time" name="von" value="${f?.von?.slice(0, 5) ?? ''}"></label><label>bis<input type="time" name="bis" value="${f?.bis?.slice(0, 5) ?? ''}"></label></div>
        <label>Ort<input name="ort" value="${esc(f?.ort ?? '')}"></label>
        <label>Beschreibung<textarea name="beschreibung" rows="3">${esc(f?.beschreibung ?? '')}</textarea></label>
        <p class="klein">Einteilung: Person wählen, Aufgabe optional</p>
        ${Array.from({ length: Math.max(6, fp.length + 2) }, (_, i) => `<div class="zeile"><select name="p${i}">${personOptionen(fp[i]?.profile_id, '–')}</select>
          <input name="a${i}" placeholder="Aufgabe" value="${esc(fp[i]?.aufgabe ?? '')}"></div>`).join('')}
        <label class="check"><input type="checkbox" name="push" checked> Eingeteilte per Push benachrichtigen</label>
        <button class="btn">Speichern</button> ${f ? '<button type="button" class="btn zweit" id="abbr">Abbrechen</button>' : ''}
      </form></details>` : ''}
    <h3 class="zwischen">Anstehend</h3>${kommend.map(karte).join('') || '<p class="leer">Keine Einsätze geplant.</p>'}
    ${vorbei.length ? `<details><summary class="zwischen">Vergangene (${vorbei.length})</summary>${vorbei.map(karte).join('')}</details>` : ''}`);
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { S.sub.einsatzForm = liste.find(e => e.id === +b.dataset.edit); einsatz(); scrollTo(0, 0); });
  $('#abbr')?.addEventListener('click', () => { S.sub.einsatzForm = null; einsatz(); });
  document.querySelectorAll('[data-dele]').forEach(b => b.onclick = async () => {
    if (!confirm('Einsatz löschen?')) return;
    await pruef(sb.from('einsaetze').delete().eq('id', b.dataset.dele), 'Gelöscht'); einsatz();
  });
  $('#einsatzForm')?.addEventListener('submit', async ev => {
    ev.preventDefault(); const fd = new FormData(ev.target), d = Object.fromEntries(fd);
    const row = { titel: d.titel, datum: d.datum, von: d.von || null, bis: d.bis || null, ort: d.ort, beschreibung: d.beschreibung };
    let id = +d.id;
    if (id) await pruef(sb.from('einsaetze').update(row).eq('id', id));
    else id = (await pruef(sb.from('einsaetze').insert(row).select()))[0].id;
    const zuteilung = [];
    for (const [k, v] of fd.entries()) if (/^p\d+$/.test(k) && v && !zuteilung.some(z => z.profile_id === v))
      zuteilung.push({ einsatz_id: id, profile_id: v, aufgabe: fd.get('a' + k.slice(1)) || '' });
    const vorher = pers.filter(p => p.einsatz_id === id).map(p => p.profile_id);
    await pruef(sb.from('einsatz_personen').delete().eq('einsatz_id', id));
    if (zuteilung.length) await pruef(sb.from('einsatz_personen').insert(zuteilung));
    toast('Gespeichert');
    const neu = zuteilung.map(z => z.profile_id).filter(p => !vorher.includes(p));
    if (d.push && neu.length) await sendePush('Arbeitseinsatz: ' + d.titel, `Du bist eingeteilt am ${fDatum(d.datum + 'T12:00:00Z')}${d.von ? ' ab ' + d.von + ' Uhr' : ''}.`, '?tab=einsatz', neu);
    S.sub.einsatzForm = null; einsatz();
  });
}

// ---------- Profil, Push, Verwaltung ----------
const istIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const installiert = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

async function pushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'nicht';
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ? 'an' : 'aus';
}
function b64(s) { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); }
async function pushAn() {
  if (await Notification.requestPermission() !== 'granted') return toast('Benachrichtigungen wurden nicht erlaubt.', true);
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  await pruef(sb.from('push_abos').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, profile_id: S.ich.id }), 'Push ist aktiv');
}
async function pushAus() {
  const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (sub) { await sb.from('push_abos').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  toast('Push ausgeschaltet');
}

async function profil() {
  const ps = await pushStatus();
  const iosHinweis = istIOS() && !installiert();
  let admin = '';
  if (vorstand()) {
    await ladeMitglieder();
    const orte = await pruef(sb.from('spielorte').select('*').order('name'));
    const wartend = S.mitglieder.filter(m => m.konto && !m.freigegeben);
    admin = `<h2 class="zwischen">Verwaltung</h2>
      ${wartend.length ? `<div class="karte markiert"><h3>Wartet auf Freigabe</h3>${wartend.map(m => `<div class="zeile-karte"><span>${esc(name(m))}</span>
        <span><button class="btn klein" data-frei="${m.id}">Freigeben</button> <button class="link rot" data-loesch="${m.id}">Ablehnen</button></span></div>`).join('')}</div>` : ''}
      <details class="karte"><summary>Spieler und Mitglieder (${waehlbar().length})</summary>
        <p class="klein">„ohne Konto“ heißt: Der Spieler hat sich noch nicht in der App registriert, kann aber schon aufgestellt und als Fahrer eingetragen werden. Registriert er sich mit genau diesem Vor- und Nachnamen, wird er automatisch verknüpft und erscheint oben zur Freigabe.</p>
        ${waehlbar().map(m => `<div class="mitglied"><strong>${esc(m.nachname)} ${esc(m.vorname)}${m.konto ? '' : ' <span class="badge grau">ohne Konto</span>'}</strong>
          <select data-mann="${m.id}"><option value="">M. –</option>${[1, 2, 3].map(x => `<option value="${x}" ${m.mannschaft === x ? 'selected' : ''}>${MANNSCHAFTEN[x]}</option>`).join('')}</select>
          <select data-rolle="${m.id}" ${m.id === S.ich.id || !m.konto ? 'disabled' : ''}><option value="spieler">Spieler</option><option value="vorstand" ${m.rolle === 'vorstand' ? 'selected' : ''}>Vorstand</option></select>
          ${m.id === S.ich.id ? '' : m.konto ? `<button class="link rot" data-sperr="${m.id}">Sperren</button>` : `<button class="link rot" data-entf="${m.id}">Entfernen</button>`}</div>`).join('')}
        <p class="klein">Wichtig für die Schnittliste: Vor- und Nachname müssen genau so geschrieben sein wie im Spielbericht.</p>
        <form id="neuSpieler"><strong>Spieler ohne Konto anlegen</strong>
          <div class="zwei"><input name="nachname" placeholder="Nachname" required><input name="vorname" placeholder="Vorname" required></div>
          <select name="mannschaft"><option value="">Stammmannschaft –</option>${[1, 2, 3].map(x => `<option value="${x}">${MANNSCHAFTEN[x]}</option>`).join('')}</select>
          <button class="btn klein">Anlegen</button></form></details>
      <details class="karte"><summary>Spielorte (${orte.length})</summary>
        ${orte.map(o => `<form class="ortForm" data-ort="${o.id}"><strong>${esc(o.name)}</strong>
          <input name="adresse" value="${esc(o.adresse)}">
          <div class="zwei"><label>km einfach<input name="km" type="number" step="0.1" value="${o.km_einfach}"></label>
          <label>Min. einfach<input name="min" type="number" value="${o.minuten_einfach}"></label></div>
          <button class="btn klein zweit">Speichern</button></form>`).join('')}
        <form id="neuOrt"><strong>Neuer Spielort</strong><input name="name" placeholder="Name" required><input name="adresse" placeholder="Adresse">
          <div class="zwei"><input name="km" type="number" step="0.1" placeholder="km einfach"><input name="min" type="number" placeholder="Min. einfach"></div>
          <button class="btn klein">Anlegen</button></form></details>
      <div class="karte"><h3>Datensicherung</h3>
        <p class="klein">Lädt alle Daten der App als Excel-Datei herunter, ein Tabellenblatt pro Bereich. Im kostenlosen Supabase-Tarif gibt es keine Sicherung zum Herunterladen, deshalb am besten einmal im Monat und am Saisonende sichern.</p>
        <button class="btn zweit" id="backup">Alles als Excel sichern</button></div>
      <details class="karte"><summary>Spielplan importieren</summary>
        <p class="klein">Eine Zeile pro Spiel, getrennt mit Semikolon oder Tab (direkt aus Excel kopierbar):<br>
        <code>Spieltag;Datum;Uhrzeit;Mannschaft;Heim/Auswärts;Gegner;Spielort</code><br>
        Mannschaft als 1, 2, 3 oder „Männer 1“, „Mixed 1“, „Mixed 2“. Spielort genau wie in der Spielort-Liste, bei Heimspielen leer lassen.</p>
        <textarea id="csv" rows="6" placeholder="8;12.12.2026;15:30;1;Auswärts;SG Lahr 1;Ninepin Kegelcenter Lahr"></textarea>
        <label class="check"><input type="checkbox" id="csvErsetzen"> Vorhandenen Spielplan vorher löschen (Aufstellungen gehen verloren)</label>
        <button class="btn" id="csvImport">Importieren</button></details>`;
  }
  inhalt(`
    <div class="karte"><h2>Mein Profil</h2>
      <form id="profilForm"><div class="zwei"><label>Vorname<input name="vorname" value="${esc(S.ich.vorname)}"></label>
      <label>Nachname<input name="nachname" value="${esc(S.ich.nachname)}"></label></div>
      <p class="klein">${esc(S.session.user.email)} · ${S.ich.rolle === 'vorstand' ? 'Vorstand' : 'Spieler'}${S.ich.mannschaft ? ' · ' + MANNSCHAFTEN[S.ich.mannschaft] : ''}</p>
      <button class="btn zweit">Name speichern</button></form></div>
    <div class="karte"><h2>Push-Benachrichtigungen</h2>
      ${iosHinweis ? `<p class="warnung">Auf dem iPhone funktionieren Push-Nachrichten nur, wenn die App auf dem Home-Bildschirm liegt (ab iOS 16.4):
        In Safari unten auf <strong>Teilen</strong> tippen, dann <strong>„Zum Home-Bildschirm“</strong>. Danach die App über das neue Symbol öffnen und hier Push einschalten.</p>`
      : ps === 'nicht' ? '<p class="warnung">Dieser Browser unterstützt keine Push-Nachrichten.</p>'
      : ps === 'an' ? '<p>Push ist auf diesem Gerät eingeschaltet.</p><button class="btn zweit" id="pushAus">Ausschalten</button> <button class="link" id="pushTest">Test senden</button>'
      : '<p>Du bekommst Nachrichten zu News, Aufstellung, Arbeitseinsatz, Schnittliste und am Sonntag zur Trainingsumfrage.</p><button class="btn" id="pushAn">Push einschalten</button>'}
    </div>
    ${!installiert() && !istIOS() ? '<div class="karte"><p class="klein">Tipp: Über das Browser-Menü „App installieren“ bzw. „Zum Startbildschirm hinzufügen“ liegt die App wie eine normale App auf dem Handy.</p></div>' : ''}
    <button class="btn zweit voll" id="logout">Abmelden</button>
    ${admin}`);

  $('#profilForm').onsubmit = async e => {
    e.preventDefault(); const f = formDaten(e.target);
    await pruef(sb.from('profiles').update({ vorname: f.vorname.trim(), nachname: f.nachname.trim() }).eq('id', S.ich.id), 'Gespeichert');
    S.ich = { ...S.ich, vorname: f.vorname.trim(), nachname: f.nachname.trim() };
  };
  $('#logout').onclick = () => sb.auth.signOut();
  $('#pushAn')?.addEventListener('click', async () => { await pushAn().catch(e => toast(e.message, true)); profil(); });
  $('#pushAus')?.addEventListener('click', async () => { await pushAus(); profil(); });
  $('#pushTest')?.addEventListener('click', () => vorstand() ? sendePush('Test', 'Push funktioniert.', '/', [S.ich.id]) : toast('Test-Push kann nur der Vorstand senden.'));
  if (!vorstand()) return;
  const upd = async (id, werte, ok) => { await pruef(sb.from('profiles').update(werte).eq('id', id), ok); await ladeMitglieder(); };
  document.querySelectorAll('[data-frei]').forEach(b => b.onclick = async () => { await upd(b.dataset.frei, { freigegeben: true }, 'Freigegeben'); profil(); });
  document.querySelectorAll('[data-loesch]').forEach(b => b.onclick = async () => {
    if (!confirm('Anfrage ablehnen? Die Person bekommt keinen Zugang zur App.')) return;
    const id = b.dataset.loesch;
    const zaehl = async t => (await sb.from(t).select('profile_id', { count: 'exact', head: true }).eq('profile_id', id)).count ?? 0;
    const verlauf = (await zaehl('aufstellung')) + (await zaehl('fahrten')) + (await zaehl('einsatz_personen'));
    if (verlauf) await pruef(sb.from('profiles').update({ konto: false, freigegeben: false }).eq('id', id), 'Abgelehnt, Spieler bleibt ohne Konto erhalten');
    else await pruef(sb.from('profiles').delete().eq('id', id), 'Abgelehnt');
    profil();
  });
  document.querySelectorAll('[data-entf]').forEach(b => b.onclick = async () => {
    if (!confirm('Spieler entfernen? Seine Einträge in Aufstellungen, Fahrten und Einsätzen werden mit gelöscht.')) return;
    await pruef(sb.from('profiles').delete().eq('id', b.dataset.entf), 'Entfernt'); await ladeMitglieder(); profil();
  });
  $('#neuSpieler').onsubmit = async e => {
    e.preventDefault(); const d = formDaten(e.target);
    await pruef(sb.from('profiles').insert({ nachname: d.nachname.trim(), vorname: d.vorname.trim(), mannschaft: d.mannschaft ? +d.mannschaft : null,
      rolle: 'spieler', freigegeben: false, konto: false }), 'Spieler angelegt');
    await ladeMitglieder(); profil();
  };
  document.querySelectorAll('[data-sperr]').forEach(b => b.onclick = async () => {
    if (!confirm('Mitglied sperren? Es sieht dann nichts mehr, bis es wieder freigegeben wird.')) return;
    await upd(b.dataset.sperr, { freigegeben: false }, 'Gesperrt'); profil();
  });
  document.querySelectorAll('[data-mann]').forEach(s => s.onchange = () => upd(s.dataset.mann, { mannschaft: s.value ? +s.value : null }, 'Gespeichert'));
  document.querySelectorAll('[data-rolle]').forEach(s => s.onchange = () => upd(s.dataset.rolle, { rolle: s.value }, 'Rolle geändert'));
  document.querySelectorAll('.ortForm').forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const d = formDaten(f);
    await pruef(sb.from('spielorte').update({ adresse: d.adresse, km_einfach: +d.km || 0, minuten_einfach: +d.min || 0 }).eq('id', +f.dataset.ort), 'Gespeichert');
  });
  $('#neuOrt').onsubmit = async e => {
    e.preventDefault(); const d = formDaten(e.target);
    await pruef(sb.from('spielorte').insert({ name: d.name.trim(), adresse: d.adresse, km_einfach: +d.km || 0, minuten_einfach: +d.min || 0 }), 'Angelegt'); profil();
  };
  $('#backup').onclick = async () => {
    const knopf = $('#backup'); knopf.disabled = true; knopf.textContent = 'Wird erstellt …';
    try {
      const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
      const tabellen = [['Spieler', 'profiles'], ['Spielplan', 'spiele'], ['Spielorte', 'spielorte'], ['Aufstellung', 'aufstellung'],
        ['Fahrten', 'fahrten'], ['Spielberichte', 'spielberichte'], ['Ergebnisse', 'ergebnisse'], ['Rueckmeldungen', 'verfuegbarkeit'],
        ['Kasse', 'kasse_status'], ['Training', 'training'], ['News', 'news'], ['Einsaetze', 'einsaetze'], ['Einsatz_Personen', 'einsatz_personen']];
      const wb = XLSX.utils.book_new();
      for (const [blatt, t] of tabellen) {
        const daten = await pruef(sb.from(t).select('*').limit(20000));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(daten.length ? daten : [{ leer: '' }]), blatt);
      }
      const heute = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `SKC-Nordrach-Sicherung-${heute}.xlsx`);
      toast('Sicherung heruntergeladen');
    } catch (e) { toast('Sicherung fehlgeschlagen: ' + e.message, true); }
    knopf.disabled = false; knopf.textContent = 'Alles als Excel sichern';
  };
  $('#csvImport').onclick = async () => {
    const orte = await pruef(sb.from('spielorte').select('*'));
    const { zeilen, fehler } = parseSpielplanCsv($('#csv').value, orte);
    if (fehler.length) return alert('Bitte korrigieren:\n' + fehler.join('\n'));
    if (!zeilen.length) return toast('Keine Zeilen gefunden', true);
    if ($('#csvErsetzen').checked) await pruef(sb.from('spiele').delete().gt('id', 0));
    await pruef(sb.from('spiele').insert(zeilen), `${zeilen.length} Spiele importiert`);
    $('#csv').value = '';
  };
}

start();
