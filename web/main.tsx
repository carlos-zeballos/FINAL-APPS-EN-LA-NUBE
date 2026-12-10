import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Service={id:number;name:string;kind:string;price:number;minutes:number;active:boolean};
type Booking={id:string;secret?:string;starts:string;ends:string;expires:string;price:number;due:number;status:string};
type Agenda=Booking & {name:string;phone:string;email:string|null;service:string;station:string};
type Payment={status:string;note:string|null;sincronizando?:boolean};
type History={at:string;actor:string;action:string;details:Record<string,unknown>};
const lima='America/Lima';
const money=(amount:number)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(amount/100);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:lima}).format(new Date());
const when=(iso:string)=>new Intl.DateTimeFormat('es-PE',{dateStyle:'medium',timeStyle:'short',timeZone:lima}).format(new Date(iso));
const statuses=['pendiente','confirmada','cancelada','expirada','atendida'];
const label=(value:string)=>value.replaceAll('_',' ');
async function api<T>(path:string, options:RequestInit={}, bearer?:string):Promise<T> {
  const headers=new Headers(options.headers);
  if(bearer) headers.set('Authorization','Bearer '+bearer);
  if(typeof options.body==='string') headers.set('Content-Type','application/json');
  const response=await fetch('/api/'+path,{...options,headers});
  if(!response.ok) {
    const error=await response.json().catch(()=>({}));
    throw new Error(error.error ?? 'La solicitud no se pudo completar.');
  }
  if(response.status===204) return undefined as T;
  return response.json();
}
function Field({name,children}:{name:string;children:ReactNode}) {return <label>{name}{children}</label>;}
function Feedback({busy,error,message}:{busy?:boolean;error?:string;message?:string}){
  return <>{busy&&<p role="status">Cargando…</p>}{error&&<p className="error" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}</>;
}
function Badge({value}:{value:string}){return <span className={'badge '+value}>{label(value)}</span>;}
function Customer(){
  const [services,setServices]=useState<Service[]>([]);
  const [service,setService]=useState<number>();
  const [date,setDate]=useState(today);
  const [times,setTimes]=useState<string[]>();
  const [time,setTime]=useState('');
  const [screen,setScreen]=useState('reservar');
  const [code,setCode]=useState('');
  const [booking,setBooking]=useState<Booking>();
  const [payment,setPayment]=useState<Payment>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const selected=services.find(row=>row.id===service);
  useEffect(()=>{
    let active=true;
    api<Service[]>('reservas/catalogo').then(rows=>{if(active){setServices(rows);setService(rows[0]?.id);}}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    setTime('');setTimes(undefined);
    if(!service||!date) return;
    let active=true;
    api<string[]>(`reservas/disponibilidad?service=${service}&date=${date}`).then(rows=>{if(active)setTimes(rows);})
      .catch(e=>{if(active){setTimes([]);setError(e.message);}});
    return ()=>{active=false;};
  },[service,date]);
  const work=async(action:()=>Promise<void>)=>{
    setBusy(true);setError('');setMessage('');
    try{await action();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  const lookup=async(value:string)=>{
    const [id,secret]=value.trim().split('.');
    if(!id||!secret) throw new Error('Introduce el código completo.');
    const found=await api<Booking>('reservas/citas/'+encodeURIComponent(id),{},secret);
    setBooking({...found,secret});
    setPayment(await api<Payment>('anticipos/'+found.id,{},secret));
  };
  function reserve(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=Object.fromEntries(new FormData(event.currentTarget));
    void work(async()=>{
      const row=await api<Booking>('reservas/citas',{method:'POST',body:JSON.stringify({...data,service,date,time})});
      setBooking(row);setPayment({status:'sin_comprobante',note:null});setCode(row.id+'.'+row.secret);setScreen('estado');
      setMessage('Solicitud registrada. Guarda tu código y adjunta el comprobante.');
    });
  }
  return <main className="customer">
    <section className="hero"><div className="hero-content"><p className="eyebrow">ESTUDIO DE BELLEZA · LIMA</p><h1>Tu próxima cita<br/>empieza aquí.</h1><p>Elige un tratamiento de pestañas, cejas o labios y consulta los horarios disponibles en el estudio.</p><div className="hours"><span>HORARIO DEL ESTUDIO</span><strong>Lun – sáb · 09:00 a 19:00</strong><small>Hora de Lima · Domingo cerrado</small></div></div></section>
    <section className="card">
      <nav className="tabs" aria-label="Reservas"><button aria-pressed={screen==='reservar'} onClick={()=>{setScreen('reservar');setError('');setMessage('');}}>Reservar</button><button aria-pressed={screen==='estado'} onClick={()=>{setScreen('estado');setError('');setMessage('');}}>Consultar estado</button></nav>
      <Feedback busy={busy} error={error} message={message}/>
      {screen==='reservar'?<form onSubmit={reserve}>
        <h2>Agenda tu visita</h2>{selected?.name.endsWith(" · demo")&&<p className="muted">El servicio seleccionado tiene precio y duración de demostración.</p>}
        <Field name="Servicio"><select value={service??''} onChange={e=>{setError('');setService(Number(e.target.value));}}>{services.length===0&&<option>Sin servicios disponibles</option>}{services.map(row=><option key={row.id} value={row.id}>{row.name} · {money(row.price)} · {row.minutes} min</option>)}</select></Field>
        <Field name="Fecha"><input type="date" min={today()} required value={date} onChange={e=>{setError('');setDate(e.target.value);}}/></Field>
        <fieldset><legend>Horario</legend>{times===undefined?<p role="status">{service&&date?'Consultando horarios…':'Selecciona servicio y fecha.'}</p>:times.length===0?<p>No hay horarios disponibles para esta fecha.</p>:<div className="slots">{times.map(slot=><button type="button" key={slot} aria-pressed={time===slot} onClick={()=>setTime(slot)}>{slot}</button>)}</div>}</fieldset>
        <div className="field-row"><Field name="Nombre"><input name="name" autoComplete="name" maxLength={100} minLength={2} required/></Field><Field name="Teléfono"><input name="phone" autoComplete="tel" type="tel" pattern="[+]?[0-9]{7,15}" required/></Field></div>
        <Field name="Correo (opcional)"><input name="email" autoComplete="email" type="email" maxLength={254}/></Field>
        {selected&&<Amounts price={selected.price} due={Math.floor((selected.price+2)/5)}/>}
        <button className="primary" disabled={!time||busy}>Solicitar reserva</button>
      </form>:<>
        <h2>Consulta tu reserva</h2>
        <form onSubmit={e=>{e.preventDefault();setBooking(undefined);setPayment(undefined);void work(()=>lookup(code));}}>
          <Field name="Código privado de reserva"><input value={code} required maxLength={110} onChange={e=>setCode(e.target.value)} autoComplete="off"/></Field>
          <button className="primary" disabled={busy}>Consultar</button>
        </form>
        {booking&&<div className="summary">
          <p><Badge value={booking.status}/> {when(booking.starts)}</p>
          <Amounts price={booking.price} due={booking.due}/>
          {booking.status==='pendiente'&&<p>Retención hasta {when(booking.expires)}.</p>}
          {payment&&<p>Anticipo <Badge value={payment.status}/>{payment.sincronizando&&' · Actualización pendiente'}{payment.note&&<><br/>{payment.note}</>}</p>}
          {booking.status==='pendiente'&&payment&&!payment.sincronizando&&['sin_comprobante','rechazado'].includes(payment.status)&&
          <form onSubmit={e=>{
            e.preventDefault();const file=new FormData(e.currentTarget).get('file') as File;
            void work(async()=>{
              if(file.size>5*1024*1024) throw new Error('El comprobante debe pesar hasta 5 MB.');
              await api('anticipos/'+booking.id,{method:'PUT',headers:{'Content-Type':file.type},body:file},booking.secret);
              await lookup(booking.id+'.'+booking.secret);setMessage('Comprobante recibido. La encargada revisará el anticipo.');
            });
          }}><Field name="Comprobante · PDF, JPG o PNG · máx. 5 MB"><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required/></Field><button className="primary" disabled={busy}>Enviar comprobante</button></form>}
        </div>}
      </>}
    </section>
  </main>;
}
function Amounts({price,due}:{price:number;due:number}){
  return <dl className="amounts"><div><dt>Total</dt><dd>{money(price)}</dd></div><div><dt>Anticipo 20 %</dt><dd>{money(due)}</dd></div><div><dt>Saldo</dt><dd>{money(price-due)}</dd></div></dl>;
}
function Staff(){
  const [session,setSession]=useState<{secret:string;role:string}>();
  const [rows,setRows]=useState<Agenda[]>();
  const [day,setDay]=useState(today);
  const [state,setState]=useState('');
  const [client,setClient]=useState('');
  const [selected,setSelected]=useState<Agenda>();
  const [payment,setPayment]=useState<Payment>();
  const [history,setHistory]=useState<History[]>([]);
  const [tab,setTab]=useState('agenda');
  const [catalog,setCatalog]=useState<Service[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [report,setReport]=useState<{accepted:number[];rejected:{row:number;error:string}[];repeated:boolean;preview:boolean}>();
  const [decision,setDecision]=useState<{event:string;key:string}>();
  const work=async(action:()=>Promise<void>)=>{
    setBusy(true);setError('');setMessage('');
    try{await action();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  const agenda=async(secret:string)=>{
    const params=new URLSearchParams();
    if(day)params.set('date',day);if(state)params.set('status',state);if(client)params.set('client',client);
    const list=await api<Agenda[]>('reservas/personal/agenda?'+params,{},secret);
    setRows(list);return list;
  };
  const detail=async(row:Agenda)=>{
    setSelected(row);setPayment(undefined);setHistory([]);
    const [next,events]=await Promise.all([
      api<Payment>(`anticipos/${row.id}?personal=1`,{},session?.secret),
      api<History[]>(`reservas/personal/citas/${row.id}/historial`,{},session?.secret),
    ]);
    setPayment(next);setHistory(events);
  };
  const refresh=async(row:Agenda)=>{
    const list=await agenda(session!.secret);
    const updated=list.find(item=>item.id===row.id);
    if(updated)await detail(updated);else setSelected(undefined);
  };
  if(!session) return <main className="staff"><section className="card login"><h1>Acceso del personal</h1><Feedback busy={busy} error={error}/><form onSubmit={e=>{
    e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
    void work(async()=>{const login=await api<{secret:string;role:string}>('reservas/personal/login',{method:'POST',body:JSON.stringify(data)});setSession(login);await agenda(login.secret);});
  }}><Field name="Usuario"><input name="name" autoComplete="username" required/></Field><Field name="Contraseña"><input name="password" type="password" autoComplete="current-password" required/></Field><button className="primary" disabled={busy}>Iniciar sesión</button></form></section></main>;
  return <main className="staff"><section className="card"><div className="staff-head"><h1>Panel del estudio</h1><button disabled={busy} onClick={()=>void work(async()=>{
    await api('reservas/personal/logout',{method:'POST'},session.secret);setSession(undefined);setRows(undefined);setSelected(undefined);setTab('agenda');
  })}>Cerrar sesión</button></div>
  <nav className="tabs" aria-label="Administración">
    <button aria-pressed={tab==='agenda'} onClick={()=>setTab('agenda')}>Agenda</button>
    {session.role==='admin'&&<><button aria-pressed={tab==='servicios'} disabled={busy} onClick={()=>void work(async()=>{setCatalog(await api<Service[]>('reservas/personal/servicios',{},session.secret));setTab('servicios');})}>Servicios</button><button aria-pressed={tab==='importar'} onClick={()=>setTab('importar')}>Importar CSV</button></>}
  </nav>
  <Feedback busy={busy} error={error} message={message}/>
  {tab==='agenda'&&<>
    <form className="filters" onSubmit={e=>{e.preventDefault();setSelected(undefined);void work(async()=>{await agenda(session.secret);});}}>
      <Field name="Fecha (vacía para historial)"><input type="date" value={day} onChange={e=>setDay(e.target.value)}/></Field>
      <Field name="Estado"><select value={state} onChange={e=>setState(e.target.value)}><option value="">Todos</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></Field>
      <Field name="Cliente o teléfono"><input value={client} onChange={e=>setClient(e.target.value)}/></Field><button disabled={busy}>Filtrar</button>
    </form>
    {rows?.length?<div className="table-wrap"><table><thead><tr><th>Turno</th><th>Cliente</th><th>Servicio y estación</th><th>Estado</th><th>Detalle</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{when(row.starts)}</td><td>{row.name}</td><td>{row.service} · {row.station}</td><td><Badge value={row.status}/></td><td><button disabled={busy} onClick={()=>void work(()=>detail(row))}>Abrir</button></td></tr>)}</tbody></table></div>:<p>{busy?'Cargando agenda…':'No hay reservas para estos filtros.'}</p>}
    {selected&&<section className="summary"><h2>{selected.name}</h2><p>{selected.phone}{selected.email&&' · '+selected.email} · <Badge value={selected.status}/></p>
      <Amounts price={selected.price} due={selected.due}/>
      {payment&&<p>Anticipo <Badge value={payment.status}/>{payment.sincronizando&&' · Actualización pendiente'}{payment.note&&' · '+payment.note}</p>}
      {payment&&payment.status!=='sin_comprobante'&&<button disabled={busy} onClick={()=>void work(async()=>{
        const res=await fetch(`/api/anticipos/${selected.id}/comprobante`,{headers:{Authorization:'Bearer '+session.secret}});
        if(!res.ok)throw new Error('No se pudo descargar el comprobante.');
        const url=URL.createObjectURL(await res.blob());const link=document.createElement('a');
        link.href=url;link.download=res.headers.get('content-disposition')?.match(/comprobante\.(pdf|jpg|png)/)?.[0]??'comprobante';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      })}>Descargar comprobante</button>}
      {selected.status==='pendiente'&&payment?.status==='en_revision'&&<form onSubmit={e=>{
        e.preventDefault();const data=new FormData(e.currentTarget);const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');const note=String(data.get('note')).trim();
        const key=JSON.stringify([selected.id,action,note]);const event=decision?.key===key?decision.event:crypto.randomUUID();setDecision({event,key});
        void work(async()=>{const result=await api<{result:string}>(`anticipos/${selected.id}/revision`,{method:'POST',body:JSON.stringify({event,action,note})},session.secret);
          await refresh(selected);setMessage(result.result==='cerrada'?'La cita se cerró antes de aplicar la revisión.':result.result==='pendiente'?'Revisión guardada. La agenda se actualizará automáticamente.':'Revisión aplicada.');});
      }}><Field name="Observaciones de revisión"><textarea name="note" maxLength={500}/></Field><div className="actions"><button value="aprobado" disabled={busy}>Aprobar y confirmar</button><button value="rechazado" disabled={busy}>Rechazar</button></div></form>}
      {['pendiente','confirmada'].includes(selected.status)&&<form onSubmit={e=>{
        e.preventDefault();const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
        const data=action==='reprogramar'?Object.fromEntries(new FormData(e.currentTarget)):{};
        void work(async()=>{await api(`reservas/personal/citas/${selected.id}`,{method:'PATCH',body:JSON.stringify({...data,action})},session.secret);await refresh(selected);setMessage('Cita actualizada.');});
      }}><h3>Gestionar cita</h3><div className="field-row"><Field name="Nueva fecha"><input type="date" name="date" min={today()} required/></Field><Field name="Nueva hora"><input type="time" name="time" min="09:00" max="18:45" step={900} required/></Field></div>
        <div className="actions"><button value="reprogramar" disabled={busy}>Reprogramar</button><button value="cancelar" formNoValidate disabled={busy}>Cancelar cita</button>{selected.status==='confirmada'&&<button value="atender" formNoValidate disabled={busy}>Marcar atendida</button>}</div></form>}
      <h3>Historial</h3>{history.length?<ol>{history.map((event,index)=><li key={index}>{when(event.at)} · {event.actor} · {event.action}{typeof event.details.starts==='string'&&' · '+when(event.details.starts)}</li>)}</ol>:<p>Sin cambios registrados.</p>}
    </section>}
  </>}
  {tab==='servicios'&&session.role==='admin'&&<div className="catalog">
    {[...catalog,{id:0,name:'',price:5000,minutes:60,kind:'pestañas',active:true}].map(row=><form key={row.id} onSubmit={e=>{
      e.preventDefault();const form=e.currentTarget;const data=new FormData(form);
      void work(async()=>{await api('reservas/personal/servicios/'+(row.id||'nuevo'),{method:'PUT',body:JSON.stringify({name:data.get('name'),kind:data.get('kind'),price:Number(data.get('price')),minutes:Number(data.get('minutes')),active:data.has('active')})},session.secret);
        setCatalog(await api<Service[]>('reservas/personal/servicios',{},session.secret));if(!row.id)form.reset();setMessage('Servicio guardado.');});
    }}><h3>{row.id?'Servicio '+row.id:'Nuevo servicio'}</h3><Field name="Nombre"><input name="name" required defaultValue={row.name}/></Field><Field name="Estación compatible"><select name="kind" defaultValue={row.kind}><option>pestañas</option><option>cejas/labios</option></select></Field>
      <div className="field-row"><Field name="Precio en céntimos"><input name="price" type="number" min={5} max={10000000} required defaultValue={row.price}/></Field><Field name="Duración en minutos"><input name="minutes" type="number" min={15} max={600} required defaultValue={row.minutes}/></Field></div>
      <label className="check"><input name="active" type="checkbox" defaultChecked={row.active}/> Disponible en catálogo</label><button disabled={busy}>Guardar</button></form>)}
  </div>}
  {tab==='importar'&&session.role==='admin'&&<form onSubmit={e=>{
    e.preventDefault();const file=new FormData(e.currentTarget).get('csv') as File;
    const preview=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')!=='apply';
    void work(async()=>{if(file.size>200000)throw new Error('El CSV debe pesar hasta 200 kB.');
      setReport(await api('reservas/personal/importar',{method:'POST',body:JSON.stringify({csv:await file.text(),preview})},session.secret));});
  }}><h2>Importar citas históricas</h2><p>Usa identificadores del catálogo y fechas de citas ya atendidas.</p>
    <a href="/plantilla.csv" download>Descargar plantilla CSV</a><Field name="Archivo CSV"><input name="csv" type="file" accept=".csv" required/></Field>
    <div className="actions"><button disabled={busy}>Validar archivo</button><button value="apply" disabled={busy}>Importar filas válidas</button></div>
    {report&&<section className="summary" aria-live="polite"><h3>{report.repeated?'Archivo ya procesado':report.preview?'Vista previa':'Resultado de importación'}</h3><p>Aceptadas ({report.accepted.length}) · {report.accepted.join(', ')||'—'}</p><p>Rechazadas ({report.rejected.length})</p><ul>{report.rejected.map(row=><li key={row.row}>Fila {row.row} · {row.error}</li>)}</ul></section>}
  </form>}
  </section></main>;
}
function App(){
  const [staff,setStaff]=useState(location.hash==='#personal');
  useEffect(()=>{const listener=()=>setStaff(location.hash==='#personal');window.addEventListener('hashchange',listener);return()=>window.removeEventListener('hashchange',listener);},[]);
  return <><header><a className="brand" href="#"><strong>nao<span>.</span></strong><small>LASH STUDIO</small></a><a className="staff-link" href={staff?'#':'#personal'}>{staff?'Volver a reservas':'Acceso del personal'}</a></header>{staff?<Staff/>:<Customer/>}<footer>Nao Lash Studio · Proyecto académico IDAT</footer></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
