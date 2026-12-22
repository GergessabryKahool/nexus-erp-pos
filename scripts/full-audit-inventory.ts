import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { menuItems } from '../src/features/retail/navigation';
import { connectedView, navigationAliases } from '../src/lib/view-routing';
import type { Node } from '../src/features/retail/models';

const runId = process.env.AUDIT_RUN_ID || 'full-20261024';
if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(runId)) throw new Error('Use a plain audit run name.');
const output = `docs/audit/${runId}`;
async function main() {
await mkdir(output, { recursive: true });
async function walk(directory: string): Promise<string[]> {
  return (await Promise.all((await readdir(directory, { withFileTypes: true })).map(entry => entry.isDirectory() ? walk(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]))).flat();
}
const files = (await walk('src')).filter(file => /\.(tsx?|css)$/.test(file)).sort();
const migrationCount = (await readdir('db/migrations')).filter(file => file.endsWith('.sql')).length;
const leaves: Array<Record<string, unknown>> = [];
function visit(nodes: Node[], parents: string[] = []) {
  for (const item of nodes) {
    const trail = [...parents,item.ar];
    if (item.children?.length) { visit(item.children,trail); continue; }
    const target = navigationAliases[item.id] || item.id;
    const route = connectedView(target);
    leaves.push({id:item.id,name:item.ar,path:trail.join(' / '),target,dispatcher:route || 'dedicated workspace',family:parents[0] || item.ar,url:target==='backend'?'/backend':`/?tab=${encodeURIComponent(target)}`,sourceInventoried:true,browser:'pending',transactionalVerification:'see workflow and API evidence; navigation alone is not a passing operation'});
  }
}
visit(menuItems);
const pages: Array<Record<string, unknown>> = [];
const apis: Array<Record<string, unknown>> = [];
const interactions: Array<Record<string, unknown>> = [];
const fileInventory: Array<Record<string, unknown>> = [];
for (const file of files) {
  const text = await readFile(file,'utf8');
  fileInventory.push({file,bytes:Buffer.byteLength(text),sha256:createHash('sha256').update(text).digest('hex')});
  if (!/\.tsx?$/.test(file)) continue;
  const ast = ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  const line = (node:ts.Node) => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
  if (/\/page\.tsx$/.test(file)) pages.push({route:file.replace(/^src\/app/,'').replace(/\/page\.tsx$/,'') || '/',file,sourceInventoried:true,functionalStatus:'pending dynamic verification'});
  if (/\/api\/.+\/route\.ts$/.test(file)) {
    const handlers: Array<ts.FunctionDeclaration|ts.VariableDeclaration> = [];
    for (const statement of ast.statements) {
      if (ts.isFunctionDeclaration(statement)&&statement.name&&/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(statement.name.text)) handlers.push(statement);
      if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) if (/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(declaration.name.getText(ast))) handlers.push(declaration);
    }
    apis.push({route:file.replace(/^src\/app/,'').replace(/\/route\.ts$/,''),file,methods:handlers.map(node=>({method:node.name!.getText(ast),line:line(node)}))});
  }
  const visitNode = (node:ts.Node) => {
    if (ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)) {
      const tag=node.tagName.getText(ast);
      if (/^(button|a|input|select|textarea|form|details|summary|dialog|table|option)$/.test(tag)) {
        const attributes=node.attributes.properties.filter(ts.isJsxAttribute).filter(attr=>/^(onClick|onSubmit|onChange|href|type|disabled|aria-label|role)$/.test(attr.name.getText(ast))).map(attr=>({name:attr.name.getText(ast),value:attr.initializer?.getText(ast)||'true'}));
        interactions.push({file,line:line(node),tag,attributes,verification:'source inventory; dynamic and delegated handlers require workflow evidence'});
      }
    }
    ts.forEachChild(node,visitNode);
  };
  visitNode(ast);
}
const result={generatedAt:new Date().toISOString(),framework:'Next.js 15 / React 19 / TypeScript',database:`PostgreSQL; ${migrationCount} versioned migrations`,scope:'All current src files, Next pages, API handlers and menu leaves; static inventory is not a functional pass.',counts:{files:fileInventory.length,pages:pages.length,apiRoutes:apis.length,httpHandlers:apis.reduce((sum,row)=>sum+(row.methods as unknown[]).length,0),menuLeaves:leaves.length,uiControls:interactions.length},pages,menuLeaves:leaves,apis,interactions,files:fileInventory};
await writeFile(`${output}/inventory.json`,JSON.stringify(result,null,2)+'\n');
const checklist=['# Audit coverage checklist','','Statuses distinguish inspected source, dynamic reads, and verified persisted mutations. Unverified states stay explicit.','','## Next pages','','| Route | File | Status |','|---|---|---|',...pages.map(row=>`| ${row.route} | ${row.file} | Source inventoried; runtime pending |`),'','## Every menu leaf','','| Page / route | Main features / dispatcher | Functional status | Issues | Verification |','|---|---|---|---|---|',...leaves.map(row=>`| ${row.path} — \`${row.url}\` | ${row.family}; ${JSON.stringify(row.dispatcher).replaceAll('|','/')} | Pending runtime | Under audit | Source routing mapped; no action claimed |`),'','All API methods and individual UI controls are listed in inventory.json; permission and report matrices are separate artifacts.'];
await writeFile(`${output}/CHECKLIST.md`,checklist.join('\n')+'\n');
console.log(JSON.stringify(result.counts));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
