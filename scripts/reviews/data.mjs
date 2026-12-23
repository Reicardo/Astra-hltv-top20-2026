import fs from 'node:fs'
import assert from 'node:assert/strict'
const read=n=>JSON.parse(fs.readFileSync(new URL(n,import.meta.url),'utf8'))
export const {players:data,events}=read('./reference.json')
export const pool=read('./playoffs.json')
export const evt=id=>events.find(e=>e.id===id)
export const team=n=>n==='Natus Vincere'?'NAVI':n
export const ph=n=>n==='1st'?'冠军':n==='2nd'?'亚军':n==='3rd'?'季军':n.replace(/(st|nd|rd|th)$/,'').replace(/-/g,'–')+' 名'
export const position=(e,n)=>e.ord.indexOf(n)+1
export const grade=(e,n)=>e.g[e.ord.indexOf(n)]??0
export const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0)
export const sumMap=a=>sum(a,x=>x.m)
export const av=(arr,field='r',w=x=>x.m)=>arr.length?sum(arr,x=>x[field]*w(x))/sum(arr,w):null
assert.equal(data.length,29)
assert.equal(data.filter(p=>p.rank).length,20)
assert.equal(events.length,24)
assert.equal(pool.length,159)
assert.equal(sumMap(pool),417)
assert(pool.every(t=>evt(t.id)&&t.m===t.s+t.l))
assert.equal(new Set(pool.map(t=>t.link)).size,159)
assert.equal(sum(events,e=>e.ord.length-1),133)
