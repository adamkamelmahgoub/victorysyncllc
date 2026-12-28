/* Used both when pages are built and in the browser. */
export const e=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* What the visitor has typed. Kept in memory only, and carried between pages. */
export const S={bk:{svc:''},a:{first:'',last:'',email:'',phone:'',biz:'',web:'',ind:'',need:''}};
export const WA='https://wa.me/201070394707';
export const SV=[
['appointment-setting','Appointment setting','Follow up with interested prospects and book qualified conversations.','cal','s3','--orange-8'],
['cold-calling','Cold calling & qualification','Reach the right people with approved scripts and clear qualification criteria.','ph','s3 dark','--sky-8'],
['live-transfers','Live transfers & reactivation','Reconnect with existing leads and hand ready prospects to your team.','rp','s2','--pink-7'],
['inbound-support','Inbound support & answering','Give callers a trained person and a clear next step.','hs','s2','--orange-8'],
['sales-closers','Sales conversations','Support qualified prospects through the sales process you approve.','ms','s2','--violet-8'],
['digital-marketing','Digital marketing','Connect ads, creative, SEO, websites, and landing pages to lead follow-up.','up','s3 vi','--violet-8'],
['ai-automation','AI automation & CRM','Use routing, reminders, and summaries to support the human team.','zp','s3','--pink-7']];
export const JS=[['Campaign','Define the offer, audience, creative, and destination.','Not yet a lead','Campaign live with an approved offer'],
['Inquiry','Capture the lead and route it to the right workflow.','New','Form received and routed to the inbound workflow'],
['Human follow-up','A trained agent calls or responds using your approved playbook.','Contacted','Agent called using the approved script'],
['Qualification','Check fit, timing, and next steps against your criteria.','Qualified','Fit and timing checked against your criteria'],
['Appointment','Book the right conversation and record the handoff.','Booked','Inspection booked, handoff note recorded'],
['Review','Use activity and call feedback to improve the next cycle.','Reviewed','Call reviewed, feedback added to the playbook']];
export const IND=['Plumbing','HVAC','Electrical','Roofing','Other home services','Law firm','Real estate','SaaS','Healthcare','Other'],NEED=['Missed calls and answering','Google Maps and marketing','Following up on leads','Not sure'];
export const opt=(a,v)=>`<option value="">Choose one</option>`+a.map(x=>`<option${x===v?' selected':''}>${x}</option>`).join('');
export const auditForm=(p='p')=>{const a=S.a,f=(k,l,x='',w='w')=>`<div class="fld ${w}"><label for="${p}-${k}">${l}</label><input id="${p}-${k}" data-k="${k}" ${x} value="${e(a[k])}"><span class="err" data-e="${k}"></span></div>`;
return `<form class="aform" data-step="1" novalidate><h3 style="font-size:clamp(1.625rem,2.4vw,2.125rem)">Get your free call & Google Maps audit</h3><p style="color:#565D74;margin:.75rem 0 1.375rem;max-width:52ch">We'll test how your business handles calls and how you show up on Google Maps, then walk you through what we found.</p>
<div class="prg"><i></i></div><p class="stp" aria-live="polite">Step 1 of 2: your business</p>
<div class="fg2" data-s="1"><fieldset class="fld w"><legend>What should we look at? *</legend><div class="opts">${NEED.map(x=>`<label class="op"><input type="radio" name="${p}-need" data-k="need" value="${e(x)}"${a.need===x?' checked':''}><span>${e(x)}</span></label>`).join('')}</div><span class="err" data-e="need"></span></fieldset>
<div class="fld w"><label for="${p}-ind">Industry *</label><select id="${p}-ind" data-k="ind">${opt(IND,a.ind)}</select><span class="err" data-e="ind"></span></div>${f('web','Website or Google Maps link (optional)','placeholder="smithplumbing.com"')}</div>
<div class="fg2" data-s="2" hidden>${f('first','First name (optional)','autocomplete="given-name"','')}${f('last','Last name (optional)','autocomplete="family-name"','')}${f('biz','Business name *','autocomplete="organization"')}${f('email','Work email *','type="email" autocomplete="email" placeholder="john@smithplumbing.com"')}${f('phone','Phone *','type="tel" autocomplete="tel" placeholder="+1"')}<p class="why">We call this number to test how calls are handled, then to go over your results. We do not sell it.</p></div>
<div class="hp" aria-hidden="true"><label>Leave this empty<input name="company_url" tabindex="-1" autocomplete="off"></label></div><p class="fail" role="alert" hidden></p><div class="bft"><button class="btn nxt">Next</button><button type="button" class="btn sec2 bak" hidden>Back</button><small>Free. Takes about 60 seconds.</small></div></form>`};
export const HC={kind:'missed',calc:[['Missed calls per week',1,60,1,8,''],['Callers who would have booked (%)',5,90,5,40,'%'],['Average job value',50,10000,50,450,'$']],out:['Revenue walking out the door','/ month','lost jobs a month','a year','An estimate from the numbers you enter. The starting values are only examples.']};
export const QZ=[
{q:'A new lead fills in your form. How soon does someone call?',a:[['Within 5 minutes',25],['Within the hour',15],['The same day',8],['The next day or later',0]],t:'Call new leads faster',d:'A trained person calls each new lead on your script, while your team stays on the job.',s:'appointment-setting',n:'Following up on leads'},
{q:'Your crew is on a job and the phone rings. What happens?',a:[['Someone always answers',25],['We call back soon',14],['It goes to voicemail',5],['Not sure',0]],t:'Give every caller a person',d:'We answer for your business, take the details and book the next step.',s:'inbound-support',n:'Missed calls and answering'},
{q:'A lead does not pick up. How many more times do you try?',a:[['Five or more',25],['Three or four',17],['Once or twice',8],['We move on',0]],t:'Keep trying the leads you paid for',d:'We work old and unreached leads back into real conversations.',s:'live-transfers',n:'Following up on leads'},
{q:'Do you know which ads and calls turned into jobs?',a:[['Yes, for every job',25],['Roughly',13],['No',0]],t:'See which leads turn into jobs',d:'Ads, calls and bookings sit in one report, so you know where to spend.',s:'digital-marketing',n:'Google Maps and marketing'}];

