/* Service page for "outsourced receptionist" searches. Uses the industry page template (tplB).
   Wage source: U.S. Bureau of Labor Statistics, receptionists, median $18.27 an hour, May 2025. Re-check it yearly.
   Coverage hours are never promised here: they are agreed in each client's plan. */
import {VS} from './copy.js';
import {VSEO} from './seo.js';
const K='outsourced-receptionist';
VS.titles[K]='Outsourced receptionist';
VS.B[K]={kicker:'Outsourced receptionist services',h1:['Your front desk,','answered by','a real person.'],
intro:'A trained receptionist answers in your business name, books appointments, passes urgent calls to you and sends a summary of every call. From {{FROM}}.',
chips:['Managed in Millstone, NJ','One named team owner','You approve every script'],
mock:['Incoming call, Tue 11:20 AM','Ringing','Paul S.','“Is Karen in? It’s about my tax notice.”','0:00','Put through to Karen, with a note'],
leakTitle:'The front desk is a full-time job nobody has time for.',
leaks:[['Whoever is closest picks up','Your bookkeeper, your manager or you. Every call stops the work you are paid for.'],['One receptionist is still one person','Lunch, sick days, vacations and two calls at once all end in voicemail.'],['Messages go missing','A name on a sticky note is not a follow-up. By the time someone calls back, the caller has moved on.']],
callTitle:'What your callers hear.',callSub:'An example call, start to finish, and the summary that lands in your inbox when it ends.',
call:[['a','Good morning, Harbor Accounting, this is Nour. How can I help?'],['c','Hi, is Karen in? I got a letter from the IRS and I’m a bit worried.'],['a','I understand. May I take your name, and is there a reply date on the letter?'],['c','Paul Simmons. It says January 20.'],['a','Thank you, Paul. Karen is free, so I’ll tell her what this is about and put you through.']],
summary:[['Caller','Paul Simmons, existing client'],['Reason','IRS letter, reply due January 20'],['Action','Karen briefed, call transferred'],['Outcome','Spoke with Karen, 11:23 AM']],
callNote:'Every call is recorded and summarized. You can listen back to any of them.',
fit:1,sysTitle:'Your receptionist follows your rules.',sysCols:['When the caller','We do this'],
sys:[['Is a new customer','Ask your questions, book the visit'],['Asks for someone by name','Check they are free, then transfer or take a message'],['Has an urgent problem','Call the person you chose'],['Wants to move an appointment','Change it on your calendar'],['Is selling something','Take a message, no transfer']],
calcTitle:'What would it cost you?',calcSub:'Our Business Hours package has one monthly price. Set what you would pay someone in-house.',
calc:[['In-house hours per week',5,50,5,40,''],['In-house hourly wage',12,35,1,18,'$'],['Payroll taxes and benefits (%)',0,40,1,8,'%']],kind:'desk',btn:'Get a quote for my hours',
out:['VictorySync, Business Hours','/ month','in-house, a month','in-house, a year','Our price is {{ANSWER}} plus a $2,000 setup fee, for weekdays 8 AM to 6 PM and up to 300 calls a month. The starting wage is the U.S. median for receptionists, $18.27 in May 2025, rounded. The two are not identical: someone in-house can also greet visitors and do office work.'],
whyTitle:'A team you can actually see.',why:VS.B['answering-service-for-plumbers'].why,
faq:[['Will callers know the receptionist is outsourced?','They hear your business name and a greeting you approve. Our agents work in Cairo and are hired for clear English, and you can listen to any call to judge for yourself.'],
['What can an outsourced receptionist not do?','Anything that needs someone in the building, such as greeting visitors, signing for deliveries or filing paper. If that is most of the job, hire in-house and use us for overflow.'],
['Which hours can you cover?','We agree the schedule with you and write it into your plan. Many businesses start with their busiest hours or their lunch break.'],
['Can I keep my phone number?','Usually, yes. Calls are normally forwarded from the number you already have, so nothing changes for your customers.'],
['Is it a person or an AI receptionist?','A person has the conversation. AI helps afterwards with summaries, reminders and routing.'],
['How long is the contract?','It runs month to month, and you can stop with 14 days’ notice. Calling runs for at least 30 days.']],
rel:['in-house-receptionist-vs-outsourced','ai-receptionist-vs-answering-service','inbound-support','call-center-services'],
cta:['Hear how we would answer your phone.','A free consultation. Tell us who calls and what they need, and we will show you the greeting, the rules and the price.']};
VSEO[K]=['Outsourced Receptionist Services | VictorySync','Outsourced receptionist services from {{FROM}}. A real person answers in your name, books appointments, transfers calls and sends a summary.'];
VS.C['in-house-receptionist-vs-outsourced'].rel.unshift(K);
VS.C['ai-receptionist-vs-answering-service'].rel.unshift(K);
