import {readFileSync,writeFileSync} from "node:fs";
import {project} from "./governance-costs.mjs";
import {baseline} from "./governance-inputs.mjs";

const file = name => new URL("../docs/business/"+name,import.meta.url);
export const config = JSON.parse(readFileSync(file("assumptions.json"),"utf8"));
// Keep validation independent of the edited file, including deleted inputs.
const numbers=names=>Object.fromEntries(names.split(" ").map(k=>[k,0]));
const scenario=numbers("farmers buyers growth conversion institutionConversion churn institutionChurn leads institutionLeads hubs firms institutions reach");
const downside = numbers("institutionConversion conversion delay institutionChurn completion churn");
const template={
  downside:Object.fromEntries("noInstitutions halfBuyers combined delay3 delay6 lostContracts lowerRetention".split(" ").map(k=>[k,downside])),
  ...numbers("version bdtPerUSD startYear targetUSD cash buyerPrice institutionPrice ordersPerBuyer listingRate completion orderBDT eligible take referralShare netReferral premiumShare premiumFee collectionRate supportStepBDT leadCost institutionLeadCost"),
  currency:"BDT",fxDate:config.fxDate,season:Array(12).fill(0),
  fixedBDT:numbers("engineering field admin licensing backup"),
  serviceUSD:numbers("hosting onboarding processing handling"),
  scenarios:{conservative:scenario,base:scenario,upside:scenario},
  stress:numbers("calls inputRate outputRate conversion churn ordersPerBuyer leadCost tickets season")
};
const div = (a,b) => b>0 ? a/b : null;
export const required = (unit,target=config.targetUSD) => unit>0 && target>=0 ? Math.ceil(target/unit) : null;
export function cohort(opening,churn,added) {
  const churned=opening*churn, retained=opening-churned, closing=retained+added;
  return {opening,churned,retained,added,closing,average:(opening+closing)/2};
}
function validate(obj,template) {
  for(const k of Object.keys(obj)) if(!(k in template)) throw Error("Unexpected "+k);
  for(const [k,v] of Object.entries(template)){
    const n=obj[k];
    if(typeof v==="object") validate(n,v);
    else if(typeof v==="number" ? !Number.isFinite(n)||n<0||n>1e12 : n!==v) throw Error("Invalid "+k);
  }
}
export const flows="newPaid churned listings orders eligibleOrders referrals premiumJobs gmv buyerRevenue institutionRevenue subscriptions fees referralRevenue premiumRevenue revenue direct gross acquisition contribution fixed capacity costs profit receipts cashFlow inputTokens outputTokens aiBDT cases".split(" ");
const sum=(rows,k)=>rows.reduce((a,r)=>a+r[k],0);
const mean=(rows,k)=>sum(rows,k)/rows.length;
const pool=(s,x,share)=>Math.floor(s.hubs*s.firms*share)*12*x.buyerPrice+Math.floor(s.institutions*share)*12*x.institutionPrice;
export function savings(price,count,value){
  if (![price,count,value].every(Number.isFinite)||price<0||count<=0||value<=0) return null;
  return price/(count*value)*100;
}
function safe(value){
  if(typeof value==="number" && (!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)) throw Error("Unsafe amount");
  if(value && typeof value==="object") Object.values(value).forEach(safe);
  return value;
}
export function model(name, x=config, stress=null) {
  validate(x,template);
  if(x.currency!=="BDT"||x.version!==1||!/^\d{4}-\d{2}-\d{2}$/.test(x.fxDate)||!x.targetUSD)throw Error("Units or version");
  if(!x.bdtPerUSD||x.season.length!==12||Math.abs(x.season.reduce((a,b)=>a+b,0)-12)>1e-8) throw Error("FX or season");
  const s={...x.scenarios[name]}, rates={...baseline,...x.serviceUSD};
  if(!x.scenarios[name]) throw Error("scenario");
  let frequency=x.ordersPerBuyer;
  const pipeline=[];
  const shock=x.downside[stress];
  if(shock){
    if(!Number.isInteger(shock.delay)||shock.delay>60) throw Error("Invalid delay");
    for(const k of ["institutionConversion","conversion","institutionChurn","churn"]) s[k]*=shock[k];
    x={...x,completion:x.completion*shock.completion};
  } else if(stress){
    const factor=x.stress[stress];
    if(stress==="ordersPerBuyer") frequency*=factor;
    else if(stress==="leadCost") x={...x,leadCost:x.leadCost*factor};
    else if(stress in s) s[stress]*=factor;
    else if(stress in rates) rates[stress]*=factor;
    else if(stress!=="season") throw Error("stress");
  }
  if([s.conversion,s.institutionConversion,s.churn,s.institutionChurn,s.reach,x.completion,x.take,x.collectionRate,
    x.eligible+x.referralShare+x.premiumShare,rates.processing].some(n=>n>1)) throw Error("Invalid share");
  const fx=x.bdtPerUSD, months=[],years=[];
  const buyerPool=Math.floor(s.hubs*s.firms*s.reach), instPool=Math.floor(s.institutions*s.reach);
  let buyers=0,institutions=0, cash=x.cash, funding=0;
  for(let y=0;y<5;y++){
    const rows=[], scale=(1+s.growth)**y;
    for(let m=0;m<12;m++){
      const demand=x.season[m]*(stress==="season" && x.season[m]>1 ? x.stress.season : 1);
      const farmers=s.farmers*scale, activeBuyers=Math.min(buyerPool,s.buyers*scale);
      const leads=s.leads*scale, prospects=s.institutionLeads*scale;
      const b=cohort(buyers,s.churn,Math.min(leads*s.conversion,activeBuyers-buyers*(1-s.churn)));
      pipeline.push(prospects);
      const mature=pipeline.length>(shock?.delay??0)?pipeline.shift():0;
      const i=cohort(institutions,s.institutionChurn,Math.min(mature*s.institutionConversion,instPool-institutions*(1-s.institutionChurn)));
      buyers=b.closing; institutions=i.closing;
      const average=b.average+i.average,newPaid=b.added+i.added, churned=b.churned+i.churned;
      const listings=farmers*x.listingRate*demand;
      const orders=Math.min(listings*x.completion,(activeBuyers+i.average)*frequency*demand);
      const gmv=orders*x.orderBDT,eligibleOrders=orders*x.eligible,referrals=orders*x.referralShare,premiumJobs=orders*x.premiumShare;
      const buyerRevenue=b.average*x.buyerPrice,institutionRevenue=i.average*x.institutionPrice;
      const subscriptions=buyerRevenue+institutionRevenue, fees=gmv*x.eligible*x.take;
      const referralRevenue=referrals*x.netReferral,premiumRevenue=premiumJobs*x.premiumFee;
      const revenue=subscriptions+fees+referralRevenue+premiumRevenue;
      const active=farmers+activeBuyers+i.average;
      const service=project({...rates,active,value:x.orderBDT/fx},{orders,paid:average,newPaid});
      const direct=service.variable*fx,gross=revenue-direct;
      const acquisition=leads*x.leadCost+prospects*x.institutionLeadCost;
      const fixed=Object.values(x.fixedBDT).reduce((a,b)=>a+b,0)+rates.hosting*fx;
      const cases=service.cases;
      const capacity=service.staff*x.supportStepBDT;
      const contribution=gross-acquisition,costs=direct+acquisition+fixed+capacity,profit=revenue-costs;
      const receipts=revenue*x.collectionRate,cashFlow=receipts-costs;
      cash+=cashFlow; funding=Math.max(funding,-cash);
      const row={year:x.startYear+y,month:m+1,farmers,activeBuyers,b,i,average,newPaid,churned,listings,orders,
        eligibleOrders,referrals,premiumJobs,gmv,buyerRevenue,institutionRevenue,subscriptions,fees,referralRevenue,premiumRevenue,
        revenue,direct,gross,acquisition,contribution,fixed,capacity,costs,profit,receipts,cashFlow,cash,funding,
        inputTokens:service.inputTokens,outputTokens:service.outputTokens,aiBDT:service.ai*fx,cases};
      rows.push(row);months.push(row);
    }
    const a=Object.fromEntries(flows.map(k=>[k,sum(rows,k)])),end=rows.at(-1);
    const avg=mean(rows,"average"), per=div(a.contribution,12*avg),cac=div(a.acquisition,a.newPaid);
    const gp=div(a.gross,12*avg), churn=div(a.churned,rows.reduce((n,r)=>n+r.b.opening+r.i.opening,0));
    const burn=Math.max(0,-a.cashFlow/12),overhead=(a.fixed+a.capacity)/12;
    const annual={...a,year:end.year,farmers:end.farmers,activeBuyers:end.activeBuyers,buyers,institutions,
      opening:rows[0].b.opening+rows[0].i.opening,retainedDecember:end.b.retained+end.i.retained,average:avg,
      orderValue:div(a.gmv,a.orders),arr:12*(buyers*x.buyerPrice+institutions*x.institutionPrice),
      margin:div(a.gross,a.revenue),contributionMargin:div(a.contribution,a.revenue),cac,gp,per,churn,
      payback:cac===null?null:div(cac,gp),ltv:per>0&&churn>0&&!x.eligible&&!x.referralShare&&!x.premiumShare?per/churn:null,
      breakEvenPaid:required(per,overhead),breakEvenOrders:required(div(a.contribution,a.orders),overhead),
      burn,cash,funding,runway:div(Math.max(0,cash),burn),revenueUSD:a.revenue/fx,profitUSD:a.profit/fx,costsUSD:a.costs/fx,gmvUSD:a.gmv/fx};
    if(Object.values(annual).some(n=>n!==null&&(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)))throw Error("Unsafe amount");
    years.push(annual);
  }
  const last=years.at(-1);
  return safe({tam:pool(s,x,1),sam:pool(s,x,s.reach),som:last.subscriptions,months,years});
}

