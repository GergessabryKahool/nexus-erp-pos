import { writeFile, mkdir } from 'node:fs/promises';
process.loadEnvFile('.env.local');
const base='http://127.0.0.1:3000';
const results=[];
const health=await fetch(base+'/api/health',{signal:AbortSignal.timeout(5000)});results.push({path:'/api/health',status:health.status});
const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:process.env.SEED_ADMIN_PASSWORD}),signal:AbortSignal.timeout(10000)});
results.push({path:'/api/auth/login',status:login.status});
if(login.ok){
  const cookie=login.headers.get('set-cookie').split(';')[0];
  for(const path of ['/','/backend','/customer','/customer/login','/book','/reviews','/manage/customer-reviews','/api/customer/auth','/api/resources/branches','/api/resources/warehouses','/api/transfers','/api/public/reservations','/api/public/reviews']){
    const response=await fetch(base+path,{headers:{Cookie:cookie},signal:AbortSignal.timeout(20000)});results.push({path,status:response.status});
  }
  for(const path of ['/api/me','/api/bootstrap','/api/dashboard','/api/products','/api/purchases/orders','/api/shifts','/api/notifications','/api/finance/summary','/api/online','/api/inventory/workspace','/api/resources/stock-counts','/api/resources/applicants','/api/resources/reservations','/api/resources/recipes','/api/actions/hr-checkin','/api/actions/reservation-create','/api/admin/backup']){
    const response=await fetch(base+path,{headers:{Cookie:cookie},signal:AbortSignal.timeout(10000)});results.push({path,status:response.status});
  }
}
await mkdir('review-results',{recursive:true});await writeFile('review-results/local-smoke.json',JSON.stringify({at:new Date().toISOString(),results},null,2));
for(const row of results)console.log(`${row.status} ${row.path}`);
if(results.some(row=>row.status!==200))process.exitCode=1;
