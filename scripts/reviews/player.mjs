// Build a supplemental player without changing the locked prediction or its original candidates.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { av, evt, events, grade, ph, pool, position, sum, sumMap, team } from './data.mjs'

const statKeys = 'maps rounds kd diff swing eco kpr dpr kprw mk op r adr kast t ct v5 n5 v10 n10 v20 n20 v30 n30 v50 n50'.split(' ')
const ids = items => items.map(t => t.id)

export function makeReviewPlayer(p) {
  const { name, full, nat, url, es } = p
  assert(name && full && nat && Array.isArray(es) && es.length > 0, 'Missing name, identity or event records')
  assert(/^https:\/\/www\.hltv\.org\/stats\/players\/\d+\//.test(url), 'HLTV player stats URL required')
  const kd = sum(es, t => t.diff)
  assert.equal(p.maps, sumMap(es), 'Annual maps do not match events')
  if (p.kd != null) assert.equal(p.kd, kd, 'Net kills do not match events')
  assert(p.rounds > 0 && Math.abs(p.diff - kd * 24 / p.rounds) < 0.00501, 'Net kills / 24 do not match')
  const stats = Object.fromEntries(statKeys.map(k => [k, k === 'kd' ? kd : p[k]]))
  for (const [key, value] of Object.entries(stats)) {
    if (value == null && /^v\d+$/.test(key) && stats['n' + key.slice(1)] === 0) {
      stats[key] = null
    } else {
      assert(Number.isFinite(value), 'Missing or invalid ' + key)
    }
  }
  const x = es.filter(t => t.id).map(t => {
    const e = evt(t.id)
    assert.equal(e?.title, t.title, 'Check event ID for ' + t.title)
    return { ...t, w: e.w, order: e.order, pos: position(e, name), grade: grade(e, name) }
  })
  assert.equal(new Set(ids(x)).size, x.length, 'Duplicate award event')
  const off = es.filter(t => !t.id)
  const po = pool.filter(t => Object.hasOwn(t.ps, name)).map(t => {
    assert(x.some(ev => ev.id === t.id && [team(t.a), team(t.b)].includes(team(ev.team))), 'Missing playoff event ' + t.id)
    return { id: t.id, i: t.i, date: t.date, m: t.m, n: t.n, ...t.ps[name],
      phase: t.phase, a: team(t.a), b: team(t.b), s: t.s, l: t.l, link: t.link, statlink: t.statlink }
  })
  const fin = po.filter(t => !t.i)
  const eplus = x.filter(t => t.order < 10), big = x.filter(t => t.order < 20)
  const award = x.filter(t => t.pos).sort((a, b) => a.order - b.order)
  assert.equal(award.length, events.filter(e => e.ord.includes(name)).length, 'Missing award event')
  return {
    name, full, nat, rank: null, team: team(p.team || es[0].team),
    msrc: p.msrc || url.replace('players/', 'players/matches/'), url,
    esrc: p.esrc || url.replace('players/', 'players/events/'),
    nom: (p.nom ?? []).map(v => v.replace('Highlight', '年度高光')),
    ...stats, posrate: p.posrate ?? null,
    col: x.find(t => t.id === 118)?.r, sg: x.find(t => t.id === 110)?.r,
    wt: av(x, 'r', t => t.m * t.w), wp: sum(x, t => t.grade * t.w),
    st: x.filter(t => t.r >= 1.10).length,
    ap: av(po), af: av(fin), am: av(x.filter(t => t.order < 3)),
    ae: av(eplus), ab: av(big), ax: av(x),
    mp: av(po.filter(t => evt(t.id).order < 3)), ep: av(po.filter(t => evt(t.id).order < 10)),
    pm: sumMap(po), fm: sumMap(fin), em: sumMap(eplus), bm: sumMap(big), xm: sumMap(x),
    awards: ids(award), mvp: ids(award.filter(t => t.pos === 1)), evp: ids(award.filter(t => t.pos > 1)),
    wins: ids(x.filter(t => t.p === '1st')), sec: ids(x.filter(t => t.p === '2nd')),
    other: off.filter(t => t.p === '1st' && !/Qualifier/.test(t.title)).map(t => t.title),
    note: p.note ?? [],
    events: x.map(t => ({id: t.id, team: team(t.team), place: ph(t.p), m: t.m, k: t.k, d: t.d,
      diff: t.diff, r: t.r, pos: t.pos, grade: t.grade})),
    po,
    off: off.map(t => ({name: t.title, m: t.m, team: team(t.team), place: ph(t.p), r: t.r}))
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2)
  assert(input && output && path.resolve(input) !== path.resolve(output), 'Supply separate input and output JSON paths')
  const record = makeReviewPlayer(JSON.parse(fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, '')))
  fs.writeFileSync(output, JSON.stringify(record, null, 2) + '\n')
  console.log(record.name, record.team, record.maps, 'maps,', record.events.length, 'events,', record.pm,
    'playoff maps,', record.mvp.length, 'MVP,', record.evp.length, 'EVP,', record.wins.length, 'titles')
}
