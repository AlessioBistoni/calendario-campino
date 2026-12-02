// Run after npm run build. Uses only a disposable local PostgreSQL database.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import pg from 'pg';
import { hashPassword } from '../lib/password.mjs';
const host = `${tmpdir()}/campino-${createHash('sha256').update(process.cwd()).digest('hex').slice(0,12)}`;
const database = `cva_test_${Date.now()}`;
const admin = new pg.Client({host,user:'campino',database:'postgres'});
await admin.connect();
await admin.query(`CREATE DATABASE "${database}"`);
const client = new pg.Client({host,user:'campino',database});
await client.connect();
let server;
const base='http://127.0.0.1:3391';
const decode=value=>value.replaceAll('&quot;','"').replaceAll('&#x27;',"'").replaceAll('&amp;','&');
async function page(path,cookie){const response=await fetch(base+path,{headers:cookie?{cookie}:{},redirect:'manual'});return {response,text:await response.text()};}
async function action(path,marker,fields,cookie,sendCookie=cookie){
 const {text}=await page(path,cookie);
 const form=[...text.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map(m=>m[1]).find(f=>f.includes(marker));assert.ok(form,marker);
 const hidden={};for(const [tag] of form.matchAll(/<input\b[^>]*>/g)){const name=tag.match(/\bname="([^"]+)"/)?.[1];if(name?.startsWith('$ACTION_'))hidden[name]=decode(tag.match(/\bvalue="([^"]*)"/)?.[1]??'');}
 const meta=JSON.parse(Object.entries(hidden).find(([k])=>k.endsWith(':0'))[1]);
 const bound=JSON.parse(Object.entries(hidden).find(([k])=>k.endsWith(':1'))[1]);
 const body=new FormData();for(const [k,v] of Object.entries(fields))body.append('_1_'+k,v);body.append('0',JSON.stringify([...bound,'$K1']));
 const response=await fetch(base+path,{method:'POST',body,redirect:'manual',headers:{origin:base,'Next-Action':meta.id,accept:'text/x-component',...(sendCookie?{cookie:sendCookie}:{})}});
 return {status:response.status,text:await response.text(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
try{
 const schema=await readFile('scripts/schema.sql','utf8');
 const legacy=schema.split('-- One-time role assignment')[0];
 await client.query(legacy);
 const hash=await hashPassword('test-only');
 for(const username of ['Alessio','Filippo','Gianluca'])await client.query('INSERT INTO accounts(username,password_hash) VALUES($1,$2)',[username,hash]);
 await client.query("INSERT INTO events(booked_date,name,event_type) VALUES('2099-01-10','Existing event','Evento esterno')");
 await client.query("INSERT INTO bookings(booked_date,name,paid_at) VALUES('2099-01-11','Existing field',now())");
 await client.query(schema);await client.query(schema);
 assert.deepEqual((await client.query('SELECT access_role FROM accounts ORDER BY username')).rows.map(r=>r.access_role),['admin','admin','viewer']);
 assert.equal((await client.query('SELECT password_hash FROM accounts LIMIT 1')).rows[0].password_hash,hash);
 assert.equal((await client.query('SELECT description FROM events')).rows[0].description,'Evento esterno');
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p','3391'],{env:{...process.env,DATABASE_URL:`postgresql://campino@localhost/${database}?host=${encodeURIComponent(host)}`},stdio:'ignore'});
 for(let i=0;i<100;i++){try{await page('/accesso');break;}catch{await new Promise(r=>setTimeout(r,100));}}
 const login=await action('/accesso','Accedi',{username:'Alessio',password:'test-only'});assert.ok(login.cookie);
 const viewer=await action('/accesso','Accedi',{username:'Gianluca',password:'test-only'});assert.ok(viewer.cookie);
 const make=(extra={})=>({name:'Test event',day:'2099-01-11',eventType:'Compleanno',phone:'+39 333 1234567',description:'Test',start:'09:00',end:'12:00',amount:'200',depositReceived:'yes',deposit:'50',paid:'no',cleaning:'yes',...extra});
 assert.match((await action('/eventi','Prenota evento',make(),login.cookie)).text,/"booking"/);
 assert.match((await action('/eventi','Prenota evento',make({name:'Adjacent',start:'12:00',end:'14:00'}),login.cookie)).text,/"booking"/);
 assert.match((await action('/eventi','Prenota evento',make({start:'11:00',end:'13:00'}),login.cookie)).text,/già prenotato/);
 assert.match((await action('/eventi','Prenota evento',make({day:'2099-01-10'}),login.cookie)).text,/già prenotato/);
 assert.match((await action('/eventi','Prenota evento',make({day:'2099-01-12',eventType:'Altro',description:''}),login.cookie)).text,/descrizione/);
 assert.match((await action('/eventi','Prenota evento',make({day:'2099-01-12',deposit:'201'}),login.cookie)).text,/acconto/);
 assert.match((await action('/eventi','Prenota evento',make({day:'2099-01-12',start:'12:00',end:'12:00'}),login.cookie)).text,/fine/);
 const race=await Promise.all(['Race1','Race2'].map(name=>action('/eventi','Prenota evento',make({day:'2099-01-12',name}),login.cookie)));
 assert.equal(race.filter(r=>r.text.includes('"booking"')).length,1);
 const countBefore=(await client.query('SELECT count(*)::int AS n FROM events')).rows[0].n;
 const forged=await action('/eventi','Prenota evento',make({day:'2099-01-13'}),login.cookie,viewer.cookie);assert.equal(forged.status,500);
 assert.equal((await client.query('SELECT count(*)::int AS n FROM events')).rows[0].n,countBefore);
 const dashboard='/gestione/eventi?mese=2099-01';
 const readOnly=(await page(dashboard,viewer.cookie)).text;assert.ok(!readOnly.includes('Salva pagamenti'));assert.ok(!readOnly.includes('Elimina prenotazione'));assert.ok(!readOnly.includes('href="/gestione/credenziali"'));
 assert.equal((await page('/eventi',viewer.cookie)).response.headers.get('location'),'/gestione/eventi');
 assert.equal((await page('/gestione/credenziali',viewer.cookie)).response.headers.get('location'),'/');
 const searched=(await page('/?giorno=2099-01-11',viewer.cookie)).text;
 for(const name of ['Cerca disponibilità','Existing field','Test event','Adjacent','09:00','12:00'])assert.ok(searched.includes(name),name);
 const free=(await page('/?giorno=2099-02-01',viewer.cookie)).text;assert.ok(free.includes('CVA libero per tutta la giornata'));assert.ok(free.includes('Nessuna prenotazione per questa data'));
 assert.ok((await page('/?giorno=bad',viewer.cookie)).text.includes('Inserisci una data valida'));
 assert.ok(!(await page('/eventi',login.cookie)).text.includes('Disponibilità CVA'));
 const availability=await fetch(base+'/gestione/eventi/disponibilita?giorno=2099-01-11',{headers:{cookie:viewer.cookie}});assert.equal((await availability.json()).length,2);
 assert.equal((await page('/gestione/eventi/disponibilita?giorno=2099-01-11')).response.headers.get('location'),'/accesso');
 assert.match((await action(dashboard,'Salva pagamenti',{amount:'200',depositReceived:'yes',deposit:'75',paid:'no',cleaning:'yes'},login.cookie)).text,/aggiornati/);
 const updated=(await client.query("SELECT * FROM events WHERE name='Existing event'")).rows[0];assert.equal(updated.deposit_cents,7500);assert.equal(updated.paid_at,null);assert.equal(updated.cleaning_booked,true);
 assert.match((await action(dashboard,'Salva pagamenti',{amount:'200',depositReceived:'no',paid:'yes',cleaning:'no'},login.cookie)).text,/aggiornati/);
 const independent=(await client.query('SELECT paid_at IS NOT NULL AS paid, cleaning_booked FROM events WHERE id=$1',[updated.id])).rows[0];assert.equal(independent.paid,true);assert.equal(independent.cleaning_booked,false);
 await action(dashboard,'Salva pagamenti',{amount:'200',depositReceived:'yes',deposit:'75',paid:'no',cleaning:'yes'},login.cookie);
 assert.equal((await action(dashboard,'Salva pagamenti',{amount:'200',depositReceived:'no',paid:'yes',cleaning:'no'},login.cookie,viewer.cookie)).status,500);
 assert.equal((await client.query('SELECT deposit_cents FROM events WHERE id=$1',[updated.id])).rows[0].deposit_cents,7500);
 const first=(await client.query("SELECT id FROM events WHERE name='Existing event'")).rows[0];
 assert.match((await action(dashboard,'Salva orario',{start:'15:00',end:'18:00'},login.cookie)).text,/aggiornato/);
 assert.equal((await client.query('SELECT start_time::text FROM events WHERE id=$1',[first.id])).rows[0].start_time,'15:00:00');
 for(const path of ['/gestione/eventi/calendario.png?mese=2099-01','/gestione/eventi/prenotazioni.png','/gestione/anteprima?sezione=eventi&mese=2099-01','/gestione/calendario.png?mese=2099-01']){
  const response=await fetch(base+path,{headers:{cookie:viewer.cookie},redirect:'manual'});assert.equal(response.status,200,path);const bytes=Buffer.from(await response.arrayBuffer());if(path.endsWith('prenotazioni.png'))await writeFile('/private/tmp/cva-report-test.png',bytes);if(path.includes('eventi/calendario'))await writeFile('/private/tmp/cva-calendar-test.png',bytes);
 }
 assert.equal((await client.query('SELECT amount_cents,paid_at IS NOT NULL AS paid FROM bookings')).rows[0].amount_cents,5000);
 const beforeDelete=(await client.query('SELECT count(*)::int AS n FROM events')).rows[0].n;
 assert.equal((await action(dashboard,'Elimina prenotazione di Existing event',{},login.cookie,viewer.cookie)).status,500);
 assert.equal((await client.query('SELECT count(*)::int AS n FROM events')).rows[0].n,beforeDelete);
 assert.equal((await action('/gestione/credenziali','Salva ruolo',{role:'admin'},login.cookie,viewer.cookie)).status,500);
 await client.query("UPDATE accounts SET access_role='viewer' WHERE username='Filippo'");
 assert.match((await action('/gestione/credenziali','Salva ruolo',{role:'viewer'},login.cookie)).text,/almeno un amministratore/);
 assert.match((await action('/gestione/credenziali','Elimina Alessio',{},login.cookie)).text,/almeno un amministratore/);

 assert.match((await action('/eventi','Prenota evento',make({day:'2099-01-31',name:'Overnight',start:'20:00',end:'03:00'}),login.cookie)).text,/"booking"/);
 assert.match((await action('/eventi','Prenota evento',make({day:'2099-02-01',start:'02:00',end:'04:00'}),login.cookie)).text,/già prenotato/);
 assert.match((await action('/eventi','Prenota evento',make({day:'2099-02-01',name:'After night',start:'03:00',end:'05:00'}),login.cookie)).text,/"booking"/);
 const followingDay=(await page('/?giorno=2099-02-01',viewer.cookie)).text;assert.ok(followingDay.includes('Overnight'));assert.ok(followingDay.includes('dal giorno prima'));
 const feb=(await page('/gestione/eventi?mese=2099-02',viewer.cookie)).text;assert.ok(!feb.includes('Overnight'));
 const jan=(await page('/gestione/eventi?mese=2099-01',viewer.cookie)).text;assert.ok(jan.includes('20:00–03:00'));assert.ok(jan.includes('(+1 giorno)'));assert.ok(!jan.includes('00:00–03:00 (dal giorno prima)'));
 const febPNG=await fetch(base+'/gestione/eventi/calendario.png?mese=2099-02',{headers:{cookie:viewer.cookie}});assert.equal(febPNG.status,200);await writeFile('/private/tmp/cva-overnight-test.png',Buffer.from(await febPNG.arrayBuffer()));
 assert.match((await action('/eventi','Prenota evento',make({day:'2099-02-02',name:'Midnight end',start:'20:00',end:'00:00'}),login.cookie)).text,/"booking"/);
 assert.ok(!(await page('/?giorno=2099-02-03',viewer.cookie)).text.includes('Midnight end'));

 if (process.env.PERF_OUTPUT) {
   await client.query("UPDATE events SET description=repeat('Descrizione evento ',100)");
   const measurements = {};
   for (const path of ['/', '/?giorno=2099-01-11', '/gestione/eventi?mese=2099-01']) {
     const timings=[];let bytes=0;
     for(let i=0;i<6;i++){const start=performance.now();const result=await page(path,login.cookie);const elapsed=performance.now()-start;if(i)timings.push(elapsed);bytes=Buffer.byteLength(result.text);}
     measurements[path]={medianMs:Number(timings.sort((a,b)=>a-b)[2].toFixed(1)),htmlBytes:bytes};
   }
   const pngTimes=[];
   for(let i=0;i<4;i++){const start=performance.now();const r=await fetch(base+'/gestione/eventi/calendario.png?mese=2099-01',{headers:{cookie:login.cookie}});assert.equal(r.status,200);await r.arrayBuffer();pngTimes.push(Number((performance.now()-start).toFixed(1)));}
   measurements.pngRequestsMs=pngTimes;
   await client.query("CREATE TEMP TABLE archive_benchmark AS SELECT gen_random_uuid() AS id, date '2100-01-01'+n AS booked_date, time '10:00' AS start_time, 'Evento'::text AS name FROM generate_series(0,29999) n");
   await client.query('ANALYZE archive_benchmark');
   const query="EXPLAIN (ANALYZE, FORMAT JSON) SELECT * FROM archive_benchmark WHERE booked_date >= date '2140-01-01' AND booked_date < date '2140-02-01' ORDER BY booked_date, start_time NULLS FIRST, id";
   const before=(await client.query(query)).rows[0]['QUERY PLAN'][0];
   await client.query('CREATE INDEX ON archive_benchmark(booked_date,start_time ASC NULLS FIRST,id)');
   const after=(await client.query(query)).rows[0]['QUERY PLAN'][0];
   measurements.archiveQuery={rows:30000,beforeMs:before['Execution Time'],afterMs:after['Execution Time'],beforePlan:before.Plan,afterPlan:after.Plan};
   await writeFile(process.env.PERF_OUTPUT,JSON.stringify(measurements,null,2));
 }
 if (process.env.CVA_VISUAL_CHECK === '1') { console.log('Visual test ready: events_test replaced by Alessio / test-only on port 3391'); await new Promise(resolve => process.once('SIGINT',resolve)); }

 console.log('PASS: migration idempotency, preserved credentials, roles, overlaps, concurrent conflicts, deposits, readonly forged actions, availability and PNG exports');
}finally{
 if(server){server.kill('SIGTERM');await new Promise(r=>server.once('exit',r));}
 await client.end();await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);await admin.end();
}
