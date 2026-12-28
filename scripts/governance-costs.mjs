// Hypothetical USD inputs per 30 days. No provider rate or adoption is implied.
import assert from "node:assert/strict";

const baseline = {
  active: 10000, conversion: .04, subscription: 50, dailyFraction: .2, requests: 24,
  calls: .4, input: 800, output: 100, inputRate: .5, outputRate: 2,
  deals: .5, value: 200, take: 0, processing: 0, messages: 4, message: .01,
  search: .02, maps: .01, image: .002, infraPerUser: .1,
  hosting: 500, operations: 2000, onboarding: 3, replacement: .05,
  tickets: .04, disputes: .01, handling: 2, casesPerStaff: 400,
  records: 20, recordKB: 4, peak: 10,
};
function project(changes) {
  const x = {...baseline,...changes};
  const paid = Math.floor(x.active*x.conversion);
  const orders = x.active*x.deals, gmv = orders*x.value;
  const revenue = paid*x.subscription + gmv*x.take;
  const daily = x.active*x.dailyFraction, aiCalls = daily*x.calls;
  const inputTokens = aiCalls*30*x.input, outputTokens = aiCalls*30*x.output;
  const ai = (inputTokens*x.inputRate + outputTokens*x.outputRate)/1e6;
  const cases = x.active*x.tickets + orders*x.disputes;
  const variable = ai + x.active*x.infraPerUser + orders*(x.messages*x.message+x.search+x.maps)
    + daily*30*x.image + gmv*x.processing + cases*x.handling + paid*x.replacement*x.onboarding;
  const fixed = x.hosting+x.operations;
  const contribution = paid ? (revenue-variable)/paid : null;
  const rps = daily*x.requests/86400;
  return {paid,orders,gmv,revenue,annual:12*revenue,aiCalls,inputTokens,outputTokens,ai,
    variable,total:fixed+variable,contribution,margin:revenue ? 100*(revenue-variable)/revenue : null,
    breakEven:contribution>0 ? Math.ceil(fixed/contribution) : null,
    daily,rps,peakRps:rps*x.peak,storageGB:x.active*x.records*x.recordKB/1e6,
    staff:Math.ceil(cases/x.casesPerStaff)};
}
assert.equal(project({conversion:0}).margin,null);
assert.equal(project({subscription:0}).breakEven,null);
assert.equal(project({subscription:1}).breakEven,null);
const target = Math.ceil(1e8/(12*baseline.subscription));
const scenarios = {
  low:{active:1000,conversion:.01,calls:.1,input:400,tickets:.08,deals:.2,infraPerUser:.2},
  base:{},
  high:{active:100000,conversion:.08,calls:1,input:1200,tickets:.06,deals:1,infraPerUser:.07},
  subscription:{active:target*25},
  transaction:{active:Math.ceil(1e8/(12*.01*baseline.value*baseline.deals)),subscription:0,take:.01,conversion:0},
};
for (const [name,inputs] of Object.entries(scenarios)) {
  console.log(name,JSON.stringify(project(inputs),(_,v)=>typeof v==="number"?Number(v.toFixed(4)):v));
}
