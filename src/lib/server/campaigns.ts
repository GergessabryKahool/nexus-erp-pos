import { query,transaction } from '@/lib/server/db';
import { assertActorBranch,type Actor } from '@/lib/server/auth';
import { unsubscribeToken } from '@/lib/security/unsubscribe';
export type MailSender=(payload:Record<string,unknown>,key:string)=>Promise<{id:string}>;
export const resendSender:MailSender=async(payload,key)=>{
 const response=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw new Error('Email provider rejected the request ('+response.status+').');}const data=await response.json();if(typeof data.id!=='string')throw new Error('Invalid email provider response.');return{id:data.id};
};
export async function dispatchCampaign(id:string,actor:Actor,sender:MailSender=resendSender){
 if(!process.env.RESEND_API_KEY||!process.env.PASSWORD_RESET_FROM||!process.env.APP_BASE_URL)throw new Error('VALIDATION:Configure RESEND_API_KEY, PASSWORD_RESET_FROM and APP_BASE_URL before sending campaigns.');
 const campaign=(await query('SELECT * FROM marketing_campaigns WHERE id=$1',[id])).rows[0];if(!campaign)throw new Error('VALIDATION:Campaign not found.');assertActorBranch(actor,campaign.branch_id);
 if(!['QUEUED','PARTIAL','SENT'].includes(campaign.status))throw new Error('VALIDATION:Queue campaign recipients before dispatching.');
 await query("UPDATE campaign_messages SET status='FAILED',error='Final delivery attempt interrupted; verify provider status before resending.' WHERE campaign_id=$1 AND status='SENDING' AND lease_until<now() AND attempts>=3",[id]);
 let processed=0;const attempted:string[]=[];
 for(let index=0;index<10;index++){
  const selected=await transaction(async client=>{
   const message=(await client.query("SELECT * FROM campaign_messages WHERE campaign_id=$1 AND (status IN ('PENDING','FAILED') OR (status='SENDING' AND lease_until<now())) AND attempts<3 AND NOT(id=ANY($2::uuid[])) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",[id,attempted])).rows[0];if(!message)return false;attempted.push(message.id);
   const customer=(await client.query('SELECT name,active,email,marketing_opt_in FROM customers WHERE id=$1',[message.customer_id])).rows[0];
   if(!customer?.active||!customer.marketing_opt_in||customer.email!==message.email){await client.query("UPDATE campaign_messages SET status='SKIPPED',error='Customer opted out or email changed.' WHERE id=$1",[message.id]);return true;}
   // Provider keys expire after 24h; ambiguous older attempts require manual investigation.
   if(message.first_attempt_at&&Date.now()-new Date(message.first_attempt_at).getTime()>23*3600000){await client.query("UPDATE campaign_messages SET status='FAILED',attempts=3,error='Retry window expired; verify provider delivery before creating another campaign.' WHERE id=$1",[message.id]);return true;}
   const link=new URL('/api/marketing/unsubscribe',process.env.APP_BASE_URL);link.searchParams.set('token',unsubscribeToken(message.customer_id));
   const payload=message.payload||{from:process.env.PASSWORD_RESET_FROM,to:[message.email],subject:campaign.subject,text:campaign.body.replaceAll('{{name}}',customer.name)+'\n\nإلغاء الاشتراك / Unsubscribe: '+link.toString(),headers:{'List-Unsubscribe':`<${link}>`,'List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}};

   const claimToken=crypto.randomUUID();
   await client.query("UPDATE campaign_messages SET payload=$2,first_attempt_at=COALESCE(first_attempt_at,now()),attempts=attempts+1,status='SENDING',lease_until=now()+interval '1 minute',claim_token=$3 WHERE id=$1",[message.id,JSON.stringify(payload),claimToken]);
   return{id:message.id,payload,claimToken};
  });
  if(!selected)break;
  processed++;
  if(selected===true)continue;
  try{const sent=await sender(selected.payload,'campaign/'+selected.id);await query("UPDATE campaign_messages SET status='SENT',provider_id=$2,sent_at=now(),error=NULL,lease_until=NULL WHERE id=$1 AND claim_token=$3",[selected.id,sent.id,selected.claimToken]);}
  catch(error){await query("UPDATE campaign_messages SET status='FAILED',error=$2,lease_until=NULL WHERE id=$1 AND claim_token=$3",[selected.id,error instanceof Error?error.message.slice(0,300):'Delivery failed.',selected.claimToken]);}
 }
 const counts=(await query("SELECT COUNT(*) FILTER(WHERE status='SENT')::int AS sent,COUNT(*) FILTER(WHERE status IN ('PENDING','SENDING'))::int AS pending,COUNT(*) FILTER(WHERE status='FAILED')::int AS failed,COUNT(*) FILTER(WHERE status='SKIPPED')::int AS skipped FROM campaign_messages WHERE campaign_id=$1",[id])).rows[0];
 await query('UPDATE marketing_campaigns SET status=$2 WHERE id=$1',[id,counts.pending?'QUEUED':counts.failed?'PARTIAL':'SENT']);
 await query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'CAMPAIGN_DISPATCH','campaign',$2,$3)",[actor.id,id,JSON.stringify(counts)]);return{processed,...counts};
}