/* ---------- numbers ---------- */
export const money=n=>'$'+Math.round(n).toLocaleString('en-US'),num=n=>Math.round(n).toLocaleString('en-US');
export const calcVals=(o,v,rate)=>{let m,s1,s2;if(o.kind==='desk'){const w=v[0]*v[1]*(1+v[2]/100);m=v[0]*rate*52/12;s1=money(w*52/12);s2=money(w*52)}else if(o.kind==='react'){const r=v[0]*v[1]/100,d=r*v[2]/100;m=d*v[3];s1=num(r);s2=num(d)}else{const l=o.kind==='missed'?v[0]*4.33*v[1]/100:v[0]*v[1]/100;m=o.kind==='missed'?l*v[2]:l*v[2]/100*v[3];s1=num(l);s2=money(m*12)}return [money(m),s1,s2]};
export const unit=(x,n)=>x[5]==='$'?money(n):num(n)+x[5];
export const billVals=(v,rate)=>v===null?['Ask Ruby','n/a','n/a']:[money(v),String(Math.floor(v/rate)),String(Math.round(v/rate*12/52))];
export const quizQ=i=>{const q=QZ[i];return `<div class="qi"><p class="mut">Question ${i+1} of ${QZ.length}</p><h3>${q.q}</h3><div class="qa">${q.a.map((x,k)=>`<button data-qa="${k}">${x[0]}</button>`).join('')}</div>${i?'<button class="lnk qb" data-qb>Back</button>':''}</div>`};

/* ---------- booking card: real days, and the real calendar for the times ---------- */
export const boardH=(ds,url)=>`<h2>Choose a time</h2><p class="tz">Free consultation. Pick a day to see the times that are open, and we call you.</p>
<div class="dys" role="group" aria-label="Day">${ds.map(d=>`<a class="dy" href="${e(url)}" target="_blank" rel="noopener" data-book="${d.iso||''}"${d.iso?'':' aria-hidden="true" tabindex="-1"'}>${d.wd||'&nbsp;'}<b>${d.n||'&nbsp;'}</b>${d.mo||'&nbsp;'}</a>`).join('')}</div>
<div class="bft"><a class="btn" href="${e(url)}" target="_blank" rel="noopener" data-book="">See open times</a><small>Times show in your own time zone.</small></div>`;
