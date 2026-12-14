import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import sharp from 'sharp';

export async function testAccount({request,check,database,main,adminCookie}) {
  // This suite tests its own gate configuration; do not inherit another suite's gate.
  const gateBefore=(await database.query('SELECT enabled,password_hash,session_duration_minutes,updated_by,updated_at FROM backend_access_settings WHERE singleton=true')).rows[0];
  adminCookie=adminCookie.split(';').map(value=>value.trim()).filter(value=>value.startsWith('gerges_session=')).join('; ');
  await database.query('UPDATE backend_access_settings SET enabled=false,password_hash=NULL WHERE singleton=true');
  try {
  const suffix=randomBytes(4).toString('hex'),username=`account_${suffix}`,original='Oldpass8';
  const email=`before-${suffix}@example.test`,updatedEmail=`after-${suffix}@example.test`;
  let user,cookie;
  const login=async(password,expected=200)=>request('/api/auth/login',{username,password},expected,'POST','');
  const account=async(session=cookie)=>(await request('/api/account',undefined,200,'GET',session)).data;
  const patch=(body,expected=200,session=cookie)=>request('/api/account',body,expected,'PATCH',session);
  await check('eight-character passwords work for user creation and login; seven-character values are rejected',async()=>{
    await request('/api/users',{username:`short_${suffix}`,displayName:'Too short',password:'1234567',branchId:main.id,permissions:['dashboard.view']},400);
    user=(await request('/api/users',{username,displayName:'Before name',email,password:original,branchId:main.id,permissions:['dashboard.view','backend.view']},201)).data;
    cookie=(await login(original)).response.headers.get('set-cookie').split(';')[0];
    assert.equal((await account()).displayName,'Before name');
  });
  await check('account changes persist name, normalized email and an eight-character password atomically with session renewal',async()=>{
    const body={displayName:' After name ',email:updatedEmail.toUpperCase(),currentPassword:original,newPassword:'Newpass8',confirmPassword:'Newpass8'};
    await patch({...body,currentPassword:'Incorrect'},400);
    assert.equal((await account()).displayName,'Before name');
    const oldCookie=cookie,changed=await patch(body);
    cookie=changed.response.headers.get('set-cookie').split(';')[0];
    assert.deepEqual(changed.data.account,{username,displayName:'After name',email:updatedEmail});
    assert.equal(changed.response.headers.get('cache-control'),'no-store');
    assert.deepEqual(await account(),changed.data.account);
    await request('/api/me',undefined,401,'GET',oldCookie);
    await login(original,401);const signed=await login('Newpass8');
    assert.equal((await account(signed.response.headers.get('set-cookie').split(';')[0])).email,updatedEmail);
    const stored=(await database.query('SELECT password_hash FROM users WHERE id=$1',[user.id])).rows[0].password_hash;assert.ok(stored.startsWith('scrypt$'));assert.notEqual(stored,'Newpass8');
    const logs=JSON.stringify((await database.query("SELECT after_data FROM audit_logs WHERE entity_id=$1 AND action='ACCOUNT_UPDATED'",[user.id])).rows);assert.ok(!logs.includes('Newpass8'));assert.ok(!logs.includes(original));
  });
  await check('account photo upload is private, normalized and removable without changing profile API fields',async()=>{
    const png=await sharp({create:{width:1,height:1,channels:3,background:{r:16,g:75,b:96}}}).png().toBuffer();
    const imageDataUrl=`data:image/png;base64,${png.toString('base64')}`;
    await request('/api/account/avatar',undefined,401,'HEAD','');
    await request('/api/account/avatar',{imageDataUrl},200,'POST',cookie);
    const saved=(await database.query('SELECT avatar_content_type,octet_length(avatar_data) AS size FROM users WHERE id=$1',[user.id])).rows[0];
    assert.equal(saved.avatar_content_type,'image/webp');assert.ok(Number(saved.size)>0);
    const photo=await request('/api/account/avatar',undefined,200,'GET',cookie);assert.equal(photo.response.headers.get('content-type'),'image/webp');assert.match(photo.response.headers.get('cache-control')||'',/no-store/);
    const etag=photo.response.headers.get('etag');assert.ok(etag);
    const conditional=await request('/api/account/avatar',undefined,304,'GET',cookie,{'If-None-Match':etag});
    assert.match(conditional.response.headers.get('cache-control')||'',/no-store/);
    await request('/api/account/avatar',undefined,401,'GET','',{'If-None-Match':etag});
    assert.deepEqual(await account(),{username,displayName:'After name',email:updatedEmail});
    await request('/api/account/avatar',{},200,'DELETE',cookie);
    assert.equal((await database.query('SELECT avatar_data FROM users WHERE id=$1',[user.id])).rows[0].avatar_data,null);
    assert.equal((await request('/api/account/avatar',undefined,404,'HEAD',cookie)).response.status,404);
  });
  await check('invalid or mismatched passwords and duplicate emails never partly save account edits',async()=>{
    const current=await account();
    for(const value of ['1234567',' '.repeat(8),null,false,12345678,[]])await patch({...current,displayName:'Must not persist',currentPassword:'Newpass8',newPassword:value},400);
    await patch({...current,displayName:'Must not persist',currentPassword:'Newpass8',newPassword:'Mismatch',confirmPassword:'Different'},400);
    const taken=`taken-${suffix}@example.test`;
    await request('/api/users',{username:`taken_${suffix}`,displayName:'Other account',email:taken,password:'Other123',branchId:main.id,permissions:['dashboard.view']},201);
    await patch({...current,email:taken,displayName:'Must not persist',currentPassword:'Newpass8'},409);
    assert.deepEqual(await account(),current);
    const saved=await patch({...current,displayName:'Name-only saved',newPassword:'',confirmPassword:''});assert.equal(saved.data.account.displayName,'Name-only saved');
  });
  await check('backend account password change accepts eight characters and keeps the new session valid',async()=>{
    const response=await request('/api/admin/account-password',{currentPassword:'Newpass8',newPassword:'Back1234'},200,'POST',cookie);
    const oldCookie=cookie;cookie=response.response.headers.get('set-cookie').split(';')[0];
    await request('/api/me',undefined,401,'GET',oldCookie);await account();
    await login('Newpass8',401);await login('Back1234');
  });
  await check('administrator reset and recovery both accept eight characters and invalidate old credentials',async()=>{
    await request(`/api/users/${user.id}`,{password:'Reset123'},200,'PATCH');
    await request('/api/me',undefined,401,'GET',cookie);await login('Back1234',401);
    cookie=(await login('Reset123')).response.headers.get('set-cookie').split(';')[0];
    const token=randomBytes(32).toString('base64url'),hash=createHash('sha256').update(token).digest('hex');
    await database.query("INSERT INTO password_reset_requests(user_id,email_fingerprint,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '30 minutes')",[user.id,createHash('sha256').update(updatedEmail).digest('hex'),hash]);
    await request('/api/auth/password-reset/confirm',{token,password:' pass123'},200,'POST','');
    await request('/api/me',undefined,401,'GET',cookie);await login('Reset123',401);await login('pass123',401);await login(' pass123');
    await request('/api/auth/password-reset/confirm',{token,password:'Next1234'},400,'POST','');
  });
  await check('separate backend access password accepts eight characters and protects the management APIs',async()=>{
    await request('/api/admin/access',{action:'configure',enabled:true,sessionDurationMinutes:30,newPassword:'Gate1234'});
    let unlockedCookie;
    try{
      await request('/api/admin/overview',undefined,403);
      const unlocked=await request('/api/admin/access',{action:'unlock',password:'Gate1234'});assert.ok(unlocked.response.headers.get('set-cookie'));
      unlockedCookie=unlocked.response.headers.get('set-cookie').split(';')[0];
      await request('/api/admin/overview',undefined,200,'GET',`${adminCookie}; ${unlockedCookie}`);
    }finally{if(unlockedCookie)await request('/api/admin/access',{action:'configure',enabled:false,sessionDurationMinutes:30,currentPassword:'Gate1234'},200,'POST',`${adminCookie}; ${unlockedCookie}`);}
  });
  } finally {
    await database.query('UPDATE backend_access_settings SET enabled=$1,password_hash=$2,session_duration_minutes=$3,updated_by=$4,updated_at=$5 WHERE singleton=true',[gateBefore.enabled,gateBefore.password_hash,gateBefore.session_duration_minutes,gateBefore.updated_by,gateBefore.updated_at]);
    assert.deepEqual((await database.query('SELECT enabled,password_hash,session_duration_minutes,updated_by,updated_at FROM backend_access_settings WHERE singleton=true')).rows[0],gateBefore);
  }
}
