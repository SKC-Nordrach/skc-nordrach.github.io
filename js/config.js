// Fertig eingetragen für das Supabase-Projekt "SKC Nordrach"
export const SUPABASE_URL = 'https://ceernszwvpddpexnjmuj.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNlZXJuc3p3dnBkZHBleG5qbXVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3Nzc5MjEsImV4cCI6MjExMTM1MzkyMX0.bo534frfrWUPbaR1t60L1rm1JXTptotaBQhjvSBRYCs';
// Websiteschlüssel für Cloudflare Turnstile (öffentlich, siehe js/captcha.js)
export const TURNSTILE_KEY = '0x4AAAAAAHMawup0-frA7TfP';
export const VAPID_PUBLIC_KEY = 'BGn8aJB8K4Uau3hS9u8Yay9SydGJ_FdiY2r9aK0tkJmi7NL_tXol_bpIJFNzjer-83gFZblwVPBTHoaZc_-nsjo';

export const VEREIN = 'SKC Nordrach';
// Kontakt für Fragen und vergessene Passwörter (steht auch in den Datenschutzhinweisen)
export const KONTAKT_MAIL = 'skcnordrach@gmail.com';
// Feste Adresse des YouTube-Kanals, führt zum laufenden Stream
// Öffentliche Homepage des Vereins (Link oben auf der Startseite)
export const HOMEPAGE_URL = 'https://skcnordrach.github.io/';
export const STREAM_URL = 'https://www.youtube.com/@SKCNordrach/live';
export const SHOP_URL = 'https://team.jako.com/de-de/team/skc_nordrach/';
// Treffpunkt bei Heimspielen und Abfahrt bei Auswärtsspielen
export const TREFF_HEIM = 'Kegelstüble';
export const TREFF_AUSW = 'Hansjakob-Halle';
// Diese vier Angaben kann der Admin unter Vorstand → Admin → Treffpunkte und Links ändern.


// Vorgaben, solange der Admin unter Vorstand → Admin → Beträge und Regeln nichts anderes gespeichert hat.
// Fahrgeld zählt ab „abSpieltag“: Saison 2026/2027 erst ab Spieltag 4 beschlossen, danach ab Spieltag 1.
export const EINSTELLUNGEN = {
  geld: [
    { ab: '2026/2027', fehlwurf: 0.25, km: 0.20, abSpieltag: 4 },
    { ab: '2027/2028', fehlwurf: 0.25, km: 0.20, abSpieltag: 1 },
  ],
};
