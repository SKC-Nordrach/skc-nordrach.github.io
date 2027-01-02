// Fernsehbilder der Kegelspiele aus spiele10.py. Nach dem Skript in anzeige.html laden: traegt sich in SPIELBILD ein.
// Je Spiel ein grosses Bild (Spiel allein am Fernseher) und fuer alle gemeinsam ein kleines (neben anderen Gruppen).
// Nutzt aus anzeige.html: SPIELBILD, E, kegelbild. Aussehen: spiele10.css.
(()=>{
const TF=['#D9480F','#1546D8','#2E7D32','#C62828'],SF=['#C62828','#D9480F','#1546D8','#2E7D32','#7B1FA2','#00838F','#AD1457','#5D4037'],
NAME={maedn:'Mensch ärgere dich nicht',fuchsjagd:'Fuchsjagd',totenkiste:'Totenkiste',bergtal:'Berg- und Talfahrt',bingo:'Bingo','21ab':'21 ab',sechstage:'Sechstagerennen',vierziffern:'Vier Ziffern',knast:'Knast',hausnummer:'Hausnummer abräumen'},
// was die Zahl im kleinen Bild und in der Schlussliste bedeutet
EINHEIT={maedn:'Kegel',fuchsjagd:'Kegel',totenkiste:'Striche',bergtal:'Punkte',bingo:'abgehakt','21ab':'bis null',sechstage:'Punkte',vierziffern:'Zahlen',knast:'Tage',hausnummer:''},
einzeln=k=>k.teams.length==1&&!!k.kurz,
bahn=k=>k.eine||k.teams.length==1?'Bahn '+k.teams[0].bahn:'Bahn '+k.teams.map(t=>t.bahn).join(' gegen '),
// Mit dem Code fuer die Gaeste ist rechts kein Platz mehr fuer einen zweiten Text
kopf=(k,code,r)=>`<header><img src="/bilder/nordrach.png" alt=""><b class="A">${NAME[k.spiel]}</b>${code||`<span>${r||bahn(k)}</span>`}</header>`,
minus=z=>String(z).replace('-','−'),
// Hinweise, die jemand erledigen muss: Bahn neu starten, Wurf nachtragen
hinweis=k=>{const a=[];k.teams.forEach(t=>{if(t.neustart)a.push(`Bitte Bahn ${t.bahn} neu starten`);else if(t.unklar)a.push((t.unklar==1?'Ein Wurf fehlt':t.unklar+' Würfe fehlen')+(k.teams.length>1?' bei '+t.name:'')+', bitte nachtragen')});return a.join(' · ')},
hin=k=>{const h=hinweis(k);return h?`<p class="xh">${h}</p>`:''},
dran=(oben,wer,dann,zus)=>`<div class="xd"><small>${oben}</small><h1 class="A kw">${E(wer)}</h1><small>${dann&&dann.length?'danach '+E([...new Set(dann)].join(', ')):'&nbsp;'}</small>${zus?`<p>${zus}</p>`:''}</div>`,
wurf=(l,oben)=>l?`<div class="xw"><small>${oben||'Letzter Wurf'}${l.wer?', '+E(l.wer):''}</small><div><b class="A">${l.k??'?'}</b>${l.um&&l.um.length?kegelbild(l.um):''}</div>${l.text?`<p>${E(l.text)}</p>`:''}</div>`:`<div class="xw"><small>Noch kein Wurf</small></div>`,
gewinnt=n=>n.join(' und ')+(n.length>1||/^Die /.test(n[0])?' gewinnen':' gewinnt'),
liste=k=>einzeln(k)?k.kurz.map((z,i)=>({name:z.name,zahl:z.zahl,dran:z.dran,aus:z.aus,farbe:SF[i%8]})):k.teams.map((t,i)=>({name:t.name,zahl:t.zahl,dran:t.dran,farbe:TF[i],wer:t.reihe[0]})),
sieger=k=>{const L=liste(k),s=[k.sieger??[]].flat();return{L,s,text:s.length?gewinnt(s.map(i=>L[i].name)):'Unentschieden',farbe:s.length==1?L[s[0]].farbe:'var(--navy)'}},
// Schlussbild: wer gewonnen hat und die Zahlen aller
ende=(k,code)=>{const g=sieger(k);return`<div id="ks" class="x10">${kopf(k,code)}<div class="sg xe" style="background:${g.farbe}"><b class="A kw">${E(g.text)}</b><div class="xel">${g.L.map((z,i)=>`<i class="${g.s.includes(i)?'gw':''}"><span>${E(z.name)}</span><b class="A">${z.zahl==null?'–':minus(z.zahl)}</b></i>`).join('')}</div><span>${EINHEIT[k.spiel]}</span></div></div>`},
// Mit Hinweis rueckt das Bild zusammen, damit der Hinweis unten nichts verdeckt
rahmen=(k,code,innen,r)=>{if(k.ende)return ende(k,code);const h=hin(k);return`<div id="ks" class="x10 ${h?'mh':''}">${kopf(k,code,r)}<div class="xm ${'x-'+k.spiel}">${innen}</div>${h}</div>`},
D=k=>k.spieler[k.dran??0],danach=k=>k.teams[0].reihe.slice(1),offen=k=>k.teams[0].offen?'Im Wurf':'Jetzt dran',
chips=(k,zahl)=>`<div class="xc a${k.spieler.length}">${k.spieler.map((s,i)=>`<div class="${s.dran?'d':''} ${s.aus?'aus':''}"><u style="background:${SF[i%8]}"></u><span>${E(s.name)}</span><b class="A">${zahl?zahl(s):s.wert}</b></div>`).join('')}</div>`;

// 1 Mensch aergere dich nicht: gemeinsame Bahn von 0 bis zum Ziel, jeder hat einen Stein
function maedn(k,code){
  const P=k.spieler,Z=k.ziel,sch=1740/Z,X=v=>90+Math.min(v,Z)*sch,nul=P.map((s,i)=>i).filter(i=>!P[i].wert),d=D(k);
  return rahmen(k,code,`<div class="xo">${dran(offen(k),d.name,danach(k),`Braucht noch ${d.fehlt}`)}${wurf(k.letzter)}${k.ansage&&k.von!=null?`<div class="xr"><b class="A">Rausgeworfen</b><p>${E(k.ansage)}</p></div>`:`<div class="xr ruhig"><b class="A">Ziel ${Z}</b><p>Wer genau den Stand eines anderen trifft, wirft ihn zurück auf 0.</p></div>`}</div>
  <div class="xb">${Array.from({length:Z+1},(_,v)=>`<i class="A ${v==Z?'zi':v%5?'':'f'}" style="left:${X(v)-sch/2+2}px;width:${sch-4}px">${v}</i>`).join('')}
  ${P.map((s,i)=>{const n=nul.indexOf(i);return`<em class="A ${s.dran?'d':''} ${s.raus?'r':''}" style="background:${SF[i%8]};left:${(n<0?X(s.wert):X(0)+n*66)-28}px;top:${n<0?96:22}px">${E(s.name.slice(0,2))}</em>`}).join('')}</div>${chips(k)}`,'Wer zuerst '+Z+' hat, gewinnt')}

// 2 Fuchsjagd: Fuchs vorn, Jaeger dahinter, Ziel ist der Bau
const FUCHS='<svg viewBox="-60 -60 120 120"><path d="M-52-54L-18-24H18L52-54L46 0L0 54L-46 0z" fill="#FF6A13"/><path d="M-46 0L0 54L46 0L18 8L0 30L-18 8z" fill="#FFE0CC"/><circle cx="-20" cy="-6" r="7" fill="#0A1F44"/><circle cx="20" cy="-6" r="7" fill="#0A1F44"/><circle cy="46" r="9" fill="#0A1F44"/></svg>',
HUT='<svg viewBox="-60 -60 120 120"><circle r="56" fill="#2E7D32"/><path d="M-44 16h88v12h-88zM-28 16l6-44h44l6 44z" fill="#fff"/><path d="M20-28l18-22l4 22z" fill="#FFC531"/></svg>';
function fuchsjagd(k,code){
  const[F,J]=k.teams,Z=k.ziel,X=v=>140+Math.min(v,Z)*1640/Z,karte=(t,oben,f)=>`<div class="xj ${t.dran?'':'wart'}" style="box-shadow:inset 10px 0 ${f}"><small>${oben}${t.dran?(t.offen?', im Wurf':', jetzt dran'):''}</small><h1 class="A kw">${E(t.reihe[0]||t.name)}</h1><b class="A">${t.zahl}</b></div>`;
  return rahmen(k,code,`<div class="xo">${karte(F,'Der Fuchs','#FF6A13')}<div class="xv"><small>Vorsprung</small><b class="A">${k.vorsprung}</b><small>noch ${Math.max(0,Z-F.zahl)} bis zum Bau</small></div>${karte(J,'Die Jäger','#2E7D32')}</div>
  <div class="xwa"><svg viewBox="0 0 1920 330">${[[220,150,1],[380,120,.8],[560,160,1.1],[760,125,.9],[930,150,1],[1120,120,.8],[1480,150,1],[1640,125,.9]].map(([x,y,s])=>`<path d="M${x} ${y-70*s}l${34*s} ${70*s}h${-68*s}z" fill="#CFE3D0"/>`).join('')}
  <path d="M140 250H${X(Z)}" stroke="#EDF0F4" stroke-width="40" stroke-linecap="round"/><path d="M140 250H${X(J.zahl)}" stroke="#2E7D32" stroke-width="40" stroke-linecap="round" opacity=".85"/><path d="M${X(J.zahl)} 250H${X(F.zahl)}" stroke="#FF6A13" stroke-width="40" opacity=".35"/>
  ${[0,.25,.5,.75,1].map(a=>`<path d="M${X(Z*a)} 226v48" stroke="#0A1F44" stroke-width="4"/><text x="${X(Z*a)}" y="318" text-anchor="middle" font-family="Anton" font-size="40" fill="#0A1F44">${Math.round(Z*a)}</text>`).join('')}
  <path d="M${X(Z)} 70v180" stroke="#0A1F44" stroke-width="8"/><path d="M${X(Z)} 70h-130l30 36l-30 36h130z" fill="#FFC531"/><text x="${X(Z)-58}" y="118" text-anchor="middle" font-family="Inter" font-weight="800" font-size="30" fill="#0A1F44">Bau</text></svg>
  <div class="xt" style="left:${X(F.zahl)-70}px">${FUCHS}</div><div class="xt j" style="left:${X(J.zahl)-66}px">${HUT}</div></div>
  <div class="xu">${wurf(F.letzter,'Letzter Wurf Fuchs')}${wurf(J.letzter,'Letzter Wurf Jäger')}<div class="xw"><small>Die Jäger</small><p>${E(J.reihe.join(', ')||'ohne Namen')}</p><p>Holen sie den Fuchs ein, gewinnen sie.</p></div></div>`,'Der Fuchs muss bis '+Z)}

// 3 Totenkiste: je Spieler ein Sarg, jeder Strich ist eine Kante
const SARG=[[32,4,88,4],[88,4,116,52],[116,52,92,176],[92,176,28,176],[28,176,4,52],[4,52,32,4],[60,40,60,130],[38,70,82,70]],
sarg=(n,von,f)=>`<svg viewBox="0 0 120 180">${SARG.slice(0,Math.min(von,8)).map(([a,b,c,e],i)=>i<n?`<path d="M${a} ${b}L${c} ${e}" stroke="${f}" stroke-width="9" stroke-linecap="round"/>`:`<path d="M${a} ${b}L${c} ${e}" stroke="#C9D0DB" stroke-width="4" stroke-dasharray="7 9" stroke-linecap="round"/>`).join('')}</svg>`;
function totenkiste(k,code){
  const P=k.spieler,d=D(k),S=k.striche;
  return rahmen(k,code,`<div class="xl">${k.vor==null?'<small>Erster Wurf</small><p class="xq">Der erste Wurf gibt vor, was zu schlagen ist.</p>':`<small>Zu schlagen</small><div class="xg"><b class="A">${k.vor}</b>${k.letzter&&k.letzter.um.length&&k.letzter.k===k.vor?kegelbild(k.letzter.um):''}</div><small>geworfen von ${E(k.vorwer)}</small>`}<hr>${dran(offen(k),d.name,danach(k),k.vor?`Weniger als ${k.vor} gibt einen Strich`:'')}${k.letzter&&k.letzter.text?`<p class="xa">${E(k.ansage||k.letzter.text)}</p>`:''}</div>
  <div class="xs a${P.length>6?8:P.length>4?6:4}">${P.map(s=>`<div class="${s.aus?'aus':''} ${s.dran?'d':''}">${sarg(s.wert,S,s.aus?'#9AA5B8':'#0A1F44')}<span><h3 class="A kw">${E(s.name)}</h3><small>${s.aus?'ausgeschieden':`${s.wert} von ${S} Strichen`}</small>${!s.aus&&s.wert==S-1?'<em>letzter Strich</em>':''}</span></div>`).join('')}</div>`,'Weniger als der Vorgänger gibt einen Strich')}

// 4 Berg- und Talfahrt: oben das Profil der Runden, unten die Tabelle
function bergtal(k,code){
  const P=k.spieler,R=k.runden,r=k.runde,d=D(k),px=i=>90+i*1080/(R-1),py=i=>i%2?222:70,pk=n=>Array.from({length:n},(_,i)=>`${px(i)} ${py(i)}`).join('L');
  return rahmen(k,code,`<div class="xo"><svg viewBox="0 0 1260 320"><path d="M20 250L${pk(R)}L1240 250V320H20z" fill="#EDF0F4"/><path d="M${pk(r+1)}" fill="none" stroke="#FF6A13" stroke-width="9" stroke-linejoin="round"/>
  ${Array.from({length:R},(_,i)=>`<circle cx="${px(i)}" cy="${py(i)}" r="${i==r?38:30}" fill="${i==r?'#FF6A13':i<r?'#0A1F44':'#fff'}" stroke="${i>r?'#9AA5B8':'none'}" stroke-width="4"/><text x="${px(i)}" y="${py(i)+15}" text-anchor="middle" font-family="Anton" font-size="42" fill="${i>r?'#9AA5B8':'#fff'}">${i+1}</text><text x="${px(i)}" y="${i%2?300:py(i)-48}" text-anchor="middle" font-family="Inter" font-weight="700" font-size="28" fill="#5B6472">${i%2?'wenig':'viel'}</text>`).join('')}</svg>
  <div><small>Runde ${r+1} von ${R}, ${k.tal?'Talfahrt':'Bergfahrt'}</small><p class="A xz ${k.tal?'tal':''}">${k.tal?'Möglichst wenig':'Möglichst viel'}</p>${dran(offen(k),d.name)}</div></div>
  <div class="xtab a${P.length}" style="--sp:${R}"><div class="xth"><span></span>${Array.from({length:R},(_,i)=>`<i class="${i==r?'j':''}">${i+1}<small>${i%2?'Tal':'Berg'}</small></i>`).join('')}<b>Summe</b></div>
  ${P.map(s=>`<div class="xtz ${s.vorn?'v':''} ${s.dran?'d':''}"><span class="kw">${E(s.name)}</span>${s.runden.map((z,i)=>`<i class="A ${z<0?'m':''} ${i==r?'j':''}">${z==null?'':minus(z)}</i>`).join('')}<b class="A">${minus(s.wert)}</b></div>`).join('')}</div>`)}

// 5 Bingo: jedes Feld, Abgehaktes gruen, die eine fehlende Zahl mit Rand
function bingo(k,code){
  const P=k.spieler,d=D(k),fast=P.filter(s=>s.fehlt);
  return rahmen(k,code,`<div class="xk a${P.length>3?6:P.length}">${P.map(s=>`<div class="${s.dran?'d':''}"><h2 class="A kw">${E(s.name)}</h2><div>${s.karte.map(z=>`<i class="A ${s.hat.includes(z)?'ja':z===s.fehlt?'f':''}">${z}</i>`).join('')}</div></div>`).join('')}</div>
  <div class="xl">${dran(offen(k),d.name,danach(k))}<hr>${wurf(k.letzter)}${fast.length?`<hr><div class="xf"><b class="A">Fast Bingo</b><p>${fast.length==1?`${E(fast[0].name)} fehlt nur noch die ${fast[0].fehlt}.`:`${E(fast.map(s=>s.name).join(', '))}: nur noch eine Zahl.`}</p></div>`:''}</div>`,'Die erste volle Reihe gewinnt')}

// 6 bis 8: Mannschaften nebeneinander
const band=(t,i,rechts)=>`<div class="xn" style="background:${TF[i]}"><b class="A">${t.name}</b><i>${rechts}</i></div>`,
wer=(k,t)=>dran(t.dran?(t.offen?'Im Wurf':'Jetzt dran'):'Gleich dran',t.reihe[0]||(k.eine?t.name:'Bahn '+t.bahn),t.reihe.slice(1));
function ab21(k,code){
  return rahmen(k,code,k.teams.map((t,i)=>`<section class="${t.dran?'':'wart'}">${band(t,i,`diese Runde <b class="A">${t.ab?'−'+t.ab:'0'}</b>`)}<div class="xi"><div class="xg"><b class="A" style="color:${TF[i]}">${t.zahl}</b><small>noch bis null</small></div>
  <div class="xbal" style="--n:${k.start}">${Array.from({length:k.start},(_,j)=>`<u style="${j<t.zahl?'background:'+TF[i]:''}"></u>`).join('')}</div><div class="x2">${wer(k,t)}${wurf(t.letzter)}</div></div></section>`).join('')+(k.ansage?`<div class="xmi"><span>${E(k.ansage)}</span></div>`:''),'Runde '+k.runde)}

function sechstage(k,code){
  const T=k.teams,N=k.tage,d=T.find(t=>t.dran)||T[0];
  return rahmen(k,code,`<div class="xo">${dran(d.offen?'Im Wurf':'Jetzt dran',d.reihe[0]||d.name,d.reihe.slice(1),d.reihe[0]?d.name:'')}${wurf(d.letzter)}<div class="xta">${Array.from({length:N},(_,i)=>`<i class="A ${i<k.tag?'f':i==k.tag?'j':''}">${i+1}</i>`).join('')}<small>Jeder wirft am Tag zweimal. Das beste Team des Tages bekommt ${k.extra} Punkte dazu.</small></div></div>
  <div class="xtab a${T.length}" style="--sp:${N}"><div class="xth"><span></span>${Array.from({length:N},(_,i)=>`<i class="${i==k.tag?'j':''}">Tag ${i+1}</i>`).join('')}<b>Summe</b></div>
  ${T.map((t,i)=>`<div class="xtz ${t.dran?'d':''}"><span><u style="background:${TF[i]}"></u>${E(t.name)}</span>${t.tage.map((z,j)=>`<i class="A ${j==k.tag?'j':''} ${t.tagsieg.includes(j)?'ts':''}">${z??''}${t.tagsieg.includes(j)?`<em>+${k.extra}</em>`:''}</i>`).join('')}<b class="A">${t.zahl}</b></div>`).join('')}</div>`,`Tag ${k.tag+1} von ${N}`)}

function vierziffern(k,code){
  return rahmen(k,code,k.teams.map((t,i)=>`<section class="${t.dran?'':'wart'}">${band(t,i,`Zahlen <b class="A">${t.zahl}${t.zahl>=k.anzahl&&!t.hat.includes(k.pflicht)?', ohne '+k.pflicht:' von '+k.anzahl}</b>`)}<div class="xi"><div class="xzg">${[1,2,3,4,5,6,7,8,9].map(z=>`<i class="A ${t.hat.includes(z)?'h':''} ${z===t.weg?'w':''}" style="${t.hat.includes(z)?`background:${TF[i]};${z===t.neu?'box-shadow:0 0 0 8px #FFC531':''}`:''}">${z}${z==k.pflicht?'<em>Pflicht</em>':''}</i>`).join('')}</div>
  <div class="x1">${wer(k,t)}<hr>${wurf(t.letzter)}</div></div></section>`).join(''),`Vier Zahlen, die ${k.pflicht} muss dabei sein`)}

// 9 Knast, 10 Hausnummer abraeumen: vorbereitet, erst waehlbar, wenn das Abraeumen gelesen wird
function knast(k,code){
  const P=k.spieler,d=D(k),z=[0,1,2].map(i=>k.zug[i]===undefined?(i==k.zug.length?'?':''):k.zug[i]??'?');
  return rahmen(k,code,`<div class="xze"><div class="xgi">${'<u></u>'.repeat(9)}</div><small>In der Zelle${k.teams[0].offen?', im Wurf':''}</small><h1 class="A kw">${E(d.name)}</h1><div class="xg"><b class="A">${d.wert}</b><span>Tage<br>noch</span></div>
  ${d.genau?`<p class="xq">Nur ein Wurf, und er muss genau ${d.wert} sein.</p>`:`<div class="x3">${z.map((x,i)=>`<div class="${x==='?'?'o':''}"><small>${i+1}. Wurf</small><b class="A">${x}</b></div>`).join('')}</div>`}</div>
  <div class="xl"><h2 class="A">Wer sitzt noch wie lange</h2>${P.map(s=>`<div class="xkz ${s.dran?'d':''} ${s.wert?'':'frei'}"><span class="kw">${E(s.name)}</span><div><u style="width:${(k.tage-s.wert)/k.tage*100}%"></u></div><b class="A">${s.wert||'frei'}</b>${s.genau?`<em>braucht genau ${s.wert}</em>`:''}</div>`).join('')}</div>`,`Jeder sitzt ${k.tage} Tage ab`)}
function hausnummer(k,code){
  const P=k.spieler,d=D(k),R=P.map((s,i)=>i).filter(i=>P[i].wert!=null).sort((a,b)=>P[b].wert-P[a].wert),z=[0,1,2].map(i=>d.ziffern[i]??(i==d.ziffern.length?'?':''));
  return rahmen(k,code,`<div class="xhw"><svg viewBox="0 0 980 930"><path d="M490 24L960 330H20z" fill="#FF6A13"/><path d="M90 330H890V930H90z" fill="#fff"/><path d="M700 90h90v132l-90-58z" fill="#0A1F44"/></svg>
  <div class="xhj"><small>${offen(k)}</small><h1 class="A kw">${E(d.name)}</h1></div><div class="xsch">${z.map((x,i)=>`<div class="${x==='?'?'o':''}"><b class="A">${x}</b><small>${i+1}. Wurf</small></div>`).join('')}</div><p>Erster Wurf Hunderter, zweiter Zehner, dritter Einer.</p></div>
  <div class="xl"><h2 class="A">Rangliste</h2>${R.map((i,n)=>`<div class="xhz ${n?'':'v'}"><i class="A">${n+1}</i><span class="kw">${E(P[i].name)}</span><b class="A">${P[i].wert}</b></div>`).join('')}${danach(k).length?`<div class="xhz nn"><span>Danach: ${E(danach(k).join(', '))}</span></div>`:''}</div>`,'Drei Würfe auf dasselbe Bild')}

// Was man im kleinen Bild zum Werfen wissen muss: das eigene Feld, die Aufgabe der Runde, die gesammelten Zahlen
const NOETIG={bingo:k=>`<div class="xkk">${D(k).karte.map(z=>`<i class="A ${D(k).hat.includes(z)?'ja':''}">${z}</i>`).join('')}</div>`,
bergtal:k=>`<p class="xka ${k.tal?'tal':''}">Runde ${k.runde+1} von ${k.runden}: möglichst ${k.tal?'wenig':'viel'}</p>`,
totenkiste:k=>`<p class="xka">${k.vor==null?'Der erste Wurf gibt vor':'Zu schlagen: '+k.vor}</p>`,
vierziffern:k=>k.teams.map((t,i)=>`<p class="xka" style="color:${TF[i]}">${t.hat.length?[...t.hat].sort().join(' · '):'noch keine Zahl'}</p>`).join('')};
// Kleines Bild fuer alle Spiele: links die Zahlen, rechts wer dran ist und der letzte Wurf
function klein(k){
  const g=sieger(k),L=g.L;
  if(k.ende)return`<div class="sg x10 xks" style="background:${g.farbe}"><b class="A kw">${E(g.text)}</b><span>${L.map(z=>`${E(z.name)} ${z.zahl==null?'–':minus(z.zahl)}`).join(' · ')}</span></div>`;
  const d=L.find(z=>z.dran)||L[0],t=k.teams.find(t=>t.dran)||k.teams[0],l=einzeln(k)?k.letzter:t.letzter,h=hinweis(k);
  return`<div class="x10 xkl"><div class="xkz a${L.length>4?8:L.length}">${L.map(z=>`<div class="${z.dran?'d':''} ${z.aus?'aus':''}"><u style="background:${z.farbe}"></u><span class="kw">${E(z.name)}</span><b class="A">${z.zahl==null?'–':minus(z.zahl)}</b></div>`).join('')}<small>${EINHEIT[k.spiel]}</small></div>
  <div class="xkr"><small>${t.offen?'Im Wurf':'Jetzt dran'}</small><h1 class="A kw">${E(einzeln(k)?d.name:d.wer||d.name)}</h1>${NOETIG[k.spiel]?NOETIG[k.spiel](k):''}${l?`<div class="xkw"><b class="A">${l.k??'?'}</b><p>${E(l.text||'Letzter Wurf')}</p></div>`:'<p>Noch kein Wurf</p>'}${h?`<p><mark>${h}</mark></p>`:''}</div></div>`}

const BILD={maedn,fuchsjagd,totenkiste,bergtal,bingo,'21ab':ab21,sechstage,vierziffern,knast,hausnummer};
for(const s in BILD)SPIELBILD[s]=[NAME[s],BILD[s],klein];
})();
