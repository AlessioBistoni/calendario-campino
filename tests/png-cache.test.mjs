import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../lib/png-response-cache.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { cachedPng } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const png = text => new Response(text, { headers: { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="test.png"' } });

test('identical images reuse rendering while changed data and sections never share output', async () => {
 let renders=0;
 const render=()=>{renders++;return png('image');};
 const first=await cachedPng('calendar:a',{name:'One'},render);
 const second=await cachedPng('calendar:a',{name:'One'},render);
 assert.equal(renders,1);assert.equal(await first.text(),await second.text());
 assert.equal(second.headers.get('Cache-Control'),'private, no-store');
 assert.match(second.headers.get('Content-Disposition'),/test.png/);
 await cachedPng('calendar:a',{name:'Changed'},render);await cachedPng('calendar:b',{name:'One'},render);
 assert.equal(renders,3);
});
test('concurrent requests render once and failed renders can be retried',async()=>{
 let renders=0;
 const render=async()=>{renders++;await new Promise(r=>setTimeout(r,10));return png('concurrent');};
 await Promise.all([cachedPng('concurrent',[],render),cachedPng('concurrent',[],render)]);assert.equal(renders,1);
 await assert.rejects(cachedPng('failed',[],()=>new Response('error',{status:500})));
 assert.equal(await (await cachedPng('failed',[],()=>png('recovered'))).text(),'recovered');
});
test('cache evicts old images and does not retain oversized images',async()=>{
 let renders=0;const render=()=>{renders++;return png('small');};
 await cachedPng('eviction:0',[],render);
 for(let i=1;i<=12;i++)await cachedPng(`eviction:${i}`,[],()=>png('other'));
 await cachedPng('eviction:0',[],render);assert.equal(renders,2);
 let large=0;const renderLarge=()=>{large++;return new Response(new Uint8Array(8*1024*1024+1));};
 await cachedPng('large',[],renderLarge);await cachedPng('large',[],renderLarge);assert.equal(large,2);
});
