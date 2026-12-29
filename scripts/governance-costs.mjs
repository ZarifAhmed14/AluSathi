// Hypothetical USD inputs per 30 days. No provider rate or adoption is implied.
import assert from "node:assert/strict";

import {baseline} from "./governance-inputs.mjs";
export function project(changes,volume={}) {
  const x = {...baseline,...changes};
  const paid = volume.paid ?? Math.floor(x.active*x.conversion);
  const orders = volume.orders ?? x.active*x.deals, gmv = orders*x.value;
  const revenue = paid*x.subscription + gmv*x.take;
  const daily = x.active*x.dailyFraction, aiCalls = daily*x.calls;
  const inputTokens = aiCalls*30*x.input, outputTokens = aiCalls*30*x.output;
  const ai = (inputTokens*x.inputRate + outputTokens*x.outputRate)/1e6;
  const cases = x.active*x.tickets + orders*x.disputes;
  const variable = ai + x.active*x.infraPerUser + orders*(x.messages*x.message+x.search+x.maps)
    + daily*30*x.image + gmv*x.processing + cases*x.handling + (volume.newPaid ?? paid*x.replacement)*x.onboarding;
  const fixed = x.hosting+x.operations;
  const contribution = paid ? (revenue-variable)/paid : null;
  const rps = daily*x.requests/86400;
  return {cases,paid,orders,gmv,revenue,annual:12*revenue,aiCalls,inputTokens,outputTokens,ai,
    variable,total:fixed+variable,contribution,margin:revenue ? 100*(revenue-variable)/revenue : null,
    breakEven:contribution>0 ? Math.ceil(fixed/contribution) : null,
    daily,rps,peakRps:rps*x.peak,storageGB:x.active*x.records*x.recordKB/1e6,
    staff:Math.ceil(cases/x.casesPerStaff)};
}
if (import.meta.main) {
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
}
