import type { PoolClient } from 'pg';

export const amount = (value:number) => Number(value.toFixed(4));
export const paymentAccount = (method:string) => ({CASH:'SYS-CASH',CARD:'SYS-CARD',BANK:'SYS-BANK',WALLET:'SYS-WALLET',CREDIT:'SYS-AR',GIFT:'SYS-GIFT',COURIER:'SYS-COURIER'} as Record<string,string>)[method];
export type LedgerLine={code?:string;accountId?:string;debit?:number;credit?:number};
export async function postJournal(client:PoolClient,input:{branchId:string;actorId?:string;source:string;sourceId:string;memo:string;date?:string;lines:LedgerLine[]}){
  const lines=input.lines.map(line=>({...line,debit:amount(line.debit||0),credit:amount(line.credit||0)})).filter(line=>line.debit||line.credit);
  if(!lines.length)return null;
  if(lines.some(line=>!Number.isFinite(line.debit)||!Number.isFinite(line.credit)||line.debit<0||line.credit<0||(line.debit>0&&line.credit>0)))throw new Error('VALIDATION:Invalid ledger amount.');
  const diff=amount(lines.reduce((sum,line)=>sum+line.debit-line.credit,0));
  if(Math.abs(diff)>0.0001)throw new Error('VALIDATION:Journal debits and credits do not balance.');
  if(diff!==0)lines.push({code:'SYS-ROUNDING',debit:Math.max(-diff,0),credit:Math.max(diff,0)});
  const queryCodes=lines.map(line=>line.code).filter(Boolean) as string[];
  if(queryCodes.includes('SYS-ROUNDING')&&!queryCodes.includes('SYS-PURCHASE-VAR'))queryCodes.push('SYS-PURCHASE-VAR');
  const accounts=(await client.query('SELECT id,code FROM accounts WHERE active AND (code=ANY($1::text[]) OR id=ANY($2::uuid[])) ORDER BY id FOR KEY SHARE',[queryCodes,lines.map(line=>line.accountId).filter(Boolean)])).rows;
  const resolved=lines.map(line=>{const account=accounts.find(row=>line.accountId?row.id===line.accountId:row.code===line.code)||(line.code==='SYS-ROUNDING'?accounts.find(row=>row.code==='SYS-PURCHASE-VAR'):undefined);if(!account)throw new Error('VALIDATION:A required ledger account is missing or inactive.');return{...line,accountId:account.id};});
  const previous=(await client.query("SELECT id FROM journal_entries WHERE reference_type=$1 AND reference_id=$2 AND status='POSTED'",[input.source,input.sourceId])).rows[0];
  if(previous)return previous.id as string;
  const id=(await client.query("INSERT INTO journal_entries(entry_number,branch_id,entry_date,status,reference_type,reference_id,memo,created_by,posted_by,posted_at) VALUES('JRN-'||gen_random_uuid(),$1,COALESCE($2::date,(now() AT TIME ZONE 'Africa/Cairo')::date),'POSTED',$3,$4,$5,$6,$6,now()) RETURNING id",[input.branchId,input.date||null,input.source,input.sourceId,input.memo,input.actorId||null])).rows[0].id;
  for(const line of resolved)await client.query('INSERT INTO journal_lines(journal_entry_id,account_id,debit,credit) VALUES($1,$2,$3,$4)',[id,line.accountId,line.debit,line.credit]);
  await client.query("UPDATE bank_reconciliations SET status='DRAFT',invalidated_at=now() WHERE status='COMPLETED' AND branch_id=$1 AND statement_date>=COALESCE($2::date,(now() AT TIME ZONE 'Africa/Cairo')::date) AND bank_id IN (SELECT id FROM banks WHERE account_id=ANY($3::uuid[]))",[input.branchId,input.date||null,resolved.map(line=>line.accountId)]);
  return id as string;
}

export async function moveDrawer(client:PoolClient,branchId:string,actorId:string,value:number,source:string,sourceId:string){
  if(!value)return;
  const shift=(await client.query("SELECT s.id,s.cash_register_id,s.expected_cash FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.user_id=$1 AND r.branch_id=$2 AND s.status='OPEN' ORDER BY s.opened_at DESC LIMIT 1 FOR UPDATE OF s",[actorId,branchId])).rows[0];
  if(!shift)throw new Error('VALIDATION:Open your cash shift in this branch first.');
  if(Number(shift.expected_cash)+value<0)throw new Error('VALIDATION:Insufficient cash in the drawer.');
  await client.query('UPDATE shifts SET expected_cash=expected_cash+$2 WHERE id=$1',[shift.id,value]);
  await client.query('INSERT INTO cash_movements(cash_register_id,shift_id,movement_type,amount,reference_type,reference_id,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',[shift.cash_register_id,shift.id,source==='sale_return'?'REFUND':value>0?'DEPOSIT':'WITHDRAWAL',value,source,sourceId,actorId]);
  return shift.id as string;
}
