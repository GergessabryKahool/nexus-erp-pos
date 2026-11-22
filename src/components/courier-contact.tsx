type Props={label:string;name?:string|null;phones:(string|null|undefined)[]};
export default function CourierContact({label,name,phones}:Props){
 const numbers=[...new Set(phones.map(phone=>phone?.trim()).filter((phone):phone is string=>Boolean(phone)))];
 return <div className="courier-contact"><strong>{label}</strong>{name&&<small>{name}</small>}
 {numbers.length?numbers.map(phone=>{
  const dial=phone.replace(/[\s()\-]/g,'');
  return <small key={phone}>{/^\+?\d{6,25}$/.test(dial)?<a href={'tel:'+dial} aria-label={'اتصل بالمندوب على '+phone}><bdi dir="ltr">{phone}</bdi></a>:<bdi dir="ltr">{phone}</bdi>}</small>;
 }):<small>رقم التليفون غير متاح بعد</small>}</div>;
}
