// Fertig eingetragen für das Supabase-Projekt "SKC Nordrach"
export const SUPABASE_URL = 'https://ceernszwvpddpexnjmuj.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNlZXJuc3p3dnBkZHBleG5qbXVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3Nzc5MjEsImV4cCI6MjExMTM1MzkyMX0.bo534frfrWUPbaR1t60L1rm1JXTptotaBQhjvSBRYCs';
export const VAPID_PUBLIC_KEY = 'BGn8aJB8K4Uau3hS9u8Yay9SydGJ_FdiY2r9aK0tkJmi7NL_tXol_bpIJFNzjer-83gFZblwVPBTHoaZc_-nsjo';

export const VEREIN = 'SKC Nordrach';
export const SAISON = '2026/2027';

export const EINSTELLUNGEN = {
  euroProFehlwurf: 0.25,
  euroProKm: 0.20,
  // Fahrgeld zählt ab diesem Spieltag. Saison 2026/2027: erst ab Spieltag 4 beschlossen, danach ab Spieltag 1.
  // Spiele bis zum 30.06.2027 gehören zur Saison 2026/2027.
  fahrgeldAbSpieltag: (anpfiff) => (!anpfiff || new Date(anpfiff) < new Date('2027-07-01T00:00:00+02:00')) ? 4 : 1,
};
