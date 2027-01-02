// Ergebnis als Bild zum Teilen: gezeichnet im Handy (1080 x 1350, Format 4:5), nichts davon wird gespeichert oder hochgeladen.
// Gezeichnet wird in 432 x 540 und 2,5-fach vergrößert, Farben und Karten wie in css/app.css.
const NAVY = '#0a1f44', AUFNAVY = '#cfd8e8', GRUND = '#eaedf2', KACHEL = '#f2f4f7', GRAU = '#5b6472', B = 432, H = 540;
const lade = src => new Promise(ok => { if (!src) return ok(null); const b = new Image(); b.onload = () => ok(b); b.onerror = () => ok(null); b.src = src; });

// d: { name, unter, titel, rechts, gross, grossText, werte: [[Zahl, Text]] bis 3, und entweder spiel: { stand, wort, wir, sie, logo } oder mehr: [[Zahl, Text]] bis 3 }
export async function teilBild(d) {
  const [wappen, gegner] = await Promise.all([lade('icons/icon-192.png'), lade(d.spiel?.logo), document.fonts.load('40px Anton'), document.fonts.load('500 15px Inter'), document.fonts.load('700 15px Inter')]);
  const c = Object.assign(document.createElement('canvas'), { width: B * 2.5, height: H * 2.5 }), x = c.getContext('2d');
  x.scale(2.5, 2.5); x.textBaseline = 'alphabetic';
  const text = (t, px, py, { art = '500 15px Inter', farbe = NAVY, lage = 'left', max = 400 } = {}) => {   // zu lange Texte werden kleiner statt abgeschnitten
    x.fillStyle = farbe; x.textAlign = lage; x.font = `${art}, sans-serif`;
    const w = x.measureText(t).width; if (w > max) x.font = `${art.replace(/([\d.]+)px/, (_, g) => `${g * max / w}px`)}, sans-serif`;
    x.fillText(t, px, py);
  };
  const feld = (fx, fy, fw, fh, r, farbe) => { x.fillStyle = farbe; x.beginPath(); x.roundRect(fx, fy, fw, fh, r); x.fill(); };
  const karte = (ky, kh) => { x.save(); x.shadowColor = 'rgba(10,31,68,.12)'; x.shadowBlur = 40; x.shadowOffsetY = 12; feld(10, ky, B - 20, kh, 16, '#fff'); x.restore(); };
  const rund = (bild, mx, my, r) => { if (!bild) return; x.save(); x.beginPath(); x.arc(mx, my, r, 0, 7); x.fillStyle = '#fff'; x.fill(); x.clip(); const f = 2 * r / Math.max(bild.width, bild.height); x.drawImage(bild, mx - bild.width * f / 2, my - bild.height * f / 2, bild.width * f, bild.height * f); x.restore(); };
  const kacheln = (l, ky) => l.forEach(([zahl, was], i) => { const w = (B - 36 - 7 * (l.length - 1)) / l.length, kx = 18 + i * (w + 7); feld(kx, ky, w, 62, 10, KACHEL); text(zahl, kx + 10, ky + 33, { art: '27px Anton', max: w - 20 }); text(was, kx + 10, ky + 52, { art: '500 14px Inter', farbe: GRAU, max: w - 18 }); });

  x.fillStyle = GRUND; x.fillRect(0, 0, B, H);
  x.fillStyle = NAVY; x.fillRect(0, 0, B, 84); x.fillRect(0, H - 30, B, 30);
  rund(wappen, 44, 42, 28);
  text(d.name.toUpperCase(), 86, 46, { art: '31px Anton', farbe: '#fff', max: B - 102 }); text(d.unter, 86, 67, { farbe: AUFNAVY, max: B - 102 });
  text('#skcnordrach', B / 2, H - 10, { art: '700 15px Inter', farbe: '#fff', lage: 'center' });
  const mehr = d.spiel ? 0 : d.mehr?.length ? 30 : 116;   // ohne Spiel füllt die obere Karte die freie Höhe
  karte(94, 288 + mehr);
  x.save(); x.beginPath(); x.roundRect(10, 94, B - 20, 288 + mehr, 16); x.clip(); x.fillStyle = NAVY; x.fillRect(10, 94, B - 20, 35); x.restore();
  text(d.titel.toUpperCase(), 24, 119, { art: '19px Anton', farbe: '#fff', max: 190 }); text(d.rechts, B - 24, 117, { art: '500 14px Inter', farbe: AUFNAVY, lage: 'right', max: 180 });
  text(d.gross, B / 2, 263 + mehr / 2, { art: '132px Anton', lage: 'center', max: B - 70 }); text(d.grossText, B / 2, 295 + mehr / 2, { art: '500 16px Inter', farbe: GRAU, lage: 'center', max: B - 50 });
  kacheln(d.werte, 312 + mehr);
  if (d.mehr?.length) { karte(392 + mehr, 78); kacheln(d.mehr, 400 + mehr); }
  if (d.spiel) {
    karte(392, 108);
    const seite = (bild, name, mx) => { rund(bild, mx, 423, 21); const z = zeilen(name); z.forEach((t, i) => text(t, mx, (bild ? 463 : 440) + i * 18, { art: '700 14px Inter', lage: 'center', max: 136 })); };
    seite(wappen, d.spiel.wir, 84); seite(gegner, d.spiel.sie, B - 84);
    text(d.spiel.stand, B / 2, 449, { art: '40px Anton', lage: 'center', max: 110 }); text(d.spiel.wort, B / 2, 471, { art: '700 14px Inter', farbe: GRAU, lage: 'center', max: 110 });
  }
  return new Promise((ok, nein) => c.toBlob(b => b ? ok(b) : nein(new Error('Das Bild ließ sich nicht erstellen.')), 'image/png'));
}
// Vereinsnamen auf höchstens zwei Zeilen, getrennt an Schrägstrich oder Leerzeichen möglichst in der Mitte
export function zeilen(name) {
  if (name.includes('\n')) return name.split('\n');
  if (name.length <= 16) return [name];
  const stellen = [...name.matchAll(/[ /]/g)].map(m => m.index + 1); if (!stellen.length) return [name];
  const s = stellen.reduce((a, b) => Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a);
  return [name.slice(0, s).trim(), name.slice(s).trim()];
}
