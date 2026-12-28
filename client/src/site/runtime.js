/* Everything that moves or reacts. Pages arrive as finished HTML (scripts/generate-pages.mjs); this file attaches to them. */
import './style.css';
import {gsap} from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {SplitText} from 'gsap/SplitText';
import Lenis from 'lenis';
import {e,S,WA,SV,JS,QZ,auditForm,boardH,quizQ,money,unit,calcVals,billVals} from './shared.js';
import {BILL} from './bill.js';
import {loadMarketingAnalytics} from '../lib/analytics.ts';

const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const RM=matchMedia('(prefers-reduced-motion: reduce)'),G=gsap,ok=()=>!RM.matches,T0=Date.now();
/* The website editor (/cms) opens pages with ?cmsEdit so text can be selected. Nothing moves in that mode. */
const EDIT=new URLSearchParams(location.search).has('cmsEdit');
let PD=JSON.parse(document.getElementById('pd').textContent);
G.registerPlugin(ScrollTrigger,SplitText);
/* Conversion events for GA4. Never put names, emails or phone numbers in here. */
const track=(event,d={})=>window.gtag?.('event',event,d);

/* ---------- ribbon background: flowing bands drawn on canvas ---------- */
const PAL=['#6e56cf','#3e63dd','#7ce2fe','#f76b15','#e93d82','#ffc53d'];let RBL=[];
const rio=new IntersectionObserver(en=>en.forEach(x=>{if(x.target._r)x.target._r.on=x.isIntersecting}));
function drawR(r,t){const c=r.c,w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;const d=Math.min(devicePixelRatio||1,1.5);
if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
const x=r.x;x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);const mt=r.hero&&document.getElementById('mount'),cy=mt?mt.offsetTop+Math.min(mt.offsetHeight*.4,170):h*r.cy,A=Math.min(h*.15,130)*r.amp,T=Math.min(h*.2,150)*r.amp;
x.globalCompositeOperation=r.dark?'lighter':'source-over';
for(let i=0;i<4;i++){const g=x.createLinearGradient(0,0,w,0);for(let s=0;s<=4;s++)g.addColorStop(s/4,PAL[(i*2+s)%PAL.length]);
const top=[],bot=[];for(let px=-20;px<=w+20;px+=8){const u=px/Math.max(w,900);const yc=cy+(i-1.5)*T*.42+A*Math.sin(u*3.1+t*.32+i*1.7)+A*.4*Math.sin(u*7.3-t*.21+i*.9);const th=T*(.12+.88*Math.abs(Math.sin(u*2.3+t*.17+i*2.1)));top.push([px,yc-th/2]);bot.push([px,yc+th/2])}
x.beginPath();top.forEach((p,k)=>k?x.lineTo(p[0],p[1]):x.moveTo(p[0],p[1]));for(let k=bot.length-1;k>=0;k--)x.lineTo(bot[k][0],bot[k][1]);x.closePath();
x.globalAlpha=r.dark?.5:.86;x.fillStyle=g;x.fill();
x.beginPath();top.forEach((p,k)=>k?x.lineTo(p[0],p[1]):x.moveTo(p[0],p[1]));x.globalAlpha=r.dark?.5:.75;x.strokeStyle='#fff';x.lineWidth=1.4;x.stroke()}
x.globalAlpha=1}
function ribbons(){RBL.forEach(r=>rio.unobserve(r.c));RBL=$$('.aur canvas').map((c,n)=>{const a=c.parentElement,cl=a.classList,r={c,x:c.getContext('2d'),on:true,hero:cl.contains('hero'),dark:!!a.closest('.dark'),ph:n*2.3,
cy:cl.contains('hero')?.8:cl.contains('top')?.86:a.closest('.ctab')||cl.contains('dim')?.9:.6,amp:cl.contains('hero')?.72:cl.contains('top')?.42:.75};c._r=r;rio.observe(c);return r});
RBL.forEach(r=>drawR(r,r.ph))}
(function loop(ms){if(!RM.matches)RBL.forEach(r=>r.on&&drawR(r,ms/1000+r.ph));requestAnimationFrame(loop)})(0);
addEventListener('resize',()=>RBL.forEach(r=>drawR(r,performance.now()/1000+r.ph)));

