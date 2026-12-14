// Loaded only by the temporary API regression server. Never delivers email.
if(process.env.TEST_RECOVERY_TRANSPORT!=='1'||!/^gerges_review_\d+_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname.slice(1)))throw new Error('Synthetic recovery transport requires an isolated test database.');
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  if(String(input).startsWith('https://api.resend.com/'))return Response.json({id:'synthetic-recovery-delivery'});
  return original(input,init);
};
