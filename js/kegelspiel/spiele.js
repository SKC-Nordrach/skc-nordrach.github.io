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
  { id: 'maedn', name: 'Mensch ärgere dich nicht', satz: 'Kegel zusammenzählen bis 30. Wer den Stand eines anderen trifft, wirft ihn raus.',
    regeln: ['Reihum ein Wurf, die Kegel werden zusammengezählt.', 'Wer genau auf dem Stand eines anderen landet, wirft ihn zurück auf null.', 'Wer zuerst 30 oder mehr hat, gewinnt.'],
    teams: ['Mitspieler'], bahnen: [1], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [2, 8] },
  { id: 'fuchsjagd', name: 'Fuchsjagd', satz: 'Einer ist der Fuchs und muss bis 100 kommen, bevor die Jäger ihn einholen.',
    regeln: ['Der Fuchs wirft zweimal vor, danach wechseln sich Fuchs und Jäger ab.', 'Die Kegel jeder Seite werden zusammengezählt.', 'Bei 100 ist der Fuchs im Bau und gewinnt.', 'Haben die Jäger vorher mindestens so viele Kegel wie der Fuchs, gewinnen sie.'],
    teams: ['Der Fuchs', 'Die Jäger'], bahnen: [1, 2], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [0, 12] },
  { id: 'totenkiste', name: 'Totenkiste', satz: 'Wer weniger wirft als der Spieler vor ihm, bekommt einen Strich. Der Letzte gewinnt.',
    regeln: ['Reihum ein Wurf.', 'Wer weniger wirft als der Spieler vor ihm, bekommt einen Strich am Sarg.', 'Mit dem sechsten Strich scheidet man aus.', 'Wer als Letzter übrig ist, gewinnt.'],
    teams: ['Mitspieler'], bahnen: [1], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [3, 8] },
  { id: 'bergtal', name: 'Berg- und Talfahrt', satz: 'Acht Runden: bergauf möglichst viel werfen, im Tal möglichst wenig.',
    regeln: ['Acht Runden, jeder wirft einmal je Runde.', 'In den Bergrunden zählt jeder Kegel plus, in den Talrunden minus.', 'Ein Fehlwurf kostet im Tal neun.', 'Die höchste Summe gewinnt.'],
    teams: ['Mitspieler'], bahnen: [1], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [2, 8] },
  { id: 'bingo', name: 'Bingo', satz: 'Jeder hat ein Feld mit 1 bis 9. Die erste volle Reihe gewinnt.',
    regeln: ['Jeder bekommt ein Feld mit den Zahlen 1 bis 9, der Fernseher zeigt es.', 'Reihum ein Wurf, die geworfene Zahl wird im eigenen Feld abgehakt.', 'Die erste volle Reihe, Spalte oder Diagonale gewinnt.'],
    teams: ['Mitspieler'], bahnen: [1], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [2, 6] },
  { id: '21ab', name: '21 ab', satz: 'Zwei Teams starten bei 21. Wer mehr wirft, zieht den Unterschied ab. Null gewinnt.',
    regeln: ['Beide Teams starten bei 21.', 'Je Runde wirft aus jedem Team einer.', 'Das Team mit dem höheren Wurf zieht den Unterschied bei sich ab.', 'Wer zuerst bei null ist, gewinnt.'],
    teams: ['Team Orange', 'Team Blau'], bahnen: [1, 2], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [0, 12] },
  { id: 'sechstage', name: 'Sechstagerennen', satz: 'Sechs Runden, jeder wirft zweimal. Das beste Team der Runde bekommt 2 Punkte dazu.',
    regeln: ['Sechs Runden heißen Tage.', 'An jedem Tag wirft jeder zweimal, die Kegel zählen für das Team.', 'Das beste Team des Tages bekommt 2 Punkte dazu.', 'Die höchste Summe nach sechs Tagen gewinnt.'],
    teams: ['Team Orange', 'Team Blau', 'Team Grün', 'Team Rot'], ab: 2, bahnen: [1, 2, 3, 4], programm: 'voll', tasten: ['Volle', 'Stellen'], namen: [0, 12] },
  { id: 'vierziffern', name: 'Vier Ziffern', satz: 'Vier verschiedene Zahlen sammeln, eine 7 muss dabei sein. Klauen ist erlaubt.',
    regeln: ['Jede geworfene Zahl von 1 bis 9 wird gesammelt.', 'Hat der Gegner die Zahl schon, nimmt man sie ihm weg.', 'Wer zuerst vier verschiedene Zahlen hat und eine 7 dabei, gewinnt.'],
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
