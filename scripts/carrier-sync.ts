// Dedicated process: npm run shipping:sync. Credentials remain in the local server environment.
import { syncDueTurboShipments } from '../src/lib/server/turbo';
async function run(){
 if(!process.env.TURBO_API_KEY||!process.env.TURBO_CLIENT_CODE){console.log('Shipping sync is not configured.');return;}
 let stopped=false;process.on('SIGTERM',()=>{stopped=true;});process.on('SIGINT',()=>{stopped=true;});
 console.log('Shipping status worker started.');
 while(!stopped){try{await syncDueTurboShipments();}catch{console.error('Shipping sync unavailable; retrying.');}await new Promise(resolve=>setTimeout(resolve,15000));}
 process.exit(0);
}
void run();
