import { nonNegativeNumber } from '@/lib/domain/validation';
import { requiredUuid } from '@/lib/server/http';
import { deviceIdentifiers, type DeviceDetails } from '@/lib/domain/device-details';
import { matchDevice } from '@/lib/domain/operations-rules';

export type BundleComponentInput={productId:string;quantity:number};

export function parseBundleComponents(input:unknown,parentProductId:string):BundleComponentInput[]{
  if(!Array.isArray(input)||input.length<1||input.length>30)throw new Error('VALIDATION:A bundle needs 1–30 components.');
  const components=input.map((row:unknown)=>{
    if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('VALIDATION:Invalid bundle component.');
    const item=row as Record<string,unknown>;
    const productId=requiredUuid(item.productId,'Bundle component');
    const quantity=nonNegativeNumber(item.quantity,'Component quantity');
    if(productId===parentProductId||quantity<=0||quantity>1000000||Math.abs(quantity-Number(quantity.toFixed(6)))>1e-10)throw new Error('VALIDATION:Choose a different component and a positive quantity (up to 6 decimal places).');
    return{productId,quantity};
  });
  if(new Set(components.map(item=>item.productId)).size!==components.length)throw new Error('VALIDATION:Each product can appear only once in a bundle.');
  return components;
}

export function validateBundleDeviceScan(components:Array<{deviceDetails:Partial<DeviceDetails>}>,quantity:number,scan:unknown){
  const identified=components.filter(component=>deviceIdentifiers(component.deviceDetails).length);
  if(!identified.length)return;
  if(identified.length!==1||quantity!==1||!matchDevice(identified[0].deviceDetails,scan))throw new Error('VALIDATION:Scan the serial number or IMEI of the device included in this offer before completing the sale.');
}
