import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {savings, model, cohort, required, config, flows, generate, report} from "../scripts/commercial.mjs";
assert.deepEqual(cohort(10, .2, 4),{opening:10,churned:2,retained:8,added:4,closing:12,average:11});
assert.equal(cohort(10,1,0).closing,0);
assert.equal(cohort(0,0,4).average*100,200);
assert.equal(required(0),null);
assert.deepEqual([120,1200,20000,2,.01].map(x=>required(x)),[833334,83334,5000,50000000,10000000000]);

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5, a+" != "+b);
const fixture=()=>structuredClone(config);
const x=fixture();
Object.assign(x.scenarios.base,{farmers:100,buyers:10,growth:0,leads:4,conversion:.5,churn:.5,institutionLeads:0});
Object.assign(x,{buyerPrice:100,bdtPerUSD:100,season:Array(12).fill(1),ordersPerBuyer:1,orderBDT:1000,
  eligible:.5,referralShare:.2,premiumShare:.1,netReferral:10,premiumFee:15,collectionRate:.5});
const [one,two]=model("base",x).months;
assert.equal(one.average,1);
assert.equal(two.b.retained,1);
assert.equal(two.subscriptions,250);
assert.deepEqual([one.orders,one.gmv,one.fees,one.referralRevenue,one.premiumRevenue,one.revenue,one.receipts],[10,10000,50,20,15,185,92.5]);
near(one.direct,100*(11+0.1584+0.7+1.125+1.32+6));
assert.equal(model("base",x).years[0].gmvUSD,1200);
const zero=fixture();
Object.assign(zero.scenarios.base,{farmers:0,buyers:0,leads:0,institutionLeads:0});
const nil=model("base",zero).years[0];
for(const k of ["margin","ltv","payback","cac","breakEvenPaid","breakEvenOrders","orderValue"])assert.equal(nil[k],null);
assert.equal(nil.revenue,0);
assert.equal(nil.profit,-2329662);
assert.equal(nil.funding,329662);
const noChurn=fixture();
Object.assign(noChurn.scenarios.base,{churn:0,institutionChurn:0});
assert.equal(model("base",noChurn).years[0].ltv,null);
assert.equal(model("conservative").years[0].breakEvenPaid,null);
for(const change of [{currency:"USD"},{bdtPerUSD:0},{eligible:.9,referralShare:.2},{take:2},{leadCost:-1},{buyerPrice:1e20},{season:[1]}])
  assert.throws(()=>model("base",{...config,...change}));
const missing=fixture();
delete missing.fixedBDT.admin;
assert.throws(()=>model("base",missing));
const data=report();
for(const r of Object.values(data.scenarios)){
  assert.equal(r.months.length,60);
  assert.ok(r.som<=r.sam&&r.sam<=r.tam);
  assert.ok(r.months[2].orders>r.months[0].orders);
  for(const a of r.years){
    const rows=r.months.filter(m=>m.year===a.year);
    for(const key of flows) near(a[key],rows.reduce((acc,m)=>acc+m[key],0));
    near(a.profit,a.gross-a.acquisition-a.fixed-a.capacity);
    near(a.opening+a.newPaid-a.churned,a.buyers+a.institutions);
    near(a.average,rows.reduce((v,m)=>v+m.average,0)/12);
    near(a.gmvUSD*config.bdtPerUSD,a.gmv);
    assert.equal(a.cash,rows[11].cash);
  }
}
assert.equal(data.capacity[0].aiCalls,80);
assert.deepEqual(generate(),generate());
const invalid=fixture();
delete invalid.leadCost;
assert.throws(()=>model("base",invalid));


const hybrid=report().feasibility;
near(hybrid.hybridGap+data.scenarios.base.years.at(-1).institutionRevenue/config.bdtPerUSD,100000000);
assert.equal(hybrid.additionalBuyerAccounts,681777);
assert.equal(hybrid.transactions,49108000);
const mixed=model("base",x).years[0];
assert.equal(mixed.fees,600);
assert.equal(mixed.referralRevenue,240);
assert.equal(mixed.premiumRevenue,180);
near(mixed.revenue,mixed.subscriptions+1020);
near(mixed.receipts,mixed.revenue/2);
assert.equal(data.scenarios.base.years[4].breakEvenPaid,111);
assert.equal(data.scenarios.base.years[4].breakEvenOrders,278);
console.log("Commercial fixtures and 180 months reconciled");

for(const [file,content] of Object.entries(generate()))
  assert.equal(readFileSync(new URL("../docs/business/"+file,import.meta.url),"utf8").replaceAll("\r\n","\n"),content);
assert.deepEqual([1,1.5,5,10,0,undefined].map(n=>savings(1500,n,25000)),[6,4,1.2,.6,null,null]);
const base=data.scenarios.base;
assert.equal(base.years[4].profit.toFixed(2),"5061761.47");
assert.equal(data.downside.noInstitutions[4].profit.toFixed(2),"46309.09");
assert.equal(data.downside.combined[4].profit.toFixed(2),"-2513116.99");
for(const [key,years] of Object.entries(data.downside)){
  assert.equal(years.length,5);
  assert.ok(years[0].profit<base.years[0].profit);
  const delay=config.downside[key].delay;
  const rows=model("base",config,key).months;
  if(delay){
    assert.ok(rows.slice(0,delay).every(r=>!r.institutionRevenue));
    near(rows[delay].i.added,.32);
    near(rows[delay].institutionRevenue,2400);
    near(rows[0].acquisition,base.months[0].acquisition);
    near(rows[delay+1].i.churned,.0064);
  }
}
assert.throws(()=>report({...config,bdtPerUSD:1e-20}));
