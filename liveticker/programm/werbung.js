// „Wir suchen Mitglieder“ im Stream, siehe werbung.py. baue() legt die Teile an, male() setzt sie zur Sekunde t von d.
// Die Kegel sind ein fertiges Video (bilder/neunter_kegel.webm), die Schrift liegt darueber. Fehlt das Video, bleibt der blaue Grund.
const WERBUNG=(()=>{
const QR='<div class="qr"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 35 35" shape-rendering="crispEdges"><path fill="#FFFFFF" d="M0 0h35v35H0z"/><path stroke="#0A1F44" d="M3 3.5h7m2 0h4m2 0h2m2 0h2m1 0h7M3 4.5h1m5 0h1m3 0h1m1 0h1m7 0h1m1 0h1m5 0h1M3 5.5h1m1 0h3m1 0h1m1 0h4m2 0h1m1 0h1m1 0h1m3 0h1m1 0h3m1 0h1M3 6.5h1m1 0h3m1 0h1m1 0h1m3 0h1m3 0h2m1 0h1m2 0h1m1 0h3m1 0h1M3 7.5h1m1 0h3m1 0h1m1 0h1m4 0h3m1 0h4m1 0h1m1 0h3m1 0h1M3 8.5h1m5 0h1m1 0h2m1 0h6m1 0h1m1 0h1m1 0h1m5 0h1M3 9.5h7m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h7M11 10.5h2m2 0h2m1 0h1m2 0h3M3 11.5h1m1 0h5m2 0h2m3 0h2m1 0h1m4 0h5M3 12.5h2m1 0h2m2 0h2m2 0h2m2 0h2m2 0h6m3 0h1M4 13.5h1m4 0h1m5 0h1m9 0h1M4 14.5h3m4 0h4m2 0h1m1 0h1m2 0h2m1 0h2m1 0h1m1 0h1M3 15.5h2m1 0h1m2 0h1m2 0h2m1 0h1m3 0h2m1 0h1m5 0h2M3 16.5h1m2 0h3m2 0h4m1 0h3m2 0h2m2 0h3m3 0h1M4 17.5h1m3 0h2m1 0h2m1 0h1m1 0h6m2 0h1m1 0h1m1 0h2M3 18.5h2m1 0h3m3 0h5m1 0h1m2 0h1m2 0h2m1 0h1m2 0h1M8 19.5h3m1 0h2m3 0h2m1 0h3m5 0h2M3 20.5h1m2 0h3m1 0h1m1 0h1m2 0h1m2 0h10m1 0h1m1 0h1M3 21.5h1m3 0h1m1 0h2m2 0h2m5 0h1m2 0h1m2 0h1m2 0h1M3 22.5h1m8 0h2m1 0h1m1 0h1m1 0h1m1 0h2m1 0h1m5 0h1M3 23.5h1m1 0h1m1 0h1m1 0h2m2 0h2m4 0h2m2 0h5m1 0h3M11 24.5h1m2 0h1m1 0h3m1 0h2m1 0h1m3 0h5M3 25.5h7m2 0h2m2 0h4m1 0h3m1 0h1m1 0h3M3 26.5h1m5 0h1m1 0h1m2 0h3m1 0h1m3 0h2m3 0h1M3 27.5h1m1 0h3m1 0h1m1 0h5m1 0h2m1 0h1m2 0h5m1 0h1m1 0h1M3 28.5h1m1 0h3m1 0h1m1 0h2m1 0h1m3 0h5m5 0h2M3 29.5h1m1 0h3m1 0h1m1 0h1m4 0h1m3 0h1m4 0h6M3 30.5h1m5 0h1m2 0h1m1 0h2m3 0h1m3 0h2m1 0h1m1 0h1m1 0h1M3 31.5h7m1 0h1m2 0h1m1 0h1m4 0h2m1 0h2m1 0h3"/></svg></div>',kl=x=>Math.max(0,Math.min(1,x)),sanft=x=>1-(1-kl(x))**3,weich=x=>{x=kl(x);return x*x*(3-2*x)};
document.head.insertAdjacentHTML('beforeend',`<style>
.we{position:absolute;inset:0;overflow:hidden;background:radial-gradient(circle at 71% 40%,#1d4185 0,#0A1F44 62%);font-family:Inter,"Segoe UI",sans-serif}.we>*,.wl>*{position:absolute}.we video{left:0;top:0;width:1920px;height:1080px}
.we h1,.wl h2{margin:0;font-family:Anton,Impact,sans-serif;font-weight:400;text-transform:uppercase;white-space:nowrap}.we .l{left:110px}.we .or,.wl .or{top:0;bottom:0;width:420px;background:#FF6A13;transform:skewX(-14deg)}
.we .qr,.wl .qr{border-radius:16px;overflow:hidden;background:#fff}.we .qr svg,.wl .qr svg{display:block;width:100%;height:100%}
.w1{top:250px;font-size:140px;line-height:1.16}.w2{top:560px;font-size:300px;line-height:1.16;color:#FF6A13}.w3{top:150px;font-size:126px;line-height:1.16}.w4{top:478px;font-size:44px;font-weight:700;line-height:1.36}.w4 span{font-weight:500;color:#DCE4F2}
.w5{top:740px;display:flex;align-items:center;gap:34px;font-size:36px;font-weight:600}.w5 .qr{width:200px;height:200px}.w6{bottom:62px;font-size:32px;font-weight:600;color:#DCE4F2}
.wl{position:absolute;left:160px;bottom:56px;width:1600px;height:230px;overflow:hidden;background:#0A1F44;font-family:Inter,"Segoe UI",sans-serif}.wl .k{left:36px;top:25px;width:270px;height:180px}.wl .tx{left:400px;top:0;height:230px;display:flex;flex-direction:column;justify-content:center}
.wl h2{font-size:92px;line-height:1.16}.wl p{margin:0;font-size:38px;font-weight:600}.wl .qr{right:22px;top:20px;width:190px;height:190px;border-radius:12px}</style>`);
function zeige(e,t,von,weg=40,bis=99){const u=sanft((t-von)/.5);e.style.opacity=Math.min(u,1-sanft((t-bis)/.35));e.style.transform=`translateX(${-weg*(1-u)}px)`}
let film;   // schon beim Oeffnen der Quelle laden, damit es beim ersten Mal nicht stockt
if(location.pathname=='/obs-momente')fetch('/bilder/neunter_kegel.webm').then(r=>r.ok?r.blob():null).then(b=>{if(b)film=URL.createObjectURL(b)}).catch(()=>{});
// Der vordere Kegel (1) steht unten wie auf der Tafel und fehlt
const KE={1:[0,4],2:[-1,3],3:[1,3],4:[-2,2],5:[0,2],6:[2,2],7:[-1,1],8:[1,1],9:[0,0]},REIHE=[9,7,8,4,5,6,2,3];
return{
pause:{
  baue(o,alter){
    o.innerHTML=`<div class="we"><h1 class="l w1">Einer<br>fehlt noch.</h1><h1 class="l w2">Du.</h1><h1 class="l w3">Wir suchen<br>Mitglieder</h1><div class="l w4">Dienstag ab 17 Uhr einfach mitwerfen<br><span>Ohne Anmeldung, im Kegelstüble Nordrach</span></div><div class="l w5">${QR}<div>skcnordrach.github.io</div></div><div class="l w6">Kurze Pause, das Spiel geht gleich weiter</div><div class="or"></div></div>`;
    if(film){const v=document.createElement('video');v.muted=true;v.playsInline=true;v.src=film;v.currentTime=alter;o.firstChild.prepend(v);v.play().catch(()=>v.remove())}},
  male(o,t,d){
    // Ein oranger Balken zieht das Bild auf und am Ende wieder zu
    const e=o.firstChild,q=s=>e.querySelector(s),u=weich(t/.7),r=weich((t-d+.7)/.7),b=q('.or'),X=-500+(r>0?r:u)*2960,a=X+345,c=X+75;
    e.style.clipPath=r>0?`polygon(${c-200}px 0,2400px 0,2400px 1080px,${c-470}px 1080px)`:u<1?`polygon(-400px 0,${a+200}px 0,${c+200}px 1080px,-400px 1080px)`:'none';
    b.style.left=X+'px';b.style.visibility=u<1||r>0?'visible':'hidden';
    zeige(q('.w1'),t,2.9,40,7.6);zeige(q('.w2'),t,5.45,40,7.6);zeige(q('.w3'),t,8);zeige(q('.w4'),t,8.35);zeige(q('.w5'),t,8.7);zeige(q('.w6'),t,8.9,0)}},
stoerung:{
  baue(o){o.innerHTML=`<div class="wl"><div class="or"></div><svg class="k" viewBox="-60 -10 120 80"></svg><div class="tx"><h2>Einer fehlt noch.</h2></div><div class="tx"><h2>Wir suchen Mitglieder</h2><p>Dienstag ab 17 Uhr einfach mitwerfen</p></div>${QR}</div>`},
  male(o,t,d){
    const e=o.firstChild,b=e.querySelector('.or'),tx=e.querySelectorAll('.tx'),voll=sanft((t-5)/.4);
    e.style.clipPath=`inset(0 ${(1-weich(t/.6))*100}% 0 ${weich((t-d+.55)/.55)*100}% round 20px)`;b.style.left='-40px';b.style.width=1900-1540*weich((t-.35)/.6)+'px';
    e.querySelector('.k').innerHTML=Object.entries(KE).map(([k,[x,y]])=>{
      const i=REIHE.indexOf(+k),f=kl((t-.8-i*.13)/.15),m=`cx="${x*24}" cy="${y*15}"`;
      return i<0?`<circle ${m} r="7.5" fill="#0A1F44" fill-opacity="${voll}" stroke="#0A1F44" stroke-width="2.4" stroke-dasharray="${voll?'none':'4 2.7'}" opacity="${Math.max(voll,t>1.9?.675+.325*Math.cos((t-1.9)*4.5):0)}"/>`:`<circle ${m} r="${7.5*(.6+.4*sanft(f))}" fill="#fff" opacity="${f}"/>`}).join('');
    zeige(tx[0],t,1.9,40,4.7);zeige(tx[1],t,5);zeige(e.querySelector('.qr'),t,5.3,0)}}}})();
