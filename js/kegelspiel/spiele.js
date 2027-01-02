// Kegelspiele, die Gäste am Tisch starten können (spiel.html). Gerechnet wird am Streaming-PC (kegelspiel.py), hier steht nur, was die Gäste lesen und wählen.
// Ein neues Spiel erscheint erst, wenn auch der Liveticker es kennt: Er meldet die Kennungen, die er kann.
//   id         Kennung wie SPIEL in kegelspiel.py
//   satz       ein Satz für die Auswahl, regeln: kurze Sätze für „So geht es“
//   teams      je Team oder Seite eine Liste mit Namen. Ein Spiel „jeder für sich“ hat genau eine, etwa ['Mitspieler']
//   ab         ab so vielen Teams (fehlt: alle in „teams“ spielen mit)
//   bahnen     wie viele Bahnen die Gruppe wählen darf. Auf einer Bahn wechseln sich alle Teams ab, sonst hat jedes Team seine eigene
//   programm   was der Liveticker erwartet: 'voll' (jeder Wurf auf volle Neun) oder 'abr' (15 Volle, 15 Abräumen)
//   tasten     was am Bedienpult der Bahn zu drücken ist, der Reihe nach
//   namen      wie viele Namen es je Team sein müssen, [von, bis]. [0, 12] heißt freiwillig
export const SPIELE = [
  { id: 'tannenbaum', name: 'Tannenbaum', satz: 'Zwei Teams streichen Zahlen von ihrem Baum. Etwa 30 bis 45 Würfe je Team.',
    regeln: ['Jeder Wurf streicht eine passende Zahl am eigenen Baum.', 'Bei einer Neun ist die höchste Zahl weg.', 'Wer den Baum mit weniger Würfen leer hat, gewinnt.'],
    teams: ['Team Orange', 'Team Blau'], bahnen: [1, 2], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [0, 12] },
];

// Wie viele Teams sind möglich? Mit mehreren Bahnen so viele wie Bahnen, auf einer Bahn wählt die Gruppe
export const teamzahlen = (spiel, bahnen) => bahnen.length > 1 ? [bahnen.length] : spiel.teams.map((_, i) => i + 1).filter(n => n >= (spiel.ab || spiel.teams.length));
// Gewählte Bahnen (1 bis 4) auf die Teams verteilen, so wie kegelspiel_starten sie erwartet: je Team eine
export const bahnenJeTeam = (bahnen, teams) => bahnen.length === 1 ? Array(teams).fill(bahnen[0]) : [...bahnen].sort((a, b) => a - b);
export function namenHinweis(spiel, listen) {
  const [von, bis] = spiel.namen;
  if (listen.every(l => l.length >= von && l.length <= bis)) return '';
  return spiel.teams.length === 1 ? `${spiel.name} geht mit ${von} bis ${bis} Mitspielern. Bitte so viele Namen eintragen.` : `Bitte je Team ${von} bis ${bis} Namen eintragen.`;
}
// Passt die Wahl? Liefert einen Hinweis oder ''
export function bahnHinweis(spiel, bahnen) {
  if (spiel.bahnen.includes(bahnen.length)) return '';
  const z = spiel.bahnen.map(n => n === 1 ? 'eine Bahn' : `${['', '', 'zwei', 'drei', 'vier'][n]} Bahnen`).join(' oder ');
  return `${spiel.name} braucht ${z}.`;
}
export const namenListe = felder => felder.map(n => n.trim().replace(/\s+/g, ' ').slice(0, 20)).filter(Boolean).slice(0, 12);
