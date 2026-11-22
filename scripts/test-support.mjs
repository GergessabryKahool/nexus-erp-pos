import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

export async function testSupport({request,check,database,main,other,base,password,adminCookie}) {
  await check('support endpoints require an authenticated support permission', async () => {
    await request('/api/support',undefined,401,'GET','');
    await request('/api/support/00000000-0000-4000-8000-000000000000',undefined,401,'GET','');
  });

  const adminHash=(await database.query("SELECT password_hash FROM users WHERE username='admin'")).rows[0].password_hash;
  const makeUser=async(branch,username,codes)=>{
    const user=(await database.query('INSERT INTO users(branch_id,username,display_name,password_hash) VALUES($1,$2,$3,$4) RETURNING id',[branch,username,username,adminHash])).rows[0];
    const role=(await database.query('INSERT INTO roles(code,name) VALUES($1,$1) RETURNING id',[`TEST_${username.toUpperCase()}`])).rows[0];
    await database.query('INSERT INTO user_roles(user_id,role_id) VALUES($1,$2)',[user.id,role.id]);
    await database.query(`INSERT INTO role_permissions(role_id,permission_id) SELECT $1,id FROM permissions WHERE code=ANY($2::text[])`,[role.id,codes]);
    return user;
  };
  const approver=await makeUser(main.id,'support-approver',['support.view','support.reply','support.manage','support.approve','support.assign','notifications.view']);
  const branchUser=await makeUser(other.id,'support-branch-user',['support.create','support.reply']);
  const login=async(username)=>{
    const result=await request('/api/auth/login',{username,password},200,'POST','');
    return result.response.headers.get('set-cookie').split(';')[0];
  };
  const approverCookie=await login('support-approver');
  const branchCookie=await login('support-branch-user');
  const upload=async(path,form,expected,session,origin=base)=>{
    const response=await fetch(base+path,{method:'POST',headers:{Origin:origin,Cookie:session},body:form,signal:AbortSignal.timeout(20000)});
    const data=await response.json().catch(()=>({}));
    assert.equal(response.status,expected,`POST ${path}: ${data.error||JSON.stringify(data).slice(0,250)}`);
    return {response,data};
  };
  const formWith=({message='Please see the attached file.',name='evidence.png',type='image/png',bytes})=>{
    const form=new FormData();form.set('message',message);form.append('files',new Blob([bytes],{type}),name);return form;
  };
  const createForm=({name='initial-evidence.png',type='image/png',bytes,branchId=other.id})=>{
    const form=new FormData();
    for(const [key,value] of Object.entries({subject:'Branch user fixture',description:'A support request created inside the second branch.',category:'GENERAL',priority:'NORMAL',branchId,requiresApproval:'false',assignedTo:''}))form.set(key,value);
    form.append('files',new Blob([bytes],{type}),name);return form;
  };
  await check('administrator can create least-privilege branch customer-service and approver accounts',async()=>{
    const customerService=(await request('/api/users',{username:`cs_${Date.now()}`,displayName:'Customer Service Fixture',password:`Cs-${randomBytes(16).toString('hex')}`,branchId:main.id,rolePreset:'CUSTOMER_SERVICE'},201)).data;
    const servicePermissions=(await database.query(`SELECT p.code FROM permissions p JOIN role_permissions rp ON rp.permission_id=p.id JOIN user_roles ur ON ur.role_id=rp.role_id WHERE ur.user_id=$1 ORDER BY p.code`,[customerService.id])).rows.map(row=>row.code);
    assert.deepEqual(servicePermissions,['customers.view','dashboard.view','notifications.view','sales.view','support.assign','support.create','support.manage','support.reply','support.view'].sort());
    assert.equal((await database.query('SELECT branch_id FROM users WHERE id=$1',[customerService.id])).rows[0].branch_id,main.id);
    const approverAccount=(await request('/api/users',{username:`ap_${Date.now()}`,displayName:'Complaint Approver Fixture',password:`Ap-${randomBytes(16).toString('hex')}`,branchId:main.id,rolePreset:'SUPPORT_APPROVER'},201)).data;
    const approvalPermissions=(await database.query(`SELECT p.code FROM permissions p JOIN role_permissions rp ON rp.permission_id=p.id JOIN user_roles ur ON ur.role_id=rp.role_id WHERE ur.user_id=$1`,[approverAccount.id])).rows.map(row=>row.code);
    assert.deepEqual(approvalPermissions.sort(),['dashboard.view','notifications.view','support.approve','support.view'].sort());
  });
  let ticketId='';
  await check('critical complaint gets an SR reference and branch approver notification; creator cannot self-approve',async()=>{
    const created=await request('/api/support',{subject:'Critical support integration fixture',description:'A sufficiently detailed support request for this isolated test.',category:'TECHNICAL',priority:'CRITICAL',branchId:main.id,requiresApproval:true,assignedTo:approver.id},201);
    const ticket=created.data.ticket;ticketId=ticket.id;
    assert.match(ticket.reference,/^SR-\d{6,}$/);assert.equal(ticket.status,'PENDING_APPROVAL');
    assert.ok(Date.parse(ticket.dueAt)>Date.now());
    const notice=await database.query("SELECT severity FROM notifications WHERE user_id=$1 AND entity_type='support_ticket' AND entity_id=$2",[approver.id,ticket.id]);
    assert.equal(notice.rowCount,1);assert.equal(notice.rows[0].severity,'WARNING');
    await request(`/api/support/${ticket.id}`,{action:'approve',approved:true},403,'PATCH');
    await request(`/api/support/${ticket.id}`,{action:'approve',approved:true},200,'PATCH',approverCookie);
    const approved=(await request(`/api/support/${ticket.id}`,undefined,200,'GET',approverCookie)).data.ticket;
    assert.equal(approved.status,'OPEN');assert.equal(approved.approvedBy,approver.id);
    assert.ok(Date.parse(approved.dueAt)>Date.now());
    await request(`/api/support/${ticket.id}`,{action:'reply',message:'Support team first response.'},200,'PATCH',approverCookie);
    const firstResponse=(await request(`/api/support/${ticket.id}`,undefined,200,'GET',approverCookie)).data.ticket;
    assert.ok(firstResponse.firstResponseAt);
  });

  const imageBytes=await sharp({create:{width:24,height:16,channels:3,background:'#245a73'}}).png().toBuffer();
  let attachmentId='';
  await check('valid image reply is normalized, stored, notified, and served with safe headers',async()=>{
    const form=formWith({name:'../../evidence.PNG',bytes:imageBytes});
    const result=await upload(`/api/support/${ticketId}`,form,201,adminCookie);
    const attachment=result.data.message.attachments[0];attachmentId=attachment.id;
    assert.equal(attachment.contentType,'image/webp');assert.equal(attachment.fileName.endsWith('.webp'),true);
    assert.equal(/[\\/]/.test(attachment.fileName),false);
    const stored=(await database.query('SELECT file_data,sha256,file_size FROM support_ticket_attachments WHERE id=$1',[attachmentId])).rows[0];
    assert.equal(stored.file_size,stored.file_data.length);assert.equal(stored.sha256.length,64);
    assert.equal((await database.query("SELECT count(*)::int AS count FROM notifications WHERE user_id=$1 AND entity_type='support_ticket' AND entity_id=$2",[approver.id,ticketId])).rows[0].count,2);
    const downloaded=await fetch(`${base}/api/support/${ticketId}/attachments/${attachmentId}?inline=1`,{headers:{Cookie:adminCookie},signal:AbortSignal.timeout(10000)});
    assert.equal(downloaded.status,200);assert.equal(downloaded.headers.get('content-type'),'image/webp');
    assert.match(downloaded.headers.get('content-disposition'),/^inline;/i);
    assert.equal(downloaded.headers.get('x-content-type-options'),'nosniff');
    assert.match(downloaded.headers.get('cache-control'),/no-store/);
    assert.equal(downloaded.headers.get('content-security-policy'),"default-src 'none'; sandbox");
    assert.equal(downloaded.headers.get('referrer-policy'),'no-referrer');
    assert.equal(downloaded.headers.get('x-frame-options'),'DENY');
    assert.equal(downloaded.headers.get('cross-origin-resource-policy'),'same-origin');
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),stored.file_data);
    const forced=await fetch(`${base}/api/support/${ticketId}/attachments/${attachmentId}`,{headers:{Cookie:adminCookie}});
    assert.equal(forced.status,200);assert.match(forced.headers.get('content-disposition'),/^attachment;/i);await forced.arrayBuffer();
  });

  await check('malformed, mismatched, oversized, and cross-origin uploads are rejected without storing partial messages',async()=>{
    const before=(await database.query('SELECT count(*)::int AS count FROM support_ticket_messages WHERE ticket_id=$1',[ticketId])).rows[0].count;
    await upload(`/api/support/${ticketId}`,formWith({name:'vector.svg',type:'image/svg+xml',bytes:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')}),400,adminCookie);
    await upload(`/api/support/${ticketId}`,formWith({name:'image.pdf',type:'application/pdf',bytes:imageBytes}),400,adminCookie);
    await upload(`/api/support/${ticketId}`,formWith({name:'too-large.png',bytes:Buffer.alloc(5*1024*1024+1,0x41)}),400,adminCookie);
    await upload(`/api/support/${ticketId}`,formWith({name:'cross-origin.png',bytes:imageBytes}),400,adminCookie,'http://evil.example');
    const after=(await database.query('SELECT count(*)::int AS count FROM support_ticket_messages WHERE ticket_id=$1',[ticketId])).rows[0].count;
    assert.equal(after,before);
  });

  await check('attachment and conversation downloads enforce authentication, branch scope, and ticket binding',async()=>{
    const url=`/api/support/${ticketId}/attachments/${attachmentId}`;
    const anonymous=await fetch(base+url);assert.equal(anonymous.status,401);
    const denied=await fetch(base+url,{headers:{Cookie:branchCookie}});assert.equal(denied.status,403);
    await request(`/api/support/${ticketId}`,undefined,403,'GET',branchCookie);
    await request(`/api/support/${ticketId}/attachments/00000000-0000-4000-8000-000000000000`,undefined,404,'GET',approverCookie);
  });

  await check('branch user creates own ticket and only sees that ticket',async()=>{
    const own=await upload('/api/support',createForm({bytes:imageBytes}),201,branchCookie);
    const attachmentCount=(await database.query('SELECT count(*)::int AS count FROM support_ticket_attachments WHERE ticket_id=$1',[own.data.ticket.id])).rows[0].count;
    assert.equal(attachmentCount,1);
    const listing=await request(`/api/support?branchId=${other.id}`,undefined,200,'GET',branchCookie);
    assert.ok(listing.data.tickets.some(ticket=>ticket.id===own.data.ticket.id));
    assert.equal(listing.data.tickets.some(ticket=>ticket.id===ticketId),false);
    const detail=await request(`/api/support/${own.data.ticket.id}`,undefined,200,'GET',branchCookie);
    assert.equal(detail.data.messages[0].attachments.length,1);
    const countBefore=(await database.query('SELECT count(*)::int AS count FROM support_tickets')).rows[0].count;
    await upload('/api/support',createForm({name:'not-an-image.svg',type:'image/svg+xml',bytes:Buffer.from('<svg/>')}),400,branchCookie);
    assert.equal((await database.query('SELECT count(*)::int AS count FROM support_tickets')).rows[0].count,countBefore);
  });

  await check('multipart support uploads have a shared hourly quota and return Retry-After',async()=>{
    const rejectedForm=()=>createForm({name:'quota-test.svg',type:'image/svg+xml',bytes:Buffer.from('<svg/>')});
    for(let attempt=0;attempt<28;attempt++)await upload('/api/support',rejectedForm(),400,branchCookie);
    const limited=await upload('/api/support',rejectedForm(),429,branchCookie);
    assert.equal(limited.response.headers.get('retry-after'),'3600');
    assert.equal(limited.response.headers.get('cache-control'),'no-store');
  });
}
