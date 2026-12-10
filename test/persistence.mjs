import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const {first,file}=JSON.parse(await readFile(process.env.TEST_STATE ?? '/tmp/nao-e2e-state.json','utf8'));
const base=process.env.TEST_URL ?? 'http://127.0.0.1:8080';
let res;
for(let i=0;i<30;i++){
  res=await fetch(base+'/api/reservas/citas/'+first.id,{headers:{Authorization:'Bearer '+first.secret}}).catch(()=>null);
  const ready=await fetch(base+'/api/anticipos/'+first.id,{headers:{Authorization:'Bearer '+first.secret}}).catch(()=>null);
  if(res?.ok && ready?.ok)break;
  await new Promise(resolve=>setTimeout(resolve,1000));
}
assert.equal(res?.status,200);
assert.equal((await res.json()).status,'confirmada');
const login=await fetch(base+'/api/reservas/personal/login',{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({name:'encargada',password:process.env.ENCARGADA_PASSWORD ?? 'LocalStaffDemo123'})});
assert.equal(login.status,200);
const secret=(await login.json()).secret;
const download=await fetch(base+'/api/anticipos/'+first.id+'/comprobante',{headers:{Authorization:'Bearer '+secret}});
assert.equal(download.status,200);
assert.deepEqual(new Uint8Array(await download.arrayBuffer()),Uint8Array.from(file));
console.log('Cita y comprobante recuperados después del reinicio.');
