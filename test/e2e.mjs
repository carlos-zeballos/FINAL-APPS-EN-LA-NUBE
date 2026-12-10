import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const base = process.env.TEST_URL ?? 'http://127.0.0.1:8080';
const reservations = '/api/reservas';
const payments = '/api/anticipos';
const day = offset => {
  const local = new Date(Date.now() - 5*3600000);
  local.setUTCDate(local.getUTCDate() + offset);
  return [local.toISOString().slice(0,10),local.getUTCDay()];
};
const next = Array.from({length:9},(_,i)=>day(i+1)).filter(([,weekday])=>weekday!==0).map(([date])=>date);
const sunday = Array.from({length:7},(_,i)=>day(i+1)).find(([,weekday])=>weekday===0)[0];
async function call(path,{method='GET',body,secret,status=200,raw=false}={}) {
  const headers = {};
  if(secret) headers.Authorization='Bearer '+secret;
  if(body) headers['Content-Type']=raw?'application/pdf':'application/json';
  const response=await fetch(base+path,{method,headers,body:body&&(raw?body:JSON.stringify(body))});
  const result=raw && response.status===200?Buffer.from(await response.arrayBuffer()):await response.text();
  assert.equal(response.status,status,`${method} ${path} ${typeof result==='string'?result:''}`);
  return result && typeof result==='string' && response.headers.get('content-type')?.includes('json')?JSON.parse(result):result;
}
const catalog = await call(reservations+'/catalogo');
const lash = catalog.find(row=>row.name==='Lash lifting · demo');
const brows = catalog.find(row=>row.name==='Diseño de cejas · demo');
assert.ok(lash && brows);
const booking=(service,date,time,phone='900000001')=>({service:service.id,date,time,name:'Cliente Demo',phone,email:'demo@example.test'});
const reserve=(body,status=201)=>call(reservations+'/citas',{method:'POST',body,status});
const get=(row,secret=row.secret,status=200)=>call(reservations+'/citas/'+row.id,{secret,status});
const available=async(service,date)=>call(`${reservations}/disponibilidad?service=${service.id}&date=${date}`);
const login=(name,password)=>call(reservations+'/personal/login',{method:'POST',body:{name,password}});
await call(reservations+'/personal/agenda',{status:401});
const admin=(await login('admin',process.env.ADMIN_PASSWORD ?? 'LocalAdminDemo123')).secret;
const staff=(await login('encargada',process.env.ENCARGADA_PASSWORD ?? 'LocalStaffDemo123')).secret;
await call(reservations+'/personal/servicios',{secret:staff,status:403});
await reserve(booking(lash,sunday,'09:00'),400);
await reserve(booking(lash,next[0],'08:45'),400);
await reserve(booking(lash,next[0],'18:15'),400);
assert.deepEqual(await available(lash,sunday),[]);
const simultaneous=await Promise.allSettled([0,1].map(()=>reserve(booking(brows,next[0],'09:00'))));
assert.equal(simultaneous.filter(row=>row.status==='fulfilled').length,1);
assert.match(simultaneous.find(row=>row.status==='rejected').reason.message,/409/);
const row=simultaneous.find(row=>row.status==='fulfilled').value;
const [first,second]=await Promise.all(['900000002','900000003'].map(phone=>reserve(booking(lash,next[0],'09:00',phone))));
assert.equal(first.due,1781);
await reserve(booking(lash,next[0],'09:00'),409);
assert.ok(!(await available(lash,next[0])).includes('09:00'));
await get(first,row.secret,404);
const file=new TextEncoder().encode('%PDF-1.4\nComprobante ficticio\n%%EOF');
const upload=(b,bytes=file,status=204)=>call(payments+'/'+b.id,{method:'PUT',secret:b.secret,body:bytes,raw:true,status});
await upload(first,Buffer.from('no es PDF'),400);
await upload(first);
assert.equal((await get(first)).status,'pendiente');
await call(payments+'/'+first.id+'/comprobante',{status:401});
await call(payments+'/'+first.id+'/comprobante',{secret:first.secret,status:401});
assert.deepEqual(await call(payments+'/'+first.id+'/comprobante',{secret:staff,raw:true}),Buffer.from(file));
const review=async (action,note,event=randomUUID())=>call(payments+'/'+first.id+'/revision',{method:'POST',secret:staff,body:{event,action,note}});
assert.equal((await review('rechazado','Prueba ilegible')).result,'aplicado');
assert.equal((await get(first)).status,'pendiente');
await upload(first);
const event=randomUUID();
assert.equal((await review('aprobado','Verificado para la prueba',event)).result,'aplicado');
assert.equal((await review('aprobado','Verificado para la prueba',event)).result,'aplicado');
assert.equal((await get(first)).status,'confirmada');
const history=()=>call(`${reservations}/personal/citas/${first.id}/historial`,{secret:staff});
assert.equal((await history()).filter(h=>h.action==='confirmada').length,1);
const change=(b,body,status=204)=>call(reservations+'/personal/citas/'+b.id,{method:'PATCH',secret:staff,body,status});
const taken=await reserve(booking(brows,next[0],'11:00'));
await change(row,{action:'reprogramar',date:next[0],time:'11:15'},409);
await change(taken,{action:'cancelar'});
assert.ok((await available(brows,next[0])).includes('11:00'));
await change(row,{action:'reprogramar',date:next[0],time:'11:15'});
assert.ok((await available(brows,next[0])).includes('09:00'));
assert.equal((await get(row)).starts.slice(11,16),'16:15');

const csv=`service,date,time,name,phone,email
${brows.id},2025-01-06,09:00,Cliente Histórico,900000005,
${brows.id},2025-01-06,09:00,Cliente Histórico,900000005,
${brows.id},2025-01-06,09:15,Cliente Conflicto,900000006,
${brows.id},2025-01-05,09:00,Cliente Domingo,900000007,
`;
const csvImport=preview=>call(reservations+'/personal/importar',{method:'POST',secret:admin,body:{csv,preview}});
for(const preview of [true,false]){
  const report=await csvImport(preview);
  assert.equal(report.preview,preview);
  assert.deepEqual(report.accepted,[2]);
  assert.equal(report.rejected.length,3);
}
assert.equal((await csvImport(false)).repeated,true);
await call(reservations+'/personal/logout',{method:'POST',secret:admin,status:204});
await call(reservations+'/personal/agenda',{secret:admin,status:401});
await writeFile(process.env.TEST_STATE ?? '/tmp/nao-e2e-state.json',JSON.stringify({first,second,file:[...file]}),{mode:0o600});
console.log('Integración HTTP: concurrencia, reglas, roles, comprobantes, revisiones, reprogramación, cancelación e importación verificados.');