/* ---------- booking card ---------- */
const ET='America/New_York';
function parts(tz){const o={};new Intl.DateTimeFormat('en-US',{timeZone:tz,weekday:'short',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit',hour12:false}).formatToParts(new Date()).forEach(p=>o[p.type]=p.value);o.hour=+o.hour%24;return o}
function days(){const p=parts(ET),out=[];let d=new Date(Date.UTC(+p.year,+p.month-1,+p.day));while(out.length<10){d=new Date(d.getTime()+864e5);const w=d.getUTCDay();if(w&&w<6)out.push(d)}return out}
const iso=d=>d.toISOString().slice(0,10),fmtD=(d,o)=>d.toLocaleDateString('en-US',Object.assign({timeZone:'UTC'},o));
const board=$('#board');
const book=()=>PD.booking;
function draw(){board.innerHTML=boardH(days().map(d=>({iso:iso(d),wd:fmtD(d,{weekday:'short'}),n:d.getUTCDate(),mo:fmtD(d,{month:'short'})})),book())}
/* The calendar opens over the page. If it cannot load, the plain link opens in a new tab instead. */
let cal=null;
const loadCal=()=>cal||(cal=new Promise((yes,no)=>{const l=document.createElement('link');l.rel='stylesheet';l.href='https://assets.calendly.com/assets/external/widget.css';document.head.append(l);const s=document.createElement('script');s.src='https://assets.calendly.com/assets/external/widget.js';s.onload=()=>window.Calendly?yes():no();s.onerror=no;document.head.append(s)}).catch(x=>{cal=null;throw x}));
document.addEventListener('click',ev=>{const a=ev.target.closest('[data-book]');if(!a||EDIT||ev.ctrlKey||ev.metaKey||ev.shiftKey)return;const day=a.dataset.book;track('booking_open',{page:cur,service:S.bk.svc||'none'});
if(!book().startsWith('https://calendly.com/'))return;ev.preventDefault();const u=new URL(book());if(day){u.searchParams.set('month',day.slice(0,7));u.searchParams.set('date',day)}u.searchParams.set('hide_gdpr_banner','1');
const q=S.a,prefill={name:[q.first,q.last].filter(Boolean).join(' '),email:q.email};
loadCal().then(()=>{if(sheet.open)sheet.close();window.Calendly.initPopupWidget({url:u.href,prefill})}).catch(()=>{location.href=u.href})});
addEventListener('message',ev=>{if(ev.origin==='https://calendly.com'&&ev.data&&ev.data.event==='calendly.event_scheduled')track('call_booked',{service:S.bk.svc||'none'})});

/* ---------- interactions ---------- */
const main=$('#main'),links=$('#links'),menu=$('#menu'),nav=$('#nav'),sheet=$('#sheet');
const fill=el=>el.style.setProperty('--v',(el.value-el.min)/(el.max-el.min)*100+'%');
let ji=0,jt=null,jio=null,cur=main.dataset.page,ctx=null,lenis=null;
function setJ(i,anim){const seg=$('#seg');if(!seg)return;ji=i;const bs=$$('button',seg);bs.forEach((b,k)=>b.setAttribute('aria-selected',k===i));const b=bs[i],th=$('i',seg);th.style.left=b.offsetLeft+'px';th.style.width=b.offsetWidth-28+'px';
if(seg.scrollWidth>seg.clientWidth)seg.scrollTo({left:b.offsetLeft-16,behavior:anim&&ok()?'smooth':'auto'});
$('#jn').textContent=i+1;$('#js').textContent=JS[i][2];$('#jt').textContent=JS[i][0];$('#jd').textContent=JS[i][1];$('#jlog').innerHTML=JS.slice(0,i+1).map(s=>`<li>${s[3]}</li>`).join('');
if(anim&&ok()){G.fromTo('#jt,#jd',{y:24,opacity:0},{y:0,opacity:1,duration:.6,stagger:.06,ease:'power3.out',overwrite:true});G.from('#jlog li:last-child',{x:-14,opacity:0,duration:.5,ease:'power3.out'})}}
function est(){const a=$('#e-a');if(!a)return;const h=$('#e-h'),w=a.value*h.value*PD.rate;[a,h].forEach(fill);$('#e-ao').textContent=a.value;$('#e-ho').textContent=h.value;$('#e-w').textContent=money(w);$('#e-m').textContent=money(w*52/12)}
function calc(){if(!$('#calc'))return;const o=PD.calc,v=o.calc.map((x,i)=>{const el=$('#k'+i),n=+el.value;fill(el);$('#k'+i+'o').textContent=unit(x,n);return n}),[t,s1,s2]=calcVals(o,v,PD.rate);$('#c-main').textContent=t;$('#c-main').style.setProperty('font-size',t.length>8?'clamp(2.75rem,6.6vw,7rem)':'','important');$('#c-s1').textContent=s1;$('#c-s2').textContent=s2}
function vtick(){const b=$('#vcalc');if(!b)return;const q=+$('#vq').value,mi=$('#vm'),m=mi?+mi.value:1,v=billVals(BILL[b.dataset.bill](q,m),PD.rate);$('#vqo').textContent=q;if(mi)$('#vmo').textContent=m;$$('input',b).forEach(fill);['a','h','w'].forEach((k,i)=>$('#v-'+k).textContent=v[i])}
/* quick check of how leads are handled */
let QA=[];
function quiz(anim){const b=$('#quiz');if(!b)return;const i=QA.length;
if(i<QZ.length)b.innerHTML=quizQ(i);
else{const sc=QA.reduce((s,k,n)=>s+QZ[n].a[k][1],0),fx=QZ.map((q,n)=>[25-q.a[QA[n]][1],q]).filter(x=>x[0]>0).sort((a,b)=>b[0]-a[0]).slice(0,3).map(x=>x[1]);if(fx[0])S.a.need=fx[0].n;track('lead_check_done',{score:sc});
b.innerHTML=`<div class="qr"><div><p class="mut">Your lead handling score</p><div class="tot">${sc}</div><p class="mut">out of 100. A quick guide from your answers, not a measurement.</p></div><div><h3>${fx.length?'Fix '+(fx.length>1?'these':'this')+' first':'You are in great shape'}</h3>${fx.length?`<ol class="qf">${fx.map(x=>`<li><a href="/${x.s}"><b>${x.t}</b><span>${x.d}</span></a></li>`).join('')}</ol>`:'<p class="mut" style="margin-top:1rem">The next win is more leads coming in. The audit shows where you stand on Google Maps.</p>'}<div class="acts"><button class="btn" data-open="audit">Check it with a free audit</button><button class="btn sec2" data-qr>Start again</button></div></div></div>`}
if(anim&&ok())G.from(b.firstChild.querySelectorAll('h3,.qa button,.tot,.qf li,.acts'),{y:18,opacity:0,duration:.5,stagger:.05,ease:'power3.out',clearProps:'all'})}
const formStep=(f,n)=>{f.dataset.step=n;$$('[data-s]',f).forEach(x=>x.hidden=x.dataset.s!=n);$('.stp',f).textContent=n===1?'Step 1 of 2: your business':'Step 2 of 2: where to send it';$('.nxt',f).textContent=n===1?'Next':'Get my free audit';$('.bak',f).hidden=n===1;const s=$(`[data-s="${n}"]`,f);if(ok())G.from(s.children,{x:n===1?-24:24,opacity:0,duration:.45,stagger:.04,ease:'power3.out',clearProps:'all'});const i=n===2&&$('input',s);if(i)i.focus({preventScroll:true})};
/* shown only once HubSpot has accepted the request */
const doneH=()=>`<div class="aform dn"><h3 style="font-size:clamp(1.75rem,2.8vw,2.5rem)">Got it${S.a.first?', '+e(S.a.first):''}. Want to pick the time we go through it?</h3><p style="color:#565D74;margin:1rem 0 1.5rem;max-width:46ch">Someone from our team will call you to set up your free audit. If you would rather choose the time yourself, pick one now.</p><div class="bft"><button class="btn" data-open="call">Pick a time</button><a class="btn sec2" href="${WA}">Message us instead</a></div></div>`;
function tick(){const f=tz=>new Intl.DateTimeFormat('en-US',{timeZone:tz,hour:'numeric',minute:'2-digit'}).format(new Date()).replace(/\s?(AM|PM)/,(_,a)=>'<small>'+a.toLowerCase()+'</small>');if($('#ck-nj')){$('#ck-nj').innerHTML=f(ET);$('#ck-ca').innerHTML=f('Africa/Cairo')}
if($('#opendot')){const p=parts(ET),o=!/Sat|Sun/.test(p.weekday)&&p.hour>=9&&p.hour<18;$('#opendot').classList.toggle('on',o);$('#opentxt').textContent=o?'Phones are open now, until 6:00 pm Eastern':'Phones open weekdays, 9 to 6 Eastern'}}
setInterval(tick,20000);

/* sheet: one place to convert, from any page */
function tab(t){$$('[data-tab]',sheet).forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===t));const b=$('#shb');if(b.contains(board)){document.body.appendChild(board);board.hidden=true}
if(t==='call'){b.innerHTML='';b.appendChild(board);board.hidden=false;draw()}else b.innerHTML=auditForm('s');sheet.scrollTop=0}
function openSheet(t,from='button'){track('cta_open',{type:t,from,page:cur});tab(t);if(!sheet.open)sheet.showModal();pill();if(lenis)lenis.stop();if(ok())G.fromTo(sheet,{xPercent:100},{xPercent:0,duration:.6,ease:'expo.out',clearProps:'transform'})}
function shut(){const d=()=>sheet.close();ok()?G.to(sheet,{xPercent:100,duration:.35,ease:'power3.in',onComplete:()=>{d();G.set(sheet,{clearProps:'transform'})}}):d()}
sheet.addEventListener('close',()=>{if(lenis)lenis.start();document.body.appendChild(board);board.hidden=true;$('#shb').innerHTML='';mountBoard();pill()});
sheet.addEventListener('cancel',ev=>{ev.preventDefault();shut()});
sheet.addEventListener('click',ev=>{if(ev.target===sheet||ev.target.closest('[data-close]'))shut();const t=ev.target.closest('[data-tab]');if(t)tab(t.dataset.tab)});
function mountBoard(){const m=$('#mount');if(m){m.replaceChildren(board);board.hidden=false;draw()}}
document.addEventListener('click',ev=>{if(EDIT)return;const o=ev.target.closest('[data-open]');if(o){ev.preventDefault();if(o.dataset.svc)S.bk.svc=o.dataset.svc;openSheet(o.dataset.open);return}
const T=ev.target,qa=T.closest('[data-qa]');if(qa){if(!QA.length)track('lead_check_start');QA.push(+qa.dataset.qa);quiz(true);return}if(T.closest('[data-qb]')){QA.pop();quiz(true);return}if(T.closest('[data-qr]')){QA=[];quiz(true);return}
const bk=T.closest('.bak');if(bk){formStep(bk.closest('form'),1);return}
const tl=T.closest('a[href^="tel:"],a[href*="wa.me"]');if(tl)track('direct_contact',{to:tl.href.startsWith('tel')?'phone':'whatsapp',page:cur});
const j=ev.target.closest('[data-j]');if(j){clearInterval(jt);setJ(+j.dataset.j,true)}
if(ev.target.closest('[data-replay]')&&ok())G.fromTo('#chat .bub',{opacity:0,y:16},{opacity:1,y:0,duration:.5,stagger:.7,ease:'power3.out'})});
document.addEventListener('input',ev=>{const t=ev.target;if(t.closest('#est'))est();if(t.closest('#calc'))calc();if(t.closest('#vcalc'))vtick();if(t.dataset.k)S.a[t.dataset.k]=t.value;});
document.addEventListener('submit',ev=>{const f=ev.target;if(f.id==='ask'){ev.preventDefault();S.a.web=$('#ask-web').value;openSheet('audit','hero');return}
if(!f.classList.contains('aform'))return;ev.preventDefault();const a=S.a,E={},n=+f.dataset.step;
if(n===1){if(!a.need)E.need='Choose what we should look at.';if(!a.ind)E.ind='Choose your industry.'}
else{if(!a.biz.trim())E.biz='Enter your business name.';if(!/^\S+@\S+\.\S+$/.test(a.email))E.email='Enter your work email so we can send the audit.';if(a.phone.replace(/\D/g,'').length<7)E.phone='Enter a phone number we can test and call you on.'}
$$('[data-e]',f).forEach(x=>x.textContent=E[x.dataset.e]||'');const first=Object.keys(E)[0];if(first){$(`[data-k=${first}]`,f).focus();return}
if(n===1){track('audit_step_1',{need:a.need,industry:a.ind});formStep(f,2);return}
sendAudit(f)});
/* The audit request goes to HubSpot through /api/audit. Nothing the visitor typed is lost if it fails. */
async function sendAudit(f){const a=S.a,b=$('.nxt',f),fail=$('.fail',f);if(b.disabled)return;b.disabled=true;b.textContent='Sending';fail.hidden=true;let res=null;
try{const r=await fetch('/api/audit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...a,company_url:f.elements.company_url.value,ms:Date.now()-T0,page:location.origin+location.pathname,title:document.title,hutk:(document.cookie.match(/(?:^|; )hubspotutk=([^;]+)/)||[])[1]||''})});res=await r.json().catch(()=>null);if(r.ok&&res&&res.ok)res={ok:true}}catch{}
b.disabled=false;b.textContent='Get my free audit';
if(!res||!res.ok){track('audit_error',{reason:res&&res.reason||'network'});if(res&&res.reason==='use_hubspot'){hubspotForm(f);return}
fail.innerHTML=res&&res.reason==='invalid'?'Please check your email address and phone number, then try again.':`That did not go through. Your details are still here, so you can try again, call <a href="${PD.phone[0]}">${PD.phone[1]}</a> or <a href="${WA}">message us on WhatsApp</a>.`;fail.hidden=false;return}
track('audit_request',{need:a.need,industry:a.ind});S.sent=true;pill();const w=document.createElement('div');w.innerHTML=doneH();const d=w.firstChild;f.replaceWith(d);d.scrollIntoView({block:'nearest'});if(ok())G.from(d.children,{y:18,opacity:0,duration:.6,stagger:.06,ease:'power3.out'})}
/* While the HubSpot form still has its captcha on, HubSpot only accepts its own form. Show that one so no lead is lost. */
function hubspotForm(f){const d=document.createElement('div');d.className='aform hsf';d.innerHTML='<h3>One last check</h3><p style="color:#565D74;margin:.75rem 0 1.25rem;max-width:52ch">Please confirm your details below so your request reaches our team.</p><div class="hs-form-frame" data-region="eu1" data-form-id="c6a081d5-44c4-469f-832d-a795a71a6956" data-portal-id="149614201"></div>';
f.replaceWith(d);const s=document.createElement('script');s.src='https://js-eu1.hsforms.net/forms/embed/149614201.js';s.defer=true;d.append(s);d.scrollIntoView({block:'nearest'})}
/* a gentle way back in for anyone who started the form and closed it */
function pill(){const a=S.a;$('#pill').hidden=!!S.sent||S.nopill||sheet.open||!(a.web||a.email||a.biz||a.ind)}
$('#pill').addEventListener('click',ev=>{if(ev.target.closest('[data-px]')){S.nopill=true;pill()}else openSheet('audit','resume')});

/* ---------- motion: GSAP + ScrollTrigger + SplitText + Lenis ---------- */
if(!EDIT&&ok()){lenis=new Lenis({lerp:.11});lenis.on('scroll',ScrollTrigger.update);G.ticker.add(t=>lenis.raf(t*1000));G.ticker.lagSmoothing(0)}
function motion(firstLoad){if(ctx){ctx.revert();ctx=null}if(!ok()||EDIT){document.documentElement.classList.add('go');return}
if(!firstLoad)document.documentElement.classList.add('go');ctx=G.context(()=>{const d=.25;
if(!firstLoad){const s=SplitText.create('.ph h1>span',{type:'lines',mask:'lines',linesClass:'ln',aria:'none'});G.from(s.lines,{yPercent:110,duration:1.2,stagger:.09,delay:d,ease:'expo.out'});
G.from('.ph .kick,.ph .sub,.ph .acts,.ph .ask,.ph .askn,.ph .pills,.lgs,.ph .mock,.ph #mount',{y:28,opacity:0,duration:1,stagger:.07,delay:d+.35,ease:'expo.out'})}
$$('.head h2,.band h2,.ctab h2').forEach(el=>SplitText.create(el,{type:'lines',mask:'lines',linesClass:'ln',aria:'none',autoSplit:true,onSplit:z=>G.from(z.lines,{yPercent:105,duration:1.1,stagger:.09,ease:'expo.out',scrollTrigger:{trigger:el,start:'top 88%',once:true}})}));
const say=$('#say');if(say){const w=SplitText.create(say,{type:'words',aria:'none'});G.fromTo(w.words,{opacity:.22},{opacity:1,stagger:.1,ease:'none',scrollTrigger:{trigger:say,start:'top 78%',end:'bottom 48%',scrub:.4}})}
if(innerWidth>960){const ps=$$('.pan');ps.slice(0,-1).forEach((p,i)=>G.to(p,{scale:.93,ease:'none',scrollTrigger:{trigger:ps[i+1],start:'top bottom',end:'top 84px',scrub:true}}))}
const bk=$('.wk .b');if(bk)G.from(bk,{y:-120,opacity:0,rotate:-7,duration:.9,ease:'back.out(1.5)',scrollTrigger:{trigger:bk,start:'top 72%',once:true}});
$$('[data-n]').forEach(el=>{const o={v:0};G.to(o,{v:+el.dataset.n,duration:1.4,ease:'power3.out',scrollTrigger:{trigger:el,start:'top 92%',once:true},onUpdate:()=>el.textContent=Math.round(o.v)})})},main);ScrollTrigger.refresh()}

document.addEventListener('click',ev=>{const j=ev.target.closest('[data-jump]');if(!j)return;const t=document.getElementById(j.dataset.jump);if(t){const y=t.getBoundingClientRect().top+scrollY-110;lenis?lenis.scrollTo(y):scrollTo(0,y)}});

/* ---------- pages: every page is real HTML; links swap it in behind the sweep ---------- */
const NAVFOR=k=>SERVICE.includes(k)?'services':k==='help-center'?'faq':k,SERVICE=SV.map(s=>s[0]);
const slugOf=p=>p.replace(/^\/|\/$/g,'')||'home';
const OUTSIDE=/^\/(blog|calling-consultation|digital-marketing-consultation|dashboard|cms|login|register|signup|checkout|api|assets|_hcms|hs)(\/|\.|$)/;
function attach(){cur=main.dataset.page;clearInterval(jt);if(jio)jio.disconnect();QA=[];const ask=$('#ask-web');if(ask)ask.value=S.a.web;
const r0=$('#main .aform[data-step]');if(r0){const p=$('input[data-k=email]',r0).id.split('-')[0],w=document.createElement('div');if(S.a.need||S.a.ind||S.a.email||S.a.web){w.innerHTML=auditForm(p);r0.replaceWith(w.firstChild)}}
mountBoard();ribbons();$$('a',links).forEach(a=>a.getAttribute('href')==='/'+NAVFOR(cur)?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));closeMenu();est();calc();vtick();tick();
if($('#journey')){setJ(0);jio=new IntersectionObserver(en=>{if(en[0].isIntersecting){jio.disconnect();if(!ok()){setJ(5);return}jt=setInterval(()=>{ji>=5?clearInterval(jt):setJ(ji+1,true)},2200)}},{threshold:.45});jio.observe($('#journey'))}}
const cache=new Map(),getPage=p=>{if(!cache.has(p))cache.set(p,fetch(p,{headers:{Accept:'text/html'}}).then(r=>{if(!r.ok||r.redirected&&slugOf(new URL(r.url).pathname)!==slugOf(p))throw 0;return r.text()}).then(t=>{const d=new DOMParser().parseFromString(t,'text/html');if(!d.querySelector('#main[data-page]'))throw 0;return d}).catch(x=>{cache.delete(p);throw x}));return cache.get(p)};
function put(d){if(ctx){ctx.revert();ctx=null}document.body.appendChild(board);board.hidden=true;const m=d.querySelector('#main');main.innerHTML=m.innerHTML;main.dataset.page=m.dataset.page;PD=JSON.parse(d.getElementById('pd').textContent);
document.title=d.title;$$('[data-seo]',document.head).forEach(n=>n.remove());d.head.querySelectorAll('[data-seo]').forEach(n=>document.head.append(document.importNode(n,true)));attach()}
const scrollNow=y=>{lenis?lenis.scrollTo(y,{immediate:true,force:true}):scrollTo(0,y)};
let busy=0,path=location.pathname;
async function visit(p,y,hash){const n=++busy,w='#wipe';if(sheet.open)sheet.close();const page=getPage(p);page.catch(()=>{});
const swap=d=>{if(!d){location.reload();return}put(d);const t=hash&&document.getElementById(hash.slice(1));scrollNow(t?t.getBoundingClientRect().top+scrollY-110:y);motion();main.focus({preventScroll:true})};
if(!ok()){const d=await page.catch(()=>null);if(n===busy)swap(d);return}
G.killTweensOf(w);const up=new Promise(z=>G.fromTo(w,{yPercent:101,y:0},{yPercent:0,duration:.5,ease:'power4.inOut',onComplete:z}));const [d]=await Promise.all([page.catch(()=>null),up]);if(n!==busy)return;swap(d);if(d)G.timeline().to(w,{yPercent:-101,duration:.65,ease:'power4.inOut',delay:.08}).set(w,{yPercent:101})}
const inside=a=>{if(!a||a.target&&a.target!=='_self'||a.hasAttribute('download'))return null;const u=new URL(a.href,location.href);return u.origin!==location.origin||OUTSIDE.test(u.pathname)||/\.\w+$/.test(u.pathname)?null:u};
history.scrollRestoration='manual';
document.addEventListener('click',ev=>{if(EDIT||ev.defaultPrevented||ev.button||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;const u=inside(ev.target.closest('a[href]'));if(!u)return;if(u.pathname===location.pathname){if(!u.hash){ev.preventDefault();lenis?lenis.scrollTo(0):scrollTo({top:0});closeMenu()}return}
ev.preventDefault();history.replaceState({y:scrollY},'');history.pushState({y:0},'',u.pathname+u.search+u.hash);path=u.pathname;visit(u.pathname,0,u.hash)});
document.addEventListener('pointerover',ev=>{const u=!EDIT&&inside(ev.target.closest&&ev.target.closest('a[href]'));if(u&&u.pathname!==location.pathname)getPage(u.pathname).catch(()=>{})},{passive:true});
addEventListener('popstate',ev=>{if(location.pathname===path)return;path=location.pathname;visit(path,ev.state&&ev.state.y||0,location.hash)});
addEventListener('pagehide',()=>{try{history.replaceState({y:scrollY},'')}catch{}});
function closeMenu(){links.classList.remove('open');nav.classList.remove('op');menu.setAttribute('aria-expanded',false);menu.textContent='Menu'}
menu.onclick=()=>{if(links.classList.contains('open')){closeMenu();return}links.classList.add('open');nav.classList.add('op');menu.setAttribute('aria-expanded',true);menu.textContent='Close';if(ok())G.from('#links a',{y:24,opacity:0,duration:.6,stagger:.04,ease:'expo.out',clearProps:'all'})};
let ly=0;addEventListener('scroll',()=>{const y=scrollY;nav.classList.toggle('sc',y>30);ly=y;$('#mcta').classList.toggle('up',y>innerHeight*.7)},{passive:true});
addEventListener('resize',()=>setJ(ji));

/* ---------- cookie choices: same rules and storage as before ---------- */
const CK='vs-cookie-consent-v1',gpc=()=>!!navigator.globalPrivacyControl,read=()=>{try{return localStorage.getItem(CK)}catch{return null}};
function consent(settings){let b=$('#consent');if(!b){b=document.createElement('div');b.id='consent';b.className='glass';b.setAttribute('role','dialog');b.setAttribute('aria-label','Cookie choices');document.body.append(b)}
b.innerHTML=`<div><strong>${settings?'Your Privacy Choices':'Your privacy matters'}</strong><p>${gpc()?'Your browser has Global Privacy Control enabled. Advertising and analytics cookies are off.':'Choose whether VictorySync can use optional analytics and advertising cookies. Essential site functions remain available.'}</p></div><div class="ca"><button class="btn sm sec2" data-ck="rejected">Reject non-essential</button>${gpc()?'':'<button class="btn sm sec2" data-ck="accepted">Accept</button>'}</div>`}
document.addEventListener('click',ev=>{if(EDIT)return;if(ev.target.closest('[data-privacy]')){consent(true);$('#consent button').focus();return}const c=ev.target.closest('[data-ck]');if(!c)return;const v=c.dataset.ck;try{localStorage.setItem(CK,v)}catch{}$('#consent').remove();
if(v==='accepted'&&!gpc())loadMarketingAnalytics();else{window.fbq?.('consent','revoke');window.gtag?.('consent','update',{ad_storage:'denied',analytics_storage:'denied'})}});
if(!EDIT){const c=gpc()?'rejected':read();if(c==='accepted')loadMarketingAnalytics();else if(!c)consent(false)}

/* ---------- start ---------- */
attach();
if(EDIT)import('../lib/cms-editor.ts').then(m=>m.startCms());
{const y=history.state&&history.state.y;if(y)scrollNow(y);else if(location.hash){const t=document.getElementById(location.hash.slice(1));if(t)scrollNow(t.getBoundingClientRect().top+scrollY-110)}}
Promise.race([document.fonts?document.fonts.load('500 40px "Mona Sans"').catch(()=>{}):0,new Promise(z=>setTimeout(z,1200))]).then(()=>motion(true));
