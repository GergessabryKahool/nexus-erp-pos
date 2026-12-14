import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import { getDb,transaction } from '../src/lib/server/db';
import { resetPhoneShop,phoneShopCatalog } from './phone-shop-fixture';
const database=new URL(process.env.DATABASE_URL||'').pathname.slice(1);
if(!/^gerges_review_\d+_[a-f0-9]{8}$/.test(database))throw new Error('Only isolated review databases may run this fixture test.');
async function run(){
 const fingerprint=async()=>createHash('sha256').update(JSON.stringify((await getDb().query('SELECT * FROM users ORDER BY id')).rows)).digest('hex');
 const before=await fingerprint();const branchCount=(await getDb().query('SELECT count(*)::int AS n FROM branches')).rows[0].n;
 await transaction(resetPhoneShop);assert.equal(await fingerprint(),before);assert.equal((await getDb().query('SELECT count(*)::int AS n FROM branches')).rows[0].n,branchCount);
 assert.equal((await getDb().query('SELECT count(*)::int AS n FROM products')).rows[0].n,100);
 assert.equal((await getDb().query('SELECT count(*)::int AS n FROM sales')).rows[0].n,0);
 assert.equal((await getDb().query('SELECT sum(quantity)::int AS n FROM inventory_balances')).rows[0].n,970);
 assert.equal((await getDb().query("SELECT count(*)::int AS n FROM product_device_identifiers WHERE kind='IMEI'")).rows[0].n,120);
 assert.equal((await getDb().query('SELECT count(*)::int AS n FROM (SELECT j.id FROM journal_entries j JOIN journal_lines l ON l.journal_entry_id=j.id GROUP BY j.id HAVING abs(sum(l.debit-l.credit))>0.0001) q')).rows[0].n,0);
 const ids=phoneShopCatalog().flatMap(p=>[p.device.imei1,p.device.imei2].filter(Boolean));assert.equal(new Set(ids).size,120);
 // A second reset should produce the same counts, never additive duplicate stock.
 await transaction(resetPhoneShop);assert.equal((await getDb().query('SELECT count(*)::int AS n FROM products')).rows[0].n,100);assert.equal(await fingerprint(),before);
 console.log('PASS isolated demo reset: 100 products, 970 units, unique synthetic identifiers, balanced opening journals, accounts and branches preserved.');
}
run().catch(error=>{console.error(error instanceof Error?error.message:'Fixture failed');process.exitCode=1;}).finally(()=>getDb().end());
