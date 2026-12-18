import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fillPage} from '../workday-helper/apply.mjs'
const {JSDOM}=createRequire(import.meta.url)('jsdom')
test('Only approved, empty, visible and unique contact fields change',()=>{
 const url='https://jobs.lever.co/example/11111111-1111-4111-8111-111111111111/apply'
 const {window:w}=new JSDOM('<input aria-label="Email" type="email"><input aria-label="Last name" value="mine"><input aria-label="First name"><input aria-label="First name"><input name="reference" aria-label="Phone"><input type="checkbox" aria-label="Agree"><input aria-label="Visa"><input aria-label="GitHub URL" type="url"><input aria-label="City" hidden>',{url})
 const contact={email:'alex@example.org',first:'Alex',last:'Student',github:'https://github.com/alex',phone:'2065550102',city:'Example'}
 w.HTMLElement.prototype.getClientRects=()=>[{}]
 const fill=Function('document','location','HTMLInputElement','Event','return ('+fillPage.toString()+')')(w.document,w.location,w.HTMLInputElement,w.Event)
 const find=s=>w.document.querySelector(s)
 const {choices}=fill({contact},url,[])
 assert.deepEqual(choices.map(x=>x.name),['email','github'])
 assert.equal(find('[type=email]').value,'')
 assert.ok(fill({contact},url+'1',choices).error)
 assert.equal(fill({contact},url,[choices[0]]).filled,1)
 assert.equal(find('[type=email]').value,contact.email)
 assert.equal(find('[type=url]').value,'')
 assert.equal(find('[value=mine]').value,'mine')
 assert.equal(find('[type=checkbox]').checked,false)
 w.close()
})

test('Lever required markers preserve exact labels and user choices',()=>{
 const url='https://jobs.lever.co/example/11111111-1111-4111-8111-111111111111/apply'
 const {window:w}=new JSDOM('<input name="name" aria-label="Full name ✱"><input type="email" aria-label="Email✱"><input aria-label="Reference full name ✱"><input type="email" aria-label="Confirm email ✱"><input type="checkbox" aria-label="Consent ✱">',{url})
 w.HTMLElement.prototype.getClientRects=()=>[{}]
 const fill=Function('document','location','HTMLInputElement','Event','return ('+fillPage.toString()+')')(w.document,w.location,w.HTMLInputElement,w.Event)
 const contact={name:'Test Student',email:'student@example.org'}
 const {choices,filled}=fill({contact},url,[])
 assert.equal(filled,0)
 assert.deepEqual(choices.map(x=>x.name),['name','email'])
 assert.equal(fill({contact},url,[choices[1]]).filled,1)
 const fields=[...w.document.querySelectorAll('input')]
 assert.deepEqual(fields.slice(0,4).map(x=>x.value),['',contact.email,'',''])
 assert.equal(fields[4].checked,false)
 w.close()
})
