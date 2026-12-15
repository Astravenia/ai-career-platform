// Public refresh priority only. Never use this to authorize an application.
const seniorOrIntern=/\b(?:vp|svp|evp|avp|vice[ -]president|principal|director|manager|lead|sr|senior|staff|head|chief|distinguished|interns?|internships?|co[ -]?op)\b/i
const targets=/\b(?:analyst|analytics|machine learning|data scien(?:ce|tist)|applied scientist|ml engineer|business intelligence)\b/i
const unrelatedDomain=/\b(?:security operations|cyber[ -]?security|cleaning lab|laboratory)\b/i
const explicitDataRole=/\b(?:data analyst|data scientist|analytics engineer|ml engineer|machine learning engineer)\b/i
export const target=j=>targets.test(j.title)&&!seniorOrIntern.test(j.title)&&(!unrelatedDomain.test(j.title)||explicitDataRole.test(j.title))
