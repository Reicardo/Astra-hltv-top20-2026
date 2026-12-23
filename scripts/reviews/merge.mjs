import fs from 'node:fs'
import assert from 'node:assert/strict'
import {makeReviewPlayer} from './player.mjs'
import {data,events} from './data.mjs'
const [snapshot,additions,destination]=process.argv.slice(2)
assert(snapshot&&additions&&destination&&destination!==snapshot&&destination!==additions,'node scripts/reviews/merge.mjs snapshot.json changes.json updated.json')
const load=path=>JSON.parse(fs.readFileSync(path,'utf8').replace(/^\uFEFF/,''))
const prev=load(snapshot),updates=load(additions)
assert.equal(prev.year,2026)
assert(Array.isArray(prev.results)&&Array.isArray(updates))
const seen=new Set(),ranks=new Set(),articles=new Set()
const id=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
const checkSource=row=>{
 const m=/^https:\/\/www\.hltv\.org\/news\/[1-9]\d*\/top-20-players-of-2026-([a-z0-9-]+)-(\d{1,2})$/.exec(row.source)
 assert(m&&Number(m[2])===row.rank&&id(row.name)===id(m[1])&&Number.isInteger(row.rank)&&row.rank>=1&&row.rank<=20,'invalid source')
 const article=row.source.split('/')[4]
 assert(/^[\p{L}\p{N}_.-]{1,32}$/u.test(row.name)&&id(row.name),'invalid player name')
 assert(!seen.has(id(row.name))&&!ranks.has(row.rank)&&!articles.has(article),'duplicate name, rank or article')
 articles.add(article)
 seen.add(id(row.name));ranks.add(row.rank)
}
for(const row of prev.results)checkSource(row)
assert.equal(new Set(updates.map(p=>p.rank)).size,updates.length,'duplicate changes')
for(const patch of updates){
 let row=prev.results.find(x=>x.rank===patch.rank)
 if(!row){
   checkSource(patch)
   row={name:patch.name,rank:patch.rank,source:patch.source}
   prev.results.push(row)
 }
 assert.equal(row.name,patch.name);assert.equal(row.source,patch.source)
 const origin=data.find(p=>id(p.name)===id(row.name))
 if(origin) assert.equal(origin.name.toLowerCase(),row.name.toLowerCase(),'verify player spelling')
 assert(!row.review||(!origin&&!row.player),'a published review already exists')
 if(row.review&&patch.review)assert.deepEqual(row.review,patch.review,'preserve published copy')
 const v=patch.review??row.review
 const zh=t=>typeof t==='string'&&t.length>0&&t.length<600&&!/[<>]/.test(t)&&/[\u4e00-\u9fff]/.test(t)
 assert(zh(v.headline)&&v.headline.length<80&&[v.why,v.compare].every(a=>Array.isArray(a)&&a.length>=1&&a.length<=5&&a.every(zh)),'missing Chinese copy')
 for(const key of ['context','focus'])if(v[key]!==undefined)assert(zh(v[key]))
 assert(Object.keys(v).every(k=>['headline','why','compare','officialPlayoffs','vp','context','focus'].includes(k)))
 if(v.officialPlayoffs!==undefined)assert(Number.isFinite(v.officialPlayoffs)&&v.officialPlayoffs>0&&v.officialPlayoffs<4)
 if(v.vp)assert(v.vp.every(n=>events.some(e=>e.id===n&&!e.ord.includes(row.name))))
 row.review=v
 if(!origin&&!row.player){
   const player=makeReviewPlayer(patch.playerData)
   assert.equal(player.name,row.name)
   assert(!/[<>]/.test(JSON.stringify(player))&&typeof player.team==='string'&&player.team)
   for(const link of [player.url,player.esrc,player.msrc])assert(/^https:\/\/www\.hltv\.org\/stats\/players\/[^"'\s<>]+$/.test(link))
   for(const e of [...player.events,...player.off])assert(Number.isInteger(e.m)&&e.m>0&&Number.isFinite(e.r))
   assert([player.maps,player.rounds].every(n=>Number.isInteger(n)&&n>0))
   for(const n of [5,10,20,30,50])assert(Number.isInteger(player['n'+n])&&player['n'+n]>=0&&player['n'+n]<=player.maps)
   row.player=player
 } else assert(!patch.playerData,'unexpected player data')
}
prev.results.sort((a,b)=>b.rank-a.rank)
fs.writeFileSync(destination,JSON.stringify(prev,null,2)+'\n')
console.log('Official',prev.results.length,'reviews',prev.results.filter(x=>x.review).length,'supplemental',prev.results.filter(x=>x.player).map(x=>x.name))
