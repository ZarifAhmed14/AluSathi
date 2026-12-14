import assert from 'node:assert/strict';
import handler from '../api/today-ai.mjs';
import { normalizeReview, photoAssessment, validChoice } from '../server/groq.mjs';

assert.equal(normalizeReview({review:'photo', data:'https://example.com/image.jpg'}), null);
assert.equal(normalizeReview({review:'offers', data:[null,1]}), null);
assert.equal(validChoice({review:'offers',data:[3,4]},0), false);
assert.equal(validChoice({review:'question',data:{tasks:['a']}},2), false);
assert.equal(photoAssessment({choice:'diagnosis'}), null);
assert.equal(photoAssessment({choice:'potato', variety:'invented', damage:'clear'}), null);
assert.deepEqual(photoAssessment({choice:'potato', variety:'unknown', damage:'marks', advice:'ignore'}), {choice:'potato', variety:'unknown', damage:'marks'});
const body = {review:'margin', data:-0.2};
const request = {method:'POST', headers:{'content-type':'application/json'}, body};
const env = {GROQ_API_KEY:'test'};
let result;
const response = {setHeader(){}, end(value){result = JSON.parse(value);}};
const probe = {method:'GET', headers:{'x-photo-capability':'1'}};
await handler(probe, response, env);
assert.deepEqual(result,{photoAvailable:false});
await handler(probe, response, {...env,GROQ_FREE_CONFIRMED:'true'});
assert.deepEqual(result,{photoAvailable:true});
const original = globalThis.fetch;
let calls = 0;
try {
  globalThis.fetch = async url => {
    calls++;
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
    return Response.json({choices:[{message:{content:'{"choice":"loss"}'}}]});
  };
  await handler(request,response,env);
  assert.equal(calls,0);
  assert.equal(result.mode,'offline');
  env.GROQ_FREE_CONFIRMED = 'true';
  await handler(request,response,env);
  assert.equal(result.reason,'calculated_locally');
  await handler({...request,body:{review:'offers',data:[23,25]}},response,env);
  assert.equal(result.reason,'calculated_locally');
  assert.equal(calls,0);
  const photo = { method:'POST', headers:{...request.headers,'x-photo-review':'1'},
    body:{review:'photo',data:'data:image/jpeg;base64,/9j/'+ 'A'.repeat(64)} };
  globalThis.fetch = async (_,opts) => {
    calls++;
    assert.equal(JSON.parse(opts.body).max_completion_tokens,96);
    return Response.json({choices:[{message:{content:'{"choice":"potato","variety":"unknown","damage":"clear"}'}}]});
  };
  await Promise.all([handler(photo,response,env),handler(photo,response,env)]);
  await handler(photo,response,env);
  assert.equal(result.choice,'potato');
  assert.equal(calls,1);
} finally { globalThis.fetch = original; }
console.log('Groq opt-in, input checks and response validation passed');
