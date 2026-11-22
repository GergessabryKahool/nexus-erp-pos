import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { amount, moveDrawer, paymentAccount, postJournal } from '@/lib/domain/ledger';
export const giftCodeHash=(code:string)=>createHash('sha256').update(code.trim().toUpperCase()).digest('hex');

export async function loyaltyAccount(client:PoolClient,branchId:string,customerId:string){
  await client.query('INSERT INTO loyalty_accounts(branch_id,customer_id) VALUES($1,$2) ON CONFLICT(branch_id,customer_id) DO NOTHING',[branchId,customerId]);
  return(await client.query('SELECT * FROM loyalty_accounts WHERE branch_id=$1 AND customer_id=$2 FOR UPDATE',[branchId,customerId])).rows[0];
}
export async function earnPoints(client:PoolClient,branchId:string,customerId:string|null|undefined,saleId:string,total:number){
  if(!customerId)return 0;
  const program=(await client.query('SELECT points_per_currency FROM loyalty_programs WHERE branch_id=$1 AND active',[branchId])).rows[0];
  const points=Math.floor(total*Number(program?.points_per_currency||0));if(!points)return 0;
  if(points>2147483647)throw new Error('VALIDATION:Loyalty points exceed the allowed range.');
  const account=await loyaltyAccount(client,branchId,customerId);
  await client.query("INSERT INTO loyalty_movements(account_id,points,kind,reference_id) VALUES($1,$2,'EARN',$3)",[account.id,points,saleId]);
  await client.query('UPDATE loyalty_accounts SET balance=balance+$2,lifetime_earned=lifetime_earned+$2 WHERE id=$1',[account.id,points]);
  await client.query('UPDATE sales SET loyalty_points=$2 WHERE id=$1',[saleId,points]);return points;
}
export async function reversePoints(client:PoolClient,saleId:string,returnId:string){
  const sale=(await client.query('SELECT branch_id,customer_id,subtotal,discount_total,loyalty_points,points_reversed FROM sales WHERE id=$1 FOR UPDATE',[saleId])).rows[0];
  if(!sale.customer_id||!sale.loyalty_points)return;
  const total=Number((await client.query("SELECT COALESCE(SUM(ri.amount-si.tax_total*ri.quantity/si.quantity),0) AS total FROM return_items ri JOIN returns r ON r.id=ri.return_id JOIN sale_items si ON si.id=ri.sale_item_id WHERE r.sale_id=$1 AND r.status='COMPLETED'",[saleId])).rows[0].total);
  const target=Math.min(sale.loyalty_points,Math.floor(sale.loyalty_points*total/(Number(sale.subtotal)-Number(sale.discount_total))));const delta=target-sale.points_reversed;if(delta<=0)return;
  const account=await loyaltyAccount(client,sale.branch_id,sale.customer_id);
  let availableBalance=Math.max(0,Math.floor(Number(account.balance)));
  if(availableBalance<delta){
    // Reclaim unspent reward coupons before giving up on earned-point clawback.
    const unusedCoupons=(await client.query<{id:string;points_spent:number}>("SELECT id,points_spent FROM reward_coupons WHERE branch_id=$1 AND customer_id=$2 AND status='AVAILABLE' ORDER BY created_at DESC,id DESC FOR UPDATE",[sale.branch_id,sale.customer_id])).rows;
    for(const coupon of unusedCoupons){
      if(availableBalance>=delta)break;
      const pts=Math.max(0,Math.floor(Number(coupon.points_spent)));
      await client.query("UPDATE reward_coupons SET status='CANCELLED' WHERE id=$1",[coupon.id]);
      if(pts>0){
        await client.query('UPDATE loyalty_accounts SET balance=balance+$2 WHERE id=$1',[account.id,pts]);
        await client.query("INSERT INTO loyalty_movements(account_id,points,kind,reference_id) VALUES($1,$2,'REFUND_REWARD',$3)",[account.id,pts,coupon.id]);
        availableBalance+=pts;
      }
    }
  }
  const reversible=Math.min(delta,availableBalance);
  if(reversible<=0)return;
  await client.query('UPDATE loyalty_accounts SET balance=GREATEST(0,balance-$2) WHERE id=$1',[account.id,reversible]);
  await client.query("INSERT INTO loyalty_movements(account_id,points,kind,reference_id) VALUES($1,$2,'RETURN',$3)",[account.id,-reversible,returnId]);
  await client.query('UPDATE sales SET points_reversed=$2 WHERE id=$1',[saleId,sale.points_reversed+reversible]);
}
export async function redeemReward(client:PoolClient,branchId:string,customerId:string,rewardId:string){
  if(!(await client.query('SELECT 1 FROM customers WHERE id=$1 AND active',[customerId])).rowCount)throw new Error('VALIDATION:Active customer was not found.');
  const reward=(await client.query('SELECT * FROM loyalty_rewards WHERE id=$1 AND branch_id=$2 AND active FOR KEY SHARE',[rewardId,branchId])).rows[0];
  if(!reward)throw new Error('VALIDATION:This reward is unavailable for the branch.');const account=await loyaltyAccount(client,branchId,customerId);
  if(account.balance<reward.points_cost)throw new Error('VALIDATION:Insufficient loyalty points.');
  const coupon=(await client.query('INSERT INTO reward_coupons(branch_id,customer_id,reward_id,amount,points_spent) VALUES($1,$2,$3,$4,$5) RETURNING id',[branchId,customerId,rewardId,reward.discount_amount,reward.points_cost])).rows[0];
  await client.query('UPDATE loyalty_accounts SET balance=balance-$2 WHERE id=$1',[account.id,reward.points_cost]);
  await client.query("INSERT INTO loyalty_movements(account_id,points,kind,reference_id) VALUES($1,$2,'REDEEM',$3)",[account.id,-reward.points_cost,coupon.id]);
  return{id:coupon.id,couponId:coupon.id,discount:Number(reward.discount_amount)};
}
export async function issueGiftCard(client:PoolClient,input:{branchId:string;value:number;method:string;expiresOn?:string|null},actorId:string){
  if(!['CASH','CARD','BANK','WALLET'].includes(input.method)||input.value<=0)throw new Error('VALIDATION:Choose a funded payment method and positive amount.');
  if(input.expiresOn&&(await client.query("SELECT $1::date < (now() AT TIME ZONE 'Africa/Cairo')::date AS expired",[input.expiresOn])).rows[0].expired)throw new Error('VALIDATION:A new gift card cannot already be expired.');
  const code='GFT-'+randomBytes(16).toString('hex').toUpperCase();
  const card=(await client.query('INSERT INTO gift_cards(branch_id,code_hash,masked_code,initial_amount,balance,expires_on,created_by) VALUES($1,$2,$3,$4,$4,$5,$6) RETURNING id',[input.branchId,giftCodeHash(code),'•••• '+code.slice(-6),amount(input.value),input.expiresOn||null,actorId])).rows[0];
  if(input.method==='CASH')await moveDrawer(client,input.branchId,actorId,input.value,'gift_issue',card.id);
  await client.query("INSERT INTO gift_card_movements(gift_card_id,amount,kind,reference_id) VALUES($1,$2,'ISSUE',$1)",[card.id,input.value]);
  await postJournal(client,{branchId:input.branchId,actorId,source:'gift_issue',sourceId:card.id,memo:'إصدار بطاقة هدية',lines:[{code:paymentAccount(input.method),debit:input.value},{code:'SYS-GIFT',credit:input.value}]});
  return{id:card.id,giftCode:code,balance:input.value};
}
export async function spendGiftCard(client:PoolClient,branchId:string,code:string,value:number,saleId:string){
  const card=(await client.query("SELECT *,expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'Africa/Cairo')::date AS valid_date FROM gift_cards WHERE code_hash=$1 AND branch_id=$2 FOR UPDATE",[giftCodeHash(code),branchId])).rows[0];
  if(!card||!card.active||!card.valid_date)throw new Error('VALIDATION:Gift card is invalid, expired, or unavailable in this branch.');
  if(Number(card.balance)<value)throw new Error('VALIDATION:Insufficient gift card balance.');
  await client.query('UPDATE gift_cards SET balance=balance-$2 WHERE id=$1',[card.id,value]);
  await client.query("INSERT INTO gift_card_movements(gift_card_id,amount,kind,reference_id) VALUES($1,$2,'SALE',$3)",[card.id,-value,saleId]);return card;
}