export function report(x=config) {
  const scenarios=Object.fromEntries(Object.keys(x.scenarios).map(k=>[k,model(k,x)]));
  const sensitivity=Object.fromEntries(Object.keys(x.stress).map(k=>{
    const a=model("base",x,k).years.at(-1);
    return [k,{profit:a.profit,delta:a.profit-scenarios.base.years.at(-1).profit,revenue:a.revenue}];
  }));
  const target=x.targetUSD,fx=x.bdtPerUSD;
  const hybridGap=Math.max(0,target-scenarios.base.years.at(-1).institutionRevenue/fx);
  const feasibility={targetUSD:target,subscriptions:[120,1200,20000,x.buyerPrice*12/fx,x.institutionPrice*12/fx].map(usd=>({usd,count:required(usd,target)})),
    transactionsAt2:required(2,target),eligibleGMV:div(target,x.take),transactions:required(x.orderBDT*x.take/fx,target),
    hybridGap,additionalBuyerAccounts:required(x.buyerPrice*12/fx,hybridGap)};
  const capacity=[1000,10000,100000].map(active=>{
    const {peakRps,staff,aiCalls,storageGB,variable}=project({...x.serviceUSD,active});
    return {active,peakRps,aiCalls,storageGB,staff,variableUSD:variable};
  });
  const checks=[...Object.values(scenarios).flatMap(s=>s.years),...Object.values(sensitivity),...capacity];
  if(checks.some(row=>Object.values(row).some(n=>n!==null&&!Number.isFinite(n)))) throw Error("Invalid model output");
  const downside=Object.fromEntries(Object.keys(x.downside).map(key=>[key,model("base",x,key).years.map(metrics)]));
  const affordability=[1,x.ordersPerBuyer,5,10].map(orders=>({orders,percent:savings(x.buyerPrice,orders,x.orderBDT)}));
  return safe({downside,affordability,version:x.version,currency:x.currency,fx,fxDate:x.fxDate,scenarios,sensitivity,feasibility,capacity});
}

