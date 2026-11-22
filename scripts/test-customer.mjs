import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';

export async function testCustomer({request,check,database,main,warehouse,unit}) {
  const suffix=randomBytes(4).toString('hex'),phone='+15558674321';
  const customer=(await request('/api/resources/customers',{code:`PORTAL-${suffix}`,name:'Portal customer',phone,credit_limit:0,active:true},201)).data;
  const product=(await request('/api/products',{sku:`PORTAL-${suffix}`,name:'Portal fixture',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:20,cost:5,taxRate:0},201)).data;
  await request('/api/inventory/movements',{productId:product.id,warehouseId:warehouse.id,unitId:unit.id,quantity:2,unitCost:5,movementType:'RECEIPT'},201);
  const sale=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,customerId:customer.id,requestKey:randomUUID(),items:[{productId:product.id,unitId:unit.id,quantity:1}],payments:[{method:'CARD',amount:20}]},201)).data;
  const otherSale=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,requestKey:randomUUID(),items:[{productId:product.id,unitId:unit.id,quantity:1}],payments:[{method:'CARD',amount:20}]},201)).data;
  let cookie;
  await check('customer OTP logs in once with a secure cookie; account and receipts show only owned purchases',async()=>{
    assert.equal((await request('/api/customer/auth',undefined,200,'GET','')).data.messageDeliveryConfigured,false);
    await request('/api/customer/account',undefined,401,'GET','');
    await request('/api/customer/auth',{action:'request',phone},200,'POST','');
    // Test-only outbox read; no external SMS provider is contacted.
    const message=(await database.query("SELECT message FROM customer_message_outbox WHERE phone_normalized='15558674321' AND source_type='customer-otp' ORDER BY created_at DESC LIMIT 1")).rows[0].message;
    const code=message.match(/\b\d{6}\b/)[0];
    const logged=await request('/api/customer/auth',{action:'verify',phone,code},200,'POST','');
    const header=logged.response.headers.get('set-cookie');assert.match(header,/HttpOnly/i);assert.match(header,/Secure/i);cookie=header.split(';')[0];
    await request('/api/customer/auth',{action:'verify',phone,code},400,'POST','');
    const account=(await request('/api/customer/account',undefined,200,'GET',cookie)).data;
    assert.deepEqual(account.orders.map(row=>row.id),[sale.id]);
    const receipt=(await request(`/api/customer/receipts/${sale.id}`,undefined,200,'GET',cookie)).data;
    assert.equal(Number(receipt.total),20);assert.equal(receipt.items.length,1);
    await request(`/api/customer/receipts/${otherSale.id}`,undefined,404,'GET',cookie);
  });
  await check('customer reviews require an owned sale and moderation before public visibility',async()=>{
    await request('/api/customer/account',{action:'review',saleId:otherSale.id,rating:5,comment:'Not owned'},400,'POST',cookie);
    const comment=`Portal review ${suffix}`;
    const review=(await request('/api/customer/account',{action:'review',saleId:sale.id,rating:5,comment},201,'POST',cookie)).data;
    assert.equal(review.status,'PENDING');
    await request('/api/customer/account',{action:'review',saleId:sale.id,rating:5,comment},409,'POST',cookie);
    assert.ok(!(await request('/api/public/reviews',undefined,200,'GET','')).data.reviews.some(row=>row.comment===comment));
    await request('/api/customer/reviews',{id:review.id,status:'APPROVED'},200,'PATCH');
    assert.ok((await request('/api/public/reviews',undefined,200,'GET','')).data.reviews.some(row=>row.comment===comment));
    await request('/api/customer/reviews',{id:review.id,status:'REJECTED'},400,'PATCH');
  });
  await check('customer gift-card claims persist without exposing bearer codes and logout revokes the session',async()=>{
    const gift=(await request('/api/actions/gift-issue',{branchId:main.id,value:100,method:'CARD',requestKey:randomUUID()},201)).data;
    assert.ok(gift.giftCode);
    await request('/api/customer/account',{action:'link-gift-card',code:gift.giftCode},200,'POST',cookie);
    await request('/api/customer/account',{action:'link-gift-card',code:gift.giftCode},200,'POST',cookie);
    const account=(await request('/api/customer/account',undefined,200,'GET',cookie)).data;
    assert.equal(account.giftCards.length,1);assert.equal(Number(account.giftCards[0].balance),100);
    assert.ok(!JSON.stringify(account).includes(gift.giftCode));
    await request('/api/customer/auth',{action:'logout'},200,'POST',cookie);
    await request('/api/customer/account',undefined,401,'GET',cookie);
  });
}
