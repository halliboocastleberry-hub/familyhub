// Reusable phone formatting; no account or storage dependencies.
const digits = v => String(v??'').replace(/\D/g,'');
const allowed = v => /^[+\d().\s-]*$/.test(v)&&!v.slice(1).includes('+');
export function normalizePhone(value){
 const raw=String(value??'').trim();if(!raw)return '';if(!allowed(raw))return null;
 const d=digits(raw);if(raw.startsWith('+')&&!raw.startsWith('+1'))return /^[1-9]\d{6,14}$/.test(d)?'+'+d:null;
 const n=d.length===11&&d.startsWith('1')?d.slice(1):d;
 return /^[2-9]\d{2}[2-9]\d{6}$/.test(n)&&(!raw.startsWith('+')||d.length===11)?'+1'+n:null;
}
export function formatPhone(value){
 const raw=String(value??'').trim(),d=digits(raw),n=d.length===11&&d.startsWith('1')?d.slice(1):d;
 return (!raw.startsWith('+')||raw.startsWith('+1'))&&allowed(raw)&&n.length===10?'('+n.slice(0,3)+') '+n.slice(3,6)+'-'+n.slice(6):raw;
}
export function formatPhoneInput(value){
 const raw=String(value??'');if(!allowed(raw)||raw.startsWith('+'))return raw;
 const d=digits(raw);if(d.length>10||d.length<=3)return d;
 return '('+d.slice(0,3)+') '+d.slice(3,6)+(d.length>6?'-'+d.slice(6):'');
}
export function initials(name){return String(name??'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()||'?';}
