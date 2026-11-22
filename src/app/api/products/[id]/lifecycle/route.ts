import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject, requiredUuid } from '@/lib/server/http';
import { changeProductLifecycle, previewProductRemoval } from '@/lib/domain/product-lifecycle';
import { enumValue } from '@/lib/domain/request-validation';

type Context = {params:Promise<{id:string}>};

export async function GET(_request:Request,context:Context) {
  try {
    await requirePermission('products.archive');
    return NextResponse.json(await previewProductRemoval(requiredUuid((await context.params).id,'Product')),{headers:{'Cache-Control':'no-store'}});
  }catch(error){return jsonError(error);}
}

export async function POST(request:Request,context:Context) {
  try {
    const actor=await requirePermission('products.archive');
    assertSameOrigin(request);
    const body=await readJsonObject(request);
    const action=enumValue(body.action,['delete','restore'],'Product action');
    const expectedOutcome=enumValue(body.expectedOutcome,['DELETED','ARCHIVED','RESTORED'],'Expected outcome');
    const result=await changeProductLifecycle({id:requiredUuid((await context.params).id,'Product'),action,expectedOutcome,requestKey:requiredUuid(body.requestKey,'Request key')},actor.id);
    return NextResponse.json(result);
  }catch(error){return jsonError(error);}
}
