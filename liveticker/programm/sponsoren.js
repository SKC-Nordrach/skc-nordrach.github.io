// „Danke an unsere Sponsoren“ im Stream, siehe sponsoren.py. Gleicher Aufbau wie werbung.js: baue() legt die Teile an, male() setzt sie zur Sekunde t von d.
document.head.insertAdjacentHTML('beforeend',`<style>
.sp{position:absolute;inset:0;overflow:hidden;background:radial-gradient(circle at 50% 30%,#1d4185 0,#0A1F44 62%);font-family:Inter,"Segoe UI",sans-serif;color:#fff;text-align:center}
.sp .or{position:absolute;top:0;bottom:0;width:420px;background:#FF6A13;transform:skewX(-14deg)}
.sp .we2{position:absolute;right:44px;top:34px;font-size:30px;font-weight:600;color:#DCE4F2}
.sp header{position:absolute;left:0;right:0;top:64px}.sp header img{height:150px;display:block;margin:0 auto 14px}
.sp h1{margin:0;font-family:Anton,Impact,sans-serif;font-weight:400;font-size:92px;line-height:1.2;text-transform:uppercase;white-space:nowrap}
.sp main{position:absolute;left:0;right:0;top:390px;bottom:60px;display:flex;flex-wrap:wrap;gap:30px;align-content:center;justify-content:center;margin:auto}
.sp main div{background:#fff;border-radius:18px;color:#0A1F44;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:22px 30px;overflow:hidden}
.sp main img{position:static;width:100%;height:100%;object-fit:contain;border-radius:0}.sp main b{font-size:46px;font-weight:800;line-height:1.15;white-space:normal;overflow-wrap:anywhere}</style>`);
WERBUNG.sponsoren=(()=>{const weich=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};return{
  baue(o,alter,d){
    const F=d.firmen,n=F.length,sp=n<4?n:n==4?2:n<7?3:n<9?4:n==9?3:4,z=Math.ceil(n/sp),b=Math.min(n==1?900:620,(1760-30*(sp-1))/sp),h=Math.min(n==1?420:290,(620-30*(z-1))/z);
    o.innerHTML=`<div class="sp"><header><img src="/bilder/nordrach.png" alt=""><h1>Danke an unsere Sponsoren</h1></header><main style="width:${sp*b+(sp-1)*30+2}px;bottom:${z>1?60:150}px">${F.map(f=>`<div style="width:${b}px;height:${h}px">${f.logo?`<img src="/sponsoren/${E(f.id)}.png" alt="">`:`<b>${E(f.name)}</b>`}</div>`).join('')}</main><div class="we2">Werbung</div><div class="or"></div></div>`;
    o.querySelectorAll('main img').forEach((i,k)=>i.onerror=()=>{const s=document.createElement('b');s.textContent=F.filter(f=>f.logo)[k].name;i.replaceWith(s)});
    o.querySelectorAll('main b').forEach(e=>{let f=46;while((e.scrollWidth>e.parentNode.clientWidth-60||e.offsetHeight>h-36)&&f>20)e.style.fontSize=(f-=2)+'px'})},
  male(o,t,d){
    // Ein oranger Balken zieht das Bild auf und am Ende wieder zu, wie bei „Wir suchen Mitglieder“
    const e=o.firstChild,u=weich(t/.7),r=weich((t-d+.7)/.7),b=e.querySelector('.or'),X=-500+(r>0?r:u)*2960,a=X+345,c=X+75;
    e.style.clipPath=r>0?`polygon(${c-200}px 0,2400px 0,2400px 1080px,${c-470}px 1080px)`:u<1?`polygon(-400px 0,${a+200}px 0,${c+200}px 1080px,-400px 1080px)`:'none';
    b.style.left=X+'px';b.style.visibility=u<1||r>0?'visible':'hidden';
    const auf=(y,v)=>{const k=sanft((t-v)/.45);y.style.opacity=k;y.style.transform=`translateY(${34*(1-k)}px)`};
    auf(e.querySelector('header'),.55);e.querySelectorAll('main div').forEach((y,i)=>auf(y,.9+i*.07))}}})();
