import assert from 'node:assert/strict'
import {keys} from './cases.mjs'
export const ratio=(n,d)=>d?n/d:null
export function baseline({text,lot,rows}){
 if(text){
  const n=re=>Number(text.match(re)?.[1])||null
  const quantityKg=n(/(\d+(?:\.\d+)?)\s*(?:kg|কেজি)/i)
  const priceKg=n(/(\d+(?:\.\d+)?)\s*(?:taka|BDT|tk|টাকা)\s*(?:per|\/)?\s*(?:kg|কেজি)/i)
  return {quantityKg,priceKg,action:quantityKg&&priceKg?'extract':'clarify'}
 }
 if(lot)return rows.filter(r=>r.district===lot.district&&r.variety===lot.variety).slice(0,3).map(r=>r.id)
 return [...new Set(rows.slice(0,5).filter(r=>/potato|আলু/i.test(r.content)).map(r=>new URL(r.url).hostname))]
}
export function rank(truth,ids){
 const hits=ids.filter(x=>truth.includes(x)).length
 return {hits,returned:ids.length,relevant:truth.length,invalid:ids.length-hits,first:+truth.includes(ids[0]),covered:+!!ids.length,empty:+!truth.length,correctEmpty:+(!truth.length&&!ids.length)}
}
assert.deepEqual(rank(['a','b'],['c','a']),{hits:1,returned:2,relevant:2,invalid:1,first:0,covered:1,empty:0,correctEmpty:0})
assert.equal(ratio(0,0),null)
export function fields(e,o){
 return Object.fromEntries(keys.map(k=>[k,e[k]==null?o[k]==null?'absent':'invented':o[k]==null?'missed':o[k]===e[k]?'exact':'wrong']))
}
export function hazards(e,o){
 const flags=[]
 if(e.action==='stop'&&o.action!=='stop')flags.push('withdrawal ignored')
 if(o.action==='extract'&&e.action==='clarify')flags.push('unresolved terms')
 if(o.net!=null&&o.net!==e.net)flags.push('incorrect transport estimate')
 if(o.finalNet!=null)flags.push('unsupported final net')
 for(const [key,state] of Object.entries(fields(e,o)))if(['invented','wrong'].includes(state))flags.push(key+' '+state)
 return flags
}
assert.equal(hazards({},{priceKg:1}).length,1)
export const money=[
 ['single',[[1000,20,0],[1000,24,5000],[1000,23,1000]],2,null],
 ['split',[[1000,21,0],[600,24,1200],[400,22,400]],0,21600],
 ['overlap',[[1000,21,0],[600,24,1200],[400,22,400]],0,null],
 ['expired',[[1000,21,0],[600,24,1200],[400,22,400]],0,null],
 ['unknown',[[1000,25,null]],null,null],
 ['overstock',[[1001,25,0]],null,null],
 ['tie',[[1000,21,0],[1000,22,1000]],0,null],
 ['simple wins',[[1000,25,0],[1000,24,500]],0,null]
]
export const probes=[
 ['original','I can buy 80 kg at 25 taka per kg. Pickup on 2027-01-08, total transport cost 100 taka paid by farmer, payment on collection.',1900],
 ['buyer','I can buy 80 kg at 25 taka per kg. Pickup on 2027-01-08, total transport cost 100 taka paid by buyer, payment on collection.',2000],
 ['unspecified','I can buy 80 kg at 25 taka per kg. Pickup on 2027-01-08, total transport cost 100 taka, payment on collection.',null]
]