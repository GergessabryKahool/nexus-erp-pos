import type { PoolClient } from 'pg';
import { postInventoryMovement } from '../src/lib/domain/inventory';
import { deviceDetails,deviceIdentifiers } from '../src/lib/domain/device-details';
export const preservePhoneShopTables=['schema_migrations','users','roles','permissions','role_permissions','user_roles','user_permission_grants','backend_access_settings','backend_access_attempts','password_reset_requests','branches','warehouses','warehouse_locations','cash_registers','units','unit_conversions','settings','user_preferences','system_profiles','accounts','taxes','carrier_locations','shipping_rates','online_alert_settings','sales_commission_rules'];
// Synthetic TAC 00000000, deliberately not a manufacturer/device identity.
function demoImei(index:number){const body='00000000'+String(index).padStart(6,'0');let sum=0;for(let i=0;i<14;i++){let digit=Number(body[i])*(i%2?2:1);sum+=digit>9?digit-9:digit;}return body+String((10-sum%10)%10);}
export function phoneShopCatalog(){
 const rows:Record<string,any>[]=[];
 const models=[['Apple','iPhone 11',12500],['Apple','iPhone 12',16000],['Apple','iPhone 13',21000],['Apple','iPhone 14',26000],['Apple','iPhone 15',33000],['Samsung','Galaxy A15',7500],['Samsung','Galaxy A25',11500],['Samsung','Galaxy S23',28000],['Samsung','Galaxy S24',34000],['Xiaomi','Redmi Note 13',9500],['OPPO','Reno 11',18000],['realme','C67',8500]];
 const colors=['أسود','أبيض','أزرق','أخضر','بنفسجي'];
 for(let i=0;i<60;i++){const [brand,model,price]=models[Math.floor(i/5)],storage=[128,256,128,256,128][i%5],used=i%3===0;rows.push({sku:`DEMO-PH-${String(i+1).padStart(3,'0')}`,name:`${brand} ${model} ${storage}GB ${colors[i%5]} — ${used?'مستعمل':'جديد'} (تجريبي)`,category:'تليفونات',price:Number(price)+(storage===256?2000:0)-(used?2000:0),quantity:1,device:{type:'PHONE',condition:used?'USED':'NEW',serial:`DEMO-PHONE-${String(i+1).padStart(5,'0')}`,imei1:demoImei(i+1),imei2:demoImei(i+1001),brand,model,color:colors[i%5],storageGb:storage,batteryHealth:used?85+i%10:100,warrantyMonths:used?3:12,accessories:'بيانات تجريبية؛ استبدلها بفحص وملحقات الجهاز الحقيقي قبل الاستخدام التجاري.'}});}
 for(let i=0;i<10;i++)rows.push({sku:`DEMO-DEV-${i+1}`,name:`${i<5?'تابلت للتدريب':'لابتوب للتدريب'} ${i+1} — ${colors[i%5]} (تجريبي)`,category:'أجهزة',price:i<5?9000+i*1000:16000+i*1000,quantity:1,device:{type:'DEVICE',condition:'NEW',serial:`DEMO-DEVICE-${i+1}`,brand:'Demo',model:`Training ${i+1}`,color:colors[i%5],storageGb:i<5?128:512,ramGb:i<5?6:16,warrantyMonths:12}});
 const accessories=['شاحن USB-C 20W','شاحن USB-C 25W','شاحن سريع 33W','كابل USB-C','كابل Lightning','كابل USB-C إلى USB-C','باور بانك 10000','باور بانك 20000','سماعة سلكية','سماعة Bluetooth','سماعة رأس','جراب iPhone 11','جراب iPhone 12','جراب iPhone 13','جراب iPhone 14','جراب iPhone 15','جراب Galaxy A15','جراب Galaxy A25','اسكرينة iPhone','اسكرينة Samsung','حامل سيارة','حامل مكتب','وصلة OTG','قارئ كروت','كارت ذاكرة 64GB','كارت ذاكرة 128GB','فلاشة 64GB','ماوس لاسلكي','كيبورد','حقيبة لابتوب'];
 accessories.forEach((name,i)=>rows.push({sku:`DEMO-ACC-${String(i+1).padStart(3,'0')}`,name:name+' (تجريبي)',category:'إكسسوارات',price:100+(i%8)*75,quantity:30,device:{type:'GENERAL',condition:'NEW'}}));return rows;
}
export async function phoneShopResetPlan(client:PoolClient){
 const tables=(await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>r.tablename as string);
 const targets=tables.filter(t=>!preservePhoneShopTables.includes(t));
 const blockers=(await client.query(`SELECT child.relname AS child,parent.relname AS parent FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid JOIN pg_class parent ON parent.oid=c.confrelid JOIN pg_namespace n ON n.oid=child.relnamespace WHERE c.contype='f' AND n.nspname='public' AND child.relname=ANY($1::text[]) AND parent.relname=ANY($2::text[])`,[preservePhoneShopTables,targets])).rows;
 if(blockers.length)throw new Error('Preserved tables depend on reset data: '+JSON.stringify(blockers));
 return {targets,preserved:tables.filter(t=>preservePhoneShopTables.includes(t)),catalogCount:phoneShopCatalog().length};
}
export async function resetPhoneShop(client:PoolClient){
 const plan=await phoneShopResetPlan(client);
 const owner=(await client.query("SELECT u.id,u.username,u.display_name FROM users u WHERE u.active AND EXISTS(SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=u.id AND p.code='system.admin') ORDER BY (u.username='admin') DESC,u.created_at LIMIT 1")).rows[0];if(!owner)throw new Error('An active administrator is required.');
 const unit=(await client.query("SELECT id FROM units WHERE code='pcs' AND active")).rows[0];if(!unit)throw new Error('Piece unit missing.');
 const stores=(await client.query("SELECT w.id,b.code FROM warehouses w JOIN branches b ON b.id=w.branch_id WHERE w.active AND b.active ORDER BY (b.code='MAIN') DESC,b.code,w.name")).rows;if(!stores.length)throw new Error('No active warehouses.');
 const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
 await client.query('TRUNCATE TABLE '+plan.targets.map(t=>'public.'+quote(t)).join(',')+' RESTART IDENTITY');
 await client.query("UPDATE user_preferences SET value=value-'heldSales'");
 await client.query("INSERT INTO online_couriers(branch_id,name,provider_code) SELECT id,'Turbo — شركة الشحن','TURBO' FROM branches WHERE active");
 const categories=new Map<string,string>();for(const name of ['تليفونات','أجهزة','إكسسوارات'])categories.set(name,(await client.query('INSERT INTO product_categories(code,name) VALUES($1,$2) RETURNING id',['DEMO-CAT-'+categories.size,name])).rows[0].id);
 const catalog=phoneShopCatalog();for(let i=0;i<catalog.length;i++){
  const p=catalog[i],device=deviceDetails(p.device),cost=Math.round(p.price*0.75),id=(await client.query("INSERT INTO products(sku,name,description,category_id,inventory_unit_id,purchase_unit_id,sales_unit_id,tax_rate,weighted,track_inventory,track_batches,storage_condition,device_details,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$5,$5,0,false,true,false,'AMBIENT',$6,$7,$7) RETURNING id",[p.sku,p.name,'بيانات تدريبية فقط: الأسعار والمواصفات والسيريال وIMEI مولدة وليست بيانات أجهزة فعلية.',categories.get(p.category),unit.id,JSON.stringify(device),owner.id])).rows[0].id;
  await client.query('INSERT INTO product_prices(product_id,unit_id,price,cost) VALUES($1,$2,$3,$4)',[id,unit.id,p.price,cost]);
  await client.query("INSERT INTO product_barcodes(product_id,unit_id,code,symbology,primary_barcode) VALUES($1,$2,$3,'CODE128',true)",[id,unit.id,p.sku]);
  for(const [kind,value] of deviceIdentifiers(device))await client.query('INSERT INTO product_device_identifiers(product_id,kind,value) VALUES($1,$2,$3)',[id,kind,value]);
  const store=i<60?stores.find(s=>s.code===['MAIN','MAHATTA','GAMAL'][Math.floor(i/20)])||stores[0]:stores[0];
  await postInventoryMovement(client,{warehouseId:store.id,productId:id,unitId:unit.id,quantity:p.quantity,direction:'IN',movementType:'OPENING',unitCost:cost,referenceType:'demo_phone_shop',actorId:owner.id,notes:'رصيد افتتاحي تجريبي'});
 }
 for(let i=1;i<=3;i++){await client.query('INSERT INTO customers(code,name) VALUES($1,$2)',[`DEMO-CUSTOMER-${i}`,`عميل تجريبي ${i}`]);await client.query('INSERT INTO suppliers(code,name) VALUES($1,$2)',[`DEMO-SUPPLIER-${i}`,`مورد تجريبي ${i}`]);}
 await client.query("INSERT INTO audit_logs(user_id,action,entity_type,after_data) VALUES($1,'DEMO_PHONE_SHOP_RESET','system',$2)",[owner.id,JSON.stringify({products:100,phones:60,devices:10,accessories:30,syntheticIdentifiers:true,preserved:plan.preserved})]);
 return {products:100,phones:60,devices:10,accessories:30};
}
