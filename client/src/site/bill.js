/* Monthly bill for c calls of m minutes, from published (or, for AnswerConnect, reported) prices. null = no published price for that volume. */
const best=(plans,q)=>Math.min(...plans.map(([p,inc,over])=>p+Math.max(0,q-inc)*over));
export const BILL={smith:(c)=>best([[300,30,11.5],[810,90,10.5],[2100,300,8.5]],c),
ruby:(c,m)=>{const q=c*m,p=[[50,250],[100,400],[200,730],[500,1750]].find(x=>q<=x[0]);return p?p[1]:null},
pat:(c,m)=>best([[49,0,2.99],[99,50,2.29],[189,100,2.09],[349,200,1.99],[479,300,1.89],[759,500,1.79],[1499,1000,1.69],[2899,2000,1.64]],c*m),
ac:(c,m)=>best([[350,200,2.5],[395,300,1.85],[575,400,1.85],[795,550,1.85]],c*Math.ceil(m))};
