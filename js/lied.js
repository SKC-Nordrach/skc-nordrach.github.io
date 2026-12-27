// Eigenes Lied für die Probewürfe: Link aus Spotify erkennen und den Titel dazu holen. Gespeichert werden nur Kennung und Titel.
const LIED = /(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/|spotify:track:)([A-Za-z0-9]{22})(?![A-Za-z0-9])/i;
const ANDERES = /(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?|spotify:)(album|playlist|artist|episode|show|user)\b/i;
const KURZ = /https:\/\/(?:spotify\.link|spotify\.app\.link)\/[^\s<>"]+/i;
const WORT = { album: 'zu einem Album', playlist: 'zu einer Playlist', artist: 'zu einem Interpreten', episode: 'zu einem Podcast', show: 'zu einem Podcast', user: 'zu einem Profil' };

export const liedAdresse = id => `https://open.spotify.com/track/${id}`;
// { id } bei einem Lied, { kurz } bei einem Kurzlink (die Kennung kennt erst Spotify), { fehler } bei allem anderen, null bei leerem Feld
export function liesLink(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const lied = t.match(LIED), kurz = t.match(KURZ), anderes = t.match(ANDERES);
  if (lied) return { id: lied[1] };
  if (kurz) return { kurz: kurz[0] };
  return { fehler: anderes ? `Das ist ein Link ${WORT[anderes[1].toLowerCase()]}. Bitte ein einzelnes Lied teilen.` : 'Das ist kein Link zu einem Lied in Spotify.' };
}
export const sauber = t => String(t ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 100).trim();
// Titel (und bei Kurzlinks die Kennung) von Spotify, ohne Anmeldung. Ohne Netz oder bei einer Störung bleibt der Titel leer und lässt sich eintippen
export async function holeLied(link, holen = fetch) {
  const url = link.id ? liedAdresse(link.id) : link.kurz;
  try {
    const r = await holen(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
    if (r.status === 404 || r.status === 400) return { fehler: 'Dieses Lied gibt es bei Spotify nicht.' };
    if (!r.ok) throw new Error(r.status);
    const d = await r.json(), id = link.id ?? `${d.iframe_url ?? ''} ${d.html ?? ''}`.match(/\/track\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/)?.[1];
    return id ? { id, titel: sauber(d.title) } : { fehler: 'Das ist kein Link zu einem einzelnen Lied.' };
  } catch {
    return link.id ? { id: link.id, titel: '' } : { fehler: 'Spotify antwortet gerade nicht. Bitte den langen Link nehmen, der mit open.spotify.com beginnt.' };
  }
}
