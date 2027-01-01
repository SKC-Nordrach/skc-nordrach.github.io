// Sicherheitsprüfung beim Anmelden und Registrieren (Cloudflare Turnstile). Lädt nur auf der Anmeldeseite.
// Der Websiteschlüssel (config.js) ist öffentlich. Der geheime Schlüssel steht nur in Supabase, dort lässt sich die Prüfung auch ein- und ausschalten.
// Das Feld erscheint nur, wenn Cloudflare einen Haken verlangt, sonst läuft die Prüfung unsichtbar.
const SKRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let skript = null;
const ladeSkript = () => skript ??= new Promise((ja, nein) => {
  const s = document.createElement('script');
  s.src = SKRIPT; s.async = true;
  s.onload = () => globalThis.turnstile ? ja(globalThis.turnstile) : s.onerror();
  s.onerror = () => { s.remove(); skript = null; nein(new Error('Sicherheitsprüfung nicht geladen')); };
  document.head.appendChild(s);
});

// feld: leeres Element im Formular. hole() liefert { token } oder { haken: true }, wenn erst der Haken zu setzen ist.
// Ohne Token (Störung, zu langsam) entscheidet Supabase: Ist die Prüfung dort aus, klappt die Anmeldung trotzdem.
export function captcha(feld, { schluessel, dunkel = false, wartezeit = 10000, lade = ladeSkript }) {
  let api = null, id = null, token = null, haken = false, fehler = false, wartende = [];
  const melde = () => { const w = wartende; wartende = []; w.forEach(f => f()); };
  const stand = (t, h, f) => { token = t; haken = h; fehler = f; melde(); };
  const starte = async () => {
    fehler = false;
    try {
      api = await lade();
      if (!feld.isConnected) return;   // inzwischen andere Seite
      id = api.render(feld, {
        sitekey: schluessel, language: 'de', theme: dunkel ? 'dark' : 'light', appearance: 'interaction-only',
        size: feld.clientWidth < 300 ? 'compact' : 'flexible', 'response-field': false,
        callback: t => stand(t, false, false),
        'before-interactive-callback': () => stand(null, true, false),
        'expired-callback': () => { token = null; },
        'timeout-callback': () => { token = null; },
        'unsupported-callback': () => stand(null, false, true),
        'error-callback': () => { stand(null, false, true); return true; },
      });
    } catch { stand(null, false, true); }
  };
  starte();
  return {
    async hole() {
      if (!token && !haken && !fehler) await new Promise(ja => { wartende.push(ja); setTimeout(ja, wartezeit); });
      return token ? { token } : haken ? { haken: true } : {};
    },
    // Jeder Token gilt nur einmal: nach einem Fehlversuch neu prüfen, nach einer Störung neu laden
    neu() {
      token = null; haken = false; fehler = false;
      if (id == null) starte(); else api.reset(id);
    },
    weg() { if (id != null) { try { api.remove(id); } catch { /* schon entfernt */ } id = null; } },
  };
}

export const istCaptchaFehler = e => e?.code === 'captcha_failed' || /captcha/i.test(e?.message ?? '');
