import assert from 'node:assert/strict';
import test from 'node:test';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resources } from '../src/lib/server/resources';
import { actions } from '../src/lib/server/actions';
import { menuItems } from '../src/features/retail/navigation';
import { accessibleNavigation, canOpenWorkspace, navigationPolicies } from '../src/lib/client/navigation-access';
import ServerModule from '../src/components/server-module';

test('navigation read policies match the actual server resource and action definitions',()=>{
  assert.deepEqual(navigationPolicies.resources,Object.fromEntries(Object.entries(resources).map(([key,value])=>[key,value.read])));
  assert.deepEqual(navigationPolicies.actions,Object.fromEntries(Object.entries(actions).map(([key,value])=>[key,value.permission])));
});

test('read-only inventory viewer cannot navigate to sale, HR, user or finance mutations',()=>{
  const permissions=['dashboard.view','products.view','inventory.view','reports.view'];
  for(const id of ['pos-new','hr-checkin','settings-users','accounting-journals','finance-expenses','online-new'])assert.equal(canOpenWorkspace(id,permissions),false,id);
  for(const id of ['dashboard','product-list','stock-balance','report-margin','profile'])assert.equal(canOpenWorkspace(id,permissions),true,id);
  const tree=accessibleNavigation(menuItems,permissions);
  const ids:string[]=[];
  const visit=(nodes:typeof tree)=>nodes.forEach(node=>{if(!node.groupOnly)ids.push(node.id);if(node.children)visit(node.children);});
  visit(tree);
  assert.ok(!ids.includes('pos-new'));
  assert.ok(!ids.includes('hr-checkin'));
  assert.ok(ids.includes('stock-balance'));
  assert.equal(canOpenWorkspace('unknown-workspace',[]),false);
});

test('supplier-return readers land on history and customer viewers cannot dispatch campaigns or issue gifts',t=>{
  // The CLI TSX loader uses classic JSX for files whose production transform
  // is provided by Next. Supply that runtime without replacing the components.
  const runtime=globalThis as typeof globalThis & {React?:typeof React};
  const previous=runtime.React;runtime.React=React;
  t.after(()=>{if(previous)runtime.React=previous;else Reflect.deleteProperty(runtime,'React');});
  const returns=renderToStaticMarkup(createElement(ServerModule,{module:'supplier-returns',lang:'en',permissions:['purchases.view']}));
  assert.match(returns,/Returns/);
  assert.doesNotMatch(returns,/New return|Receive refund/);
  const gifts=renderToStaticMarkup(createElement(ServerModule,{module:'giftcards',lang:'en',permissions:['customers.view']}));
  assert.doesNotMatch(gifts,/Issue card|Issue gift|Confirm operation/);
  const campaign=renderToStaticMarkup(createElement(ServerModule,{module:'campaigns',lang:'en',permissions:['customers.view']}));
  assert.doesNotMatch(campaign,/Dispatch|Queue subscribers|Send batch/);
});
