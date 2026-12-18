// No pattern matching on isolated words such as "privacy" or "agree".
export const privacyOptions={
 processing:'Allow data use solely to evaluate this application when the form asks for that specific purpose. Acknowledge the Twilio and Monster Energy processing statements below. This does not confirm I have read a notice.',
 noMarketing:'Choose No for supported recruiting marketing email opt-ins.',
 noTexts:'Choose No for supported recruiting text message opt-ins.'
}
export const processingPolicies={
 twilio:{label:'By clicking the "Acknowledge" button, you acknowledge that Twilio processes data in accordance with the Twilio Applicant Privacy Policy.',choice:'Acknowledge',link:'https://www.twilio.com/en-us/legal/privacy/Global-Applicant-Privacy-Notice',title:'Twilio Applicant Privacy Policy',checkbox:true},
 monsterenergy:{label:'By submitting this application, I acknowledge that Monster Energy will process my personal information as described in its Privacy Policy (linked below).',choice:'Acknowledged',link:'https://www.monsterenergy.com/privacy-policy',title:'Privacy Policy'}
}
export const waitingNotice='Only a privacy notice remains. Review it once for matching roles.'
export function preferences(v){
 return Object.fromEntries(Object.keys(privacyOptions).map(k=>[k,v[k]===true]))
}
