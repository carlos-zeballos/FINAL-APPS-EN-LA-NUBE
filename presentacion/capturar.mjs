import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
const fixtureName = 'Cliente ficticio · expo ' + Date.now().toString().slice(-5);
const origin=process.env.NAO_CAPTURE_URL ?? 'http://127.0.0.1:18089';
const envFile=process.env.NAO_CAPTURE_ENV ?? (await readFile('/tmp/nao-public-env-path','utf8')).trim();
const env=Object.fromEntries((await readFile(envFile,'utf8')).split('\n').filter(s=>s.includes('=')&&!s.startsWith('#')).map(s=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)]));
const chromePath=process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile=await mkdtemp('/tmp/nao-chrome-cdp-');
const chrome=spawn(chromePath,
  ['--headless','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank']);
try {
  const host=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('CDP timeout')),9000);
    chrome.stderr.on('data',data=>{const match=String(data).match(/DevTools listening on ws:\/\/([^/]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
    chrome.once('error',reject);
  });
  const [page]=await (await fetch('http://'+host+'/json/list')).json();
  const socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  let id=0;
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const request=++id;
    const listener=event=>{
      const message=JSON.parse(event.data);
      if(message.id!==request)return;
      socket.removeEventListener('message',listener);
      if(message.error)reject(Error(message.error.message));else resolve(message.result);
    };
    socket.addEventListener('message',listener);
    socket.send(JSON.stringify({id:request,method,params}));
  });
  const query=async expression=>{
    const result=await call('Runtime.evaluate',{expression,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const eventually=async expression=>{
    for(let i=0;i<40;i++){if(await query("Boolean("+expression+")"))return;await delay(150);}
    assert.fail(expression);
  };
  const click=(label)=>query(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled)?.click()`);
  const field=(selector,value)=>query(`(()=>{
    const el=document.querySelector(${JSON.stringify(selector)});
    const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set;
    setter.call(el,${JSON.stringify(value)});
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  const shown=(value)=>eventually(`document.body.innerText.includes(${JSON.stringify(value)})`);
  const screenshot=async (name, selector, tailSelector)=>{
    await query(`document.querySelectorAll('input[autocomplete=off]').forEach(e=>{e.style.webkitTextSecurity='disc';e.blur()})`);
    const clip=await query(`(()=>{
      const a=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      const b=document.querySelector(${JSON.stringify(tailSelector??selector)}).getBoundingClientRect();
      return {x:Math.max(0,Math.floor(a.left+scrollX-6)),y:Math.max(0,Math.floor(a.top+scrollY-6)),
        width:Math.ceil(a.width+12),height:Math.ceil(b.bottom-a.top+12),scale:1};
    })()`);
    const {data}=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
    await writeFile(new URL('capturas/'+name+'.png', import.meta.url),Buffer.from(data,'base64'));
  };
  await call('Emulation.setDeviceMetricsOverride',{width:1320,height:1040,deviceScaleFactor:1.5,mobile:false});
  await call('Page.navigate',{url:origin+'/'});
  await eventually("document.querySelectorAll('select option').length===3");
  const date=new Date(Date.now()-5*3600000+86400000);
  if(date.getUTCDay()===0)date.setUTCDate(date.getUTCDate()+1);
  const day=date.toISOString().slice(0,10);
  await field('input[type=date]',day);
  await eventually("document.querySelectorAll('.slots button').length > 0");
  await query("document.querySelector('.slots button').click()");
  await screenshot('01-catalogo-horario','.customer','.customer .card');
  await field('input[name=name]',fixtureName);
  await field('input[name=phone]','900000042');
  await click('Solicitar reserva');
  await shown('Solicitud registrada');
  await screenshot('02-reserva-anticipo','.customer .card');
  const code=await query("document.querySelector('input[autocomplete=off]').value");
  const root=await call('DOM.getDocument');
  const {nodeId}=await call('DOM.querySelector',{nodeId:root.root.nodeId,selector:'input[type=file]'});
  await call('DOM.setFileInputFiles',{nodeId,files:[fileURLToPath(new URL('../docs/comprobante-demo.pdf',import.meta.url))]});
  await click('Enviar comprobante');
  await shown('Comprobante recibido');
  await screenshot('03-comprobante-recibido','.customer .card');
  await query("document.querySelector('.staff-link').click()");
  await eventually("document.querySelector('input[name=password]')");
  await field('.login input[name=name]','admin');
  await field('.login input[name=password]',env.ADMIN_PASSWORD);
  await query("document.querySelector('.login form').requestSubmit()");
  await shown('Panel del estudio');
  await field('.filters input[type=date]',day);
  await eventually("!document.querySelector('.filters button').disabled");
  await click('Filtrar');
  await shown(fixtureName);
  await screenshot('04-agenda','.staff .card');
  await query(`[...document.querySelectorAll('tr')].find(r=>r.innerText.includes(${JSON.stringify(fixtureName)})).querySelector('button').click()`);
  await shown('Aprobar y confirmar');
  await field('textarea[name=note]','Verificado en la demostración académica.');
  await screenshot('05-revision-manual','.staff .summary','.staff .summary form');
  await click('Aprobar y confirmar');
  await shown('Revisión aplicada');
  await shown('Historial');
  await screenshot('06-historial','.staff .summary');
  await click('Cerrar sesión');
  await shown('Acceso del personal');
  await query("document.querySelector('.staff-link').click()");
  await click('Consultar estado');
  await field('input[autocomplete=off]',code);
  await click('Consultar');
  await shown('confirmada');
  await shown('aprobado');
  await screenshot('07-estado-confirmado','.customer .card');
  socket.close();
  console.log('7 capturas reales guardadas.');
} finally {
  chrome.kill();
  await delay(500);
  await rm(profile,{recursive:true,force:true,maxRetries:4});
}
