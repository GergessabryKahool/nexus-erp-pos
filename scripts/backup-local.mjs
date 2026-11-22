import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, readdir,mkdir,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
if(!process.env.DATABASE_URL){try{await access('.env.local');process.loadEnvFile('.env.local');}catch{}}
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required. Provide it through the environment or .env.local.');
if(process.env.NODE_ENV==='production'&&!process.env.BACKUP_DIRECTORY)throw new Error('Set BACKUP_DIRECTORY to a mounted backup location before running a production backup.');
const url=new URL(process.env.DATABASE_URL);
if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||!url.pathname.slice(1))throw new Error('DATABASE_URL must be a PostgreSQL connection URL.');
let binary=process.env.PG_DUMP_PATH;
if(!binary&&process.platform==='win32'){const root=join(process.env.ProgramFiles||'C:/Program Files','PostgreSQL');const versions=(await readdir(root)).filter(value=>/^\d+$/.test(value)).sort((a,b)=>Number(b)-Number(a));binary=join(root,versions[0],'bin','pg_dump.exe');}
const pgEnvironment={...process.env,PGPASSWORD:decodeURIComponent(url.password)};
for(const name of ['sslmode','sslrootcert','sslcert','sslkey']){const value=url.searchParams.get(name);if(value)pgEnvironment[`PG${name.toUpperCase()}`]=value;}
const {stdout}=await promisify(execFile)(binary||'pg_dump',['--format=custom','--no-owner','--no-acl','--host',url.hostname,'--port',url.port||'5432','--username',decodeURIComponent(url.username),'--dbname',decodeURIComponent(url.pathname.slice(1))],{encoding:'buffer',windowsHide:true,timeout:60000,maxBuffer:128*1024*1024,env:pgEnvironment});
if(stdout.subarray(0,5).toString()!=='PGDMP')throw new Error('Backup archive validation failed.');
const directory=resolve(process.env.BACKUP_DIRECTORY||'.local-backups');
await mkdir(directory,{recursive:true});const path=join(directory,'nexus-erp-pos-'+new Date().toISOString().replaceAll(':','-')+'.dump');await writeFile(path,stdout,{flag:'wx'});console.log(`Database backup created and archive header validated (${stdout.length} bytes). Location: ${path}`);
