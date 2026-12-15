import {extraBoards as verified} from './extra-boards.mjs'
import {directory} from './directory.mjs'
const extraBoards={...directory,...verified}
export const boardInfo=b=>Object.hasOwn(extraBoards,b)?extraBoards[b]:null
export const upstreamSlug=board=>Object.hasOwn(extraBoards,board)?extraBoards[board][2]:board
export const smallBoard=board=>Object.hasOwn(extraBoards,board)&&extraBoards[board][3]>0&&extraBoards[board][3]<=50
// Keys are stable employer board slugs. Existing permits store the reviewed company names.
const hostedGreenhouse = {
  figma: 'Figma', cloudflare: 'Cloudflare', reddit: 'Reddit', discord: 'Discord',
  coinbase: 'Coinbase', scaleai: 'Scale AI', twitch: 'Twitch', affirm: 'Affirm',
  robinhood: 'Robinhood', gitlab: 'GitLab', impact: 'impact.com', opentable: 'OpenTable',
  oscar: 'Oscar Health', perfectserve: 'PerfectServe', pharomanagement: 'Pharo Management',
  planetlabs: 'Planet', postscript: 'Postscript', spacex: 'SpaceX', verkada: 'Verkada',
  virtu: 'Virtu Financial'
}
const customGreenhouse = {
  stripe: ['Stripe','stripe.com'], airbnb: ['Airbnb','careers.airbnb.com'],
  brex: ['Brex','www.brex.com'], databricks: ['Databricks','databricks.com'],
  duolingo: ['Duolingo','careers.duolingo.com'], instacart: ['Instacart','instacart.careers'],
  lyft: ['Lyft','app.careerpuck.com'], samsara: ['Samsara','www.samsara.com'],
  waymo: ['Waymo','careers.withwaymo.com']
}
const ashby = { '1password':'1Password', amplitude:'Amplitude', notion:'Notion', openai:'OpenAI', plaid:'Plaid', snowflake:'Snowflake' }
const lever = { palantir:'Palantir Technologies', spotify:'Spotify' }
export const sources = Object.freeze({
  ...hostedGreenhouse, ...Object.fromEntries(Object.entries(customGreenhouse).map(([k,[name]])=>[k,name])),
  ...ashby, ...lever, ...Object.fromEntries(Object.entries(extraBoards).map(([k,row])=>[k,row[0]]))
})
export const compatibleCompanies = Object.freeze([...Object.values(hostedGreenhouse),...Object.values(extraBoards).filter(([,v,s,t,h])=>
 (v==='greenhouse'&&!h&&/^[A-Za-z0-9_-]+$/.test(s))||((v==='ashby'||v==='lever')&&t>0&&t<=100&&/^[A-Za-z0-9_-]+$/.test(s))).map(r=>r[0])].sort())
export function provider(board){
  if (!Object.hasOwn(sources,board)) throw Error('Unknown board')
  if (Object.hasOwn(extraBoards,board)) return extraBoards[board][1]
  if (Object.hasOwn(ashby,board)) return 'ashby'
  return Object.hasOwn(lever,board) ? 'lever' : 'greenhouse'
}
export const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export function validJobKey(key){
  if (typeof key!=='string') return false
  const [board,id,...rest]=key.split(':')
  if(rest.length||!id||!Object.hasOwn(sources,board))return false
  const v=provider(board)
  if(v==='workday')return /^[a-zA-Z0-9_-]{1,100}$/.test(id)
  if(v==='smartrecruiters')return /^[1-9]\d{0,19}$/.test(id)
  return v==='greenhouse'?/^[1-9]\d{0,14}$/.test(id):uuidPattern.test(id)
}
export function greenhouseLink(board,job){
  if (board==='stripe') return 'https://stripe.com/jobs/search?gh_jid='+job.id
  const host=customGreenhouse[board]?.[1]||extraBoards[board]?.[4]
  if (host && job.absolute_url){
    try {
      const u=new URL(job.absolute_url)
      if(u.origin==='https://'+host && !u.username && !u.password) return u.href
    } catch {}
  }
  return 'https://job-boards.greenhouse.io/'+upstreamSlug(board)+'/jobs/'+job.id
}
