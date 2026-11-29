import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { RateCounter } from '../../worker.js';

const origin='https://aipdf.valixis.tech';
function environment() {
  const counts=new Map();
  return { ALLOWED_ORIGIN:origin, GEMINI_API_KEY:'test-only', RATE_HASH_SECRET:'test-only', DAILY_USER_LIMIT:'2', DAILY_GLOBAL_LIMIT:'3', RATE_COUNTER: { idFromName:name=>name, get:id=>({fetch:async request=>{const max=Number(request.headers.get('X-Limit'));const count=(counts.get(id)||0)+1;if(count<=max)counts.set(id,count);return new Response(String(count),{status:count<=max?200:429})}}) } };
}
const request=(data,from=origin)=>new Request('https://api.example.test/',{method:'POST',headers:{Origin:from,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.10'},body:JSON.stringify(data)});
test('gateway rejects unsafe requests and applies daily limits',async()=>{
  const env=environment();let sent=0;const oldFetch=globalThis.fetch;
  globalThis.fetch=async()=>{sent++;return Response.json({candidates:[{content:{parts:[{text:'Safe answer'}]}}]})};
  try{
    assert.equal((await worker.fetch(request({text:'example',question:'Q?'},'https://evil.example'),env)).status,403);
    assert.equal((await worker.fetch(request({text:'',question:'Q?'}),env)).status,400);
    assert.equal((await worker.fetch(request({text:'x'.repeat(30001),question:'Q?'}),env)).status,400);
    for(let i=0;i<2;i++){const response=await worker.fetch(request({text:'example',question:'Q?'}),env);assert.equal(response.status,200);assert.deepEqual(await response.json(),{text:'Safe answer'})}
    assert.equal((await worker.fetch(request({text:'example',question:'Q?'}),env)).status,429);
    assert.equal(sent,2);
  }finally{globalThis.fetch=oldFetch}
});