function metrics({year,profit,institutionRevenue,revenue,funding,runway}){
  return {year,profit,institutionShare:div(institutionRevenue,revenue),funding,runway};
}

const fmt=n=>n===null?"—":n.toLocaleString("en-US",{maximumFractionDigits:2});
const table=(header,rows)=>[header,header.map(()=>"---"),...rows].map(row=>"| "+row.join(" | ")+" |").join("\n");
export function generate(x=config) {
  const data=report(x),entries=Object.entries(data.scenarios);
  const flat=entries.flatMap(([name,r])=>r.years.map(y=>({scenario:name,...y})));
  const f=data.feasibility;
  const md=[
    "# Five-year projections | illustrative BDT",
    "Generated by scripts/commercial.mjs. [Definitions](unit-economics.md) · [Inputs](assumptions.json) · [Index](README.md). Y3 and Y5 rows in bold. Payers are annual monthly averages. BE columns are monthly equivalents at constant mix. Dashes mean unavailable.",
    table(["Case","Year","Avg paid","Revenue","Costs","Operating P/L","BE paid","BE orders","Funding gap"],flat.map(y=>[y.scenario,
      [2,4].includes(y.year-x.startYear)?"**"+y.year+"**":y.year,...[y.average,y.revenue,y.costs,y.profit,y.breakEvenPaid,y.breakEvenOrders,y.funding].map(fmt)])),
    "## Annual subscription potential and year-five result",
    table(["Case","TAM","SAM","SOM","CAC","Payback mo","LTV","Gross %","Contribution %"],entries.map(([name,r])=>{
      const y=r.years.at(-1);
      return [name,...[r.tam,r.sam,r.som,y.cac,y.payback,y.ltv,y.margin===null?null:y.margin*100,y.contributionMargin===null?null:y.contributionMargin*100].map(fmt)];
    })),
    "## Base year five, one change at a time",
    table(["Input","Multiplier","Revenue","Profit","Profit change"],Object.entries(data.sensitivity).map(([k,r])=>[k,x.stress[k],...([r.revenue,r.profit,r.delta].map(fmt))])),
    "## Base stress | annual operating P/L, first profitable year, cumulative funding gap, year-end runway in months",
    table(["Stress","First ≥0","Year","Profit","Institution %","Peak gap","Runway"],Object.entries({base:data.scenarios.base.years.map(metrics),...data.downside}).flatMap(([key,years])=>years.map(y=>[key,years.find(a=>a.profit>=0)?.year??"—",y.year,fmt(y.profit),fmt(y.institutionShare===null?null:y.institutionShare*100),fmt(y.funding),fmt(y.runway)]))),
    table(["Monthly purchases","Savings needed %"],data.affordability.map(r=>[r.orders,fmt(r.percent)])),
    "## USD "+fmt(f.targetUSD)+" tests",
    table(["Independent path","Required volume"],[...f.subscriptions.map(r=>["USD "+fmt(r.usd)+" per year",fmt(r.count)+" average accounts"]),
      ["USD 2 per transaction",fmt(f.transactionsAt2)+" completed transactions"],["Configured fee",fmt(f.transactions)+" eligible transactions"],
      ["Configured take rate",fmt(f.eligibleGMV)+" USD eligible GMV"],["After base Y5 institutional revenue only",fmt(f.additionalBuyerAccounts)+" average buyer accounts"]]),
    "## Task 8 workload stress mix",
    table(["Active","Peak req/s","Daily AI calls","Monthly GB","Case staff","Variable USD/mo"],data.capacity.map(r=>Object.values(r).map(fmt)))
  ].join("\n\n")+"\n";
  return {"model.json":JSON.stringify(data,null,2)+"\n","annual.csv":[Object.keys(flat[0]),...flat.map(Object.values)].map(row=>row.join(",")).join("\n")+"\n","financial-projections.md":md};
}
if(import.meta.main) for(const [name,content] of Object.entries(generate())) writeFileSync(file(name),content);
