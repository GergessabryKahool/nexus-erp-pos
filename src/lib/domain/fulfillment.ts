import type { PoolClient } from 'pg';
import { postInventoryMovement } from '@/lib/domain/inventory';
import { convertQuantity } from '@/lib/domain/units';
import { amount } from '@/lib/domain/ledger';
export type Ingredient={productId:string;variantId?:string|null;unitId:string;quantity:number};
export async function snapshotRecipe(client:PoolClient,productId:string,unitId:string):Promise<Ingredient[]|null>{
 const recipe=(await client.query('SELECT id,yield_quantity,yield_unit_id FROM recipes WHERE product_id=$1 AND active',[productId])).rows[0];if(!recipe)return null;
 const lines=(await client.query('SELECT ingredient_product_id,unit_id,quantity FROM recipe_items WHERE recipe_id=$1 ORDER BY ingredient_product_id',[recipe.id])).rows;
 if(!lines.length)throw new Error('VALIDATION:An active recipe must have ingredients before it can be sold.');
 const factor=await convertQuantity(client,1,unitId,recipe.yield_unit_id,productId);
 return lines.map(line=>({productId:line.ingredient_product_id,unitId:line.unit_id,quantity:Number(line.quantity)*factor/Number(recipe.yield_quantity)}));
}
export async function consumeProduct(client:PoolClient,input:{warehouseId:string;productId:string;variantId?:string|null;unitId:string;quantity:number;actorId:string;referenceType:string;referenceId:string;snapshot?:Ingredient[]|null}){
 const recipe=input.snapshot===undefined?await snapshotRecipe(client,input.productId,input.unitId):input.snapshot;
 if(recipe){let cost=0;for(const line of recipe){const movement=await postInventoryMovement(client,{warehouseId:input.warehouseId,productId:line.productId,variantId:line.variantId??null,unitId:line.unitId,quantity:line.quantity*input.quantity,direction:'OUT',movementType:'SALE_ISSUE',actorId:input.actorId,referenceType:input.referenceType,referenceId:input.referenceId});cost=amount(cost+movement.value);}return{unitCost:amount(cost/input.quantity),value:cost,batches:[],recipe};}
 const movement=await postInventoryMovement(client,{...input,direction:'OUT',movementType:'SALE_ISSUE'});return{...movement,recipe:null};
}
