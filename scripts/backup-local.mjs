import { execFile } from 'node:child_process';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { access, readdir,mkdir,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { isPlaceholder } from './production-validation.mjs';
if(!process.env.DATABASE_URL){try{await access('.env.local');process.loadEnvFile('.env.local');}catch{}}
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required. Provide it through the environment or .env.local.');
if(process.env.NODE_ENV==='production'&&!process.env.BACKUP_DIRECTORY)throw new Error('Set BACKUP_DIRECTORY to a mounted backup location before running a production backup.');
const backupKey=(process.env.BACKUP_ENCRYPTION_KEY||'').trim();
if(process.env.NODE_ENV==='production'&&(isPlaceholder(backupKey)||backupKey.length<32))throw new Error('BACKUP_ENCRYPTION_KEY (>= 32 non-placeholder chars) is required in production backups.');
if(backupKey&&(isPlaceholder(backupKey)||backupKey.length<32))throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 non-placeholder characters when set.');
const url=new URL(process.env.DATABASE_URL);
if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||!url.pathname.slice(1))throw new Error('DATABASE_URL must be a PostgreSQL connection URL.');
let binary=process.env.PG_DUMP_PATH;
if(!binary&&process.platform==='win32'){const root=join(process.env.ProgramFiles||'C:/Program Files','PostgreSQL');try{const versions=(await readdir(root)).filter(value=>/^\d+$/.test(value)).sort((a,b)=>Number(b)-Number(a));if(versions.length)binary=join(root,versions[0],'bin','pg_dump.exe');}catch{binary=undefined;}}
const pgEnvironment={...process.env,PGPASSWORD:decodeURIComponent(url.password)};
for(const name of ['sslmode','sslrootcert','sslcert','sslkey']){const value=url.searchParams.get(name);if(value)pgEnvironment[`PG${name.toUpperCase()}`]=value;}
const {stdout}=await promisify(execFile)(binary||'pg_dump',['--format=custom','--no-owner','--no-acl','--host',url.hostname,'--port',url.port||'5432','--username',decodeURIComponent(url.username),'--dbname',decodeURIComponent(url.pathname.slice(1))],{encoding:'buffer',windowsHide:true,timeout:60000,maxBuffer:128*1024*1024,env:pgEnvironment});
if(stdout.subarray(0,5).toString()!=='PGDMP')throw new Error('Backup archive validation failed.');
let output=stdout;let encrypted=false;
if(backupKey){const key=createHash('sha256').update(backupKey).digest();const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);const body=Buffer.concat([cipher.update(stdout),cipher.final()]);output=Buffer.concat([Buffer.from('ZENC1'),iv,cipher.getAuthTag(),body]);encrypted=true;}
const directory=resolve(process.env.BACKUP_DIRECTORY||'.local-backups');
await mkdir(directory,{recursive:true});const path=join(directory,'nexus-pos-'+new Date().toISOString().replaceAll(':','-')+(encrypted?'.dump.enc':'.dump'));await writeFile(path,output,{flag:'wx'});console.log(`Database backup created, validated${encrypted?' and encrypted':' (unencrypted dev archive)'} (${output.length} bytes). Location: ${path}`);
