// Provider transport fixture only: the application route, jose verifier and DB remain real.
// No private signing key is accepted from the environment or written to disk.
import { appendFile } from 'node:fs/promises';
const database=new URL(process.env.DATABASE_URL||'postgres://invalid/invalid').pathname.slice(1);
if(process.env.TEST_GOOGLE_AUTH_TRANSPORT!=='1'||!/^gerges_review_\d+_[a-f0-9]{8}$/.test(database))throw new Error('Google transport requires an owned integration database.');
const jwks=JSON.parse(process.env.TEST_GOOGLE_AUTH_JWKS||'{}');
if(!Array.isArray(jwks.keys)||jwks.keys.length!==1||jwks.keys.some(k=>k.kty!=='RSA'||k.alg!=='RS256'||k.use!=='sig'||!k.n||!k.e||['d','p','q','dp','dq','qi'].some(secret=>secret in k)))throw new Error('Only one synthetic public RSA JWK is permitted.');
const original=globalThis.fetch,official='https://www.googleapis.com/oauth2/v3/certs';
globalThis.fetch=async(input,init)=>{
 const raw=typeof input==='string'||input instanceof URL?String(input):input.url,url=new URL(raw),log=process.env.GOOGLE_TEST_TRANSPORT_LOG;
 if(raw===official){if(log)await appendFile(log,JSON.stringify({kind:'synthetic-google-jwks',url:official,method:init?.method||'GET'})+'\n');return Response.json(jwks,{headers:{'Cache-Control':'public, max-age=3600'}});}
 if(['localhost','127.0.0.1','[::1]'].includes(url.hostname))return original(input,init);
 if(log)await appendFile(log,JSON.stringify({kind:'blocked-external-fetch',origin:url.origin})+'\n');
 throw new Error('Isolated Google transport blocks external fetches.');
};
