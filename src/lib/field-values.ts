import type { ResourceField } from '@/lib/server/resources';
export function initialFieldValue(field:ResourceField,lookups:Record<string,{id:string}[]>={}){
 if(field.default!==undefined)return field.default;
 if(field.type==='boolean')return true;
 if(field.type==='number')return Math.max(0,field.min||0);
 if(field.type==='date'&&field.required){const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);}
 if(field.options)return field.options[0]||'';
 if(field.reference)return field.required?lookups[field.reference]?.[0]?.id||'':'';
 return '';
}
