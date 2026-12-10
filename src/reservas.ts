import express from 'express';
import { randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { parse } from 'csv-parse/sync';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type pg from 'pg';
import { app, bearer, digest, due, errors, fail, hold, internal, pool, token, transaction } from './common.js';
import { timeRange } from './schedule.js';

const db = pool('reservas');
const server = app();
const date = z.iso.date();
const hour = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const id = z.uuid();
const positiveId = z.coerce.number().int().positive().max(2147483647);
const input = z.object({service:positiveId, date, time:hour, name:z.string().trim().min(2).max(100),
  phone:z.string().regex(/^\+?[0-9]{7,15}$/),email:z.union([z.email().max(254),z.literal('')]).optional()});
const serviceInput = z.object({name:z.string().trim().min(2).max(100),kind:z.enum(['pestañas','cejas/labios']),
  price:z.number().int().min(5).max(10000000),minutes:z.number().int().min(15).max(600),active:z.boolean()});
const status = z.enum(['pendiente','confirmada','cancelada','expirada','atendida']);

async function staff(raw:string, admin = false) {
  const {rows:[user]} = await db.query('SELECT u.id,u.role FROM sessions s JOIN staff u ON u.id=s.staff WHERE token=$1 AND expires>now()',[digest(raw)]);
  if (!user) fail(401,'Inicia sesión.');
  if (admin && user.role !== 'admin') fail(403,'Se requiere el rol administradora.');
  return user as {id:string;role:string};
}
async function log(client:pg.PoolClient, booking:string, actor:string, action:string, details:unknown = {}) {
  await client.query('INSERT INTO history(booking,actor,action,details) VALUES($1,$2,$3,$4)',[booking,actor,action,JSON.stringify(details)]);
}
async function expire(client:pg.PoolClient) {
  await client.query(`WITH changed AS (
    UPDATE bookings SET status='expirada' WHERE status='pendiente' AND expires<=clock_timestamp() RETURNING id
  ) INSERT INTO history(booking,actor,action,details) SELECT id,'sistema','expirada','{}' FROM changed`);
}
async function schedule<T>(work:(client:pg.PoolClient)=>Promise<T>, preview = false) {
  return transaction(db, async client => {
    // Serialize schedule mutations, including CSV previews. PostgreSQL also enforces the exclusion constraint.
    await client.query('SELECT pg_advisory_xact_lock(42193)');
    await expire(client);
    return work(client);
  },preview);
}
async function station(client:pg.PoolClient, kind:string, starts:Date, ends:Date, except?:string) {
  const {rows:[slot]} = await client.query(`SELECT s.id FROM stations s WHERE kind=$1 AND NOT EXISTS (
    SELECT 1 FROM bookings b WHERE b.station=s.id AND b.status IN ('pendiente','confirmada','atendida')
    AND b.starts<$3 AND b.ends>$2 AND b.id IS DISTINCT FROM $4::uuid
  ) ORDER BY s.id LIMIT 1`,[kind,starts,ends,except ?? null]);
  if (!slot) fail(409,'No quedan estaciones disponibles para ese horario.');
  return slot.id;
}
async function create(client:pg.PoolClient, data:z.infer<typeof input>, actor:string, historical = false) {
  const {rows:[service]} = await client.query('SELECT * FROM services WHERE id=$1 AND (active OR $2)',[data.service,historical]);
  if (!service) fail(404,'Servicio no disponible.');
  const [starts,ends] = timeRange(data.date,data.time,service.minutes,historical);
  if (historical && +ends > Date.now()) fail(400,'La importación admite citas históricas ya atendidas.');
  const assigned = await station(client,service.kind,starts,ends);
  const booking = randomUUID(), secret = token(), amount = due(service.price);
  const {rows:[row]} = await client.query(`INSERT INTO bookings(id,token,service,station,name,phone,email,starts,ends,expires,price,minutes,due,status)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,least($8,now()+$10*interval '1 minute'),$11,$12,$13,$14)
    RETURNING id,starts,ends,expires,price,minutes,due,status`,
    [booking,digest(secret),service.id,assigned,data.name,data.phone,data.email || null,starts,ends,hold,service.price,service.minutes,amount,historical?'atendida':'pendiente']);
  await log(client,booking,actor,historical?'importada':'creada',{station:assigned,starts,ends});
  return {...row,secret};
}

server.get('/health',async (_req,res)=>{await db.query('SELECT 1 FROM stations LIMIT 1');res.send('ok');});
server.get('/api/reservas/catalogo',async (_req,res)=>res.json((await db.query('SELECT * FROM services WHERE active ORDER BY id')).rows));
server.get('/api/reservas/disponibilidad',async (req,res)=>{
  const q=z.object({service:positiveId,date}).parse(req.query);
  const result=await schedule(async client=>{
    const {rows:[service]}=await client.query('SELECT * FROM services WHERE id=$1 AND active',[q.service]);
    if (!service) fail(404,'Servicio no disponible.');
    const {rows}=await client.query(`SELECT s.id,b.starts,b.ends FROM stations s LEFT JOIN bookings b ON b.station=s.id
      AND b.status IN ('pendiente','confirmada','atendida') AND (b.starts AT TIME ZONE 'America/Lima')::date=$2::date WHERE s.kind=$1`,[service.kind,q.date]);
    const times:string[]=[];
    for(let minute=540;minute+service.minutes<=1140;minute+=15){
      const time=`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
      try {
        const [start,end]=timeRange(q.date,time,service.minutes);
        if(rows.some(row=>!rows.some(b=>b.id===row.id && b.starts<end && b.ends>start))) times.push(time);
      } catch(error) { if ((error as {status?:number}).status!==400) throw error; }
    }
    return times;
  });
  res.json(result);
});
server.post('/api/reservas/citas',async (req,res)=>res.status(201).json(await schedule(client=>create(client,input.parse(req.body),'cliente'))));
server.get('/api/reservas/citas/:id',async (req,res)=>{
  const booking=id.parse(req.params.id);
  const row=await schedule(async client=>(await client.query('SELECT id,starts,ends,expires,price,minutes,due,status FROM bookings WHERE id=$1 AND token=$2',[booking,digest(bearer(req))])).rows[0]);
  if(!row) fail(404,'Reserva no encontrada.');
  res.json(row);
});
server.post('/api/reservas/personal/login',rateLimit({windowMs:600000,limit:15,message:{error:'Intenta más tarde.'}}),async(req,res)=>{
  const {name,password}=z.object({name:z.string().max(40),password:z.string().max(256)}).parse(req.body);
  const {rows:[user]}=await db.query('SELECT * FROM staff WHERE id=$1',[name]);
  const [salt,hash]=(user?.hash ?? 'sin-usuario:'+'00'.repeat(64)).split(':');
  const computed=await promisify(scrypt)(password,salt,64) as Buffer;
  if(!timingSafeEqual(computed,Buffer.from(hash,'hex')) || !user) fail(401,'Credenciales incorrectas.');
  const secret=token();
  await db.query('DELETE FROM sessions WHERE expires<=now()');
  await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '8 hours')",[digest(secret),name]);
  res.json({secret,role:user.role});
});
server.post('/api/reservas/personal/logout',async(req,res)=>{
  await db.query('DELETE FROM sessions WHERE token=$1',[digest(bearer(req))]);res.sendStatus(204);
});
server.get('/api/reservas/personal/agenda',async(req,res)=>{
  await staff(bearer(req));
  const q=z.object({date:date.optional(),status:status.optional(),client:z.string().max(100).optional()}).parse(req.query);
  const rows=await schedule(async client=>(await client.query(`SELECT b.id,b.name,b.phone,b.email,b.station,b.starts,b.ends,b.status,b.price,b.due,s.name AS service
    FROM bookings b JOIN services s ON s.id=b.service WHERE
    ($1::date IS NULL OR (b.starts AT TIME ZONE 'America/Lima')::date=$1) AND ($2::text IS NULL OR b.status=$2)
    AND ($3::text IS NULL OR strpos(lower(b.name),lower($3))>0 OR strpos(b.phone,$3)>0)
    ORDER BY b.starts DESC LIMIT 500`,[q.date,q.status,q.client])).rows);
  res.json(rows);
});
server.get('/api/reservas/personal/citas/:id/historial',async(req,res)=>{
  await staff(bearer(req));
  res.json((await db.query('SELECT at,actor,action,details FROM history WHERE booking=$1 ORDER BY id',[id.parse(req.params.id)])).rows);
});
server.patch('/api/reservas/personal/citas/:id',async(req,res)=>{
  const user=await staff(bearer(req));
  const booking=id.parse(req.params.id);
  const action=z.discriminatedUnion('action',[z.object({action:z.literal('reprogramar'),date,time:hour}),
    z.object({action:z.enum(['cancelar','atender'])})]).parse(req.body);
  await schedule(async client=>{
    const {rows:[row]}=await client.query('SELECT b.*,s.kind FROM bookings b JOIN stations s ON s.id=b.station WHERE b.id=$1',[booking]);
    if(!row) fail(404,'Reserva no encontrada.');
    if(!['pendiente','confirmada'].includes(row.status)) fail(409,'La reserva ya está cerrada.');
    if(action.action==='reprogramar'){
      const [starts,ends]=timeRange(action.date,action.time,row.minutes);
      const assigned=await station(client,row.kind,starts,ends,booking);
      await client.query('UPDATE bookings SET starts=$1,ends=$2,station=$3,expires=least(expires,$1) WHERE id=$4',[starts,ends,assigned,booking]);
      await log(client,booking,user.id,'reprogramada',{previous:row.starts,starts,ends,station:assigned});
    } else {
      const next=action.action==='cancelar'?'cancelada':'atendida';
      if(next==='atendida' && (row.status!=='confirmada' || +row.starts>Date.now())) fail(409,'Solo se puede atender una cita confirmada cuando empieza su turno.');
      await client.query('UPDATE bookings SET status=$1 WHERE id=$2',[next,booking]);
      await log(client,booking,user.id,next);
    }
  });
  res.sendStatus(204);
});
server.get('/api/reservas/personal/servicios',async(req,res)=>{
  await staff(bearer(req),true);
  res.json((await db.query('SELECT * FROM services ORDER BY id')).rows);
});
server.put('/api/reservas/personal/servicios/:id',async(req,res)=>{
  await staff(bearer(req),true);
  const data=serviceInput.parse(req.body);
  const params=[data.name,data.kind,data.price,data.minutes,data.active];
  const result=req.params.id==='nuevo'
    ?await db.query('INSERT INTO services(name,kind,price,minutes,active) VALUES($1,$2,$3,$4,$5) RETURNING *',params)
    :await db.query('UPDATE services SET name=$1,kind=$2,price=$3,minutes=$4,active=$5 WHERE id=$6 RETURNING *',[...params,positiveId.parse(req.params.id)]);
  if(!result.rowCount) fail(404,'Servicio no encontrado.');
  res.json(result.rows[0]);
});
server.post('/api/reservas/personal/importar',async(req,res)=>{
  const user=await staff(bearer(req),true);
  const {csv,preview}=z.object({csv:z.string().max(200000),preview:z.boolean()}).parse(req.body);
  const columns=['service','date','time','name','phone','email'];
  let records:string[][];
  try { records=parse(csv,{bom:true,skip_empty_lines:true,relax_column_count:true}); }
  catch { return fail(400,'El archivo debe tener formato CSV válido.'); }
  if(JSON.stringify(records.shift())!==JSON.stringify(columns) || records.length>500 || !records.length) fail(400,'Usa las columnas de la plantilla y entre 1 y 500 registros.');
  const hash=digest(csv);
  const report=await schedule(async client=>{
    const {rows:[prior]}=await client.query('SELECT report FROM imports WHERE hash=$1',[hash]);
    if(prior) return {...prior.report,repeated:true};
    const accepted:number[]=[],rejected:{row:number;error:string}[]=[];
    const seen=new Set<string>();
    for(const [index,record] of records.entries()){
      await client.query('SAVEPOINT csv_row');
      try {
        if(record.length!==columns.length) fail(400,'Cantidad de columnas incorrecta.');
        const data=input.parse(Object.fromEntries(columns.map((key,i)=>[key,record[i]])));
        const signature=JSON.stringify([data.service,data.date,data.time,data.phone]);
        if(seen.has(signature)) fail(409,'Fila duplicada.');
        const {rowCount}=await client.query(`SELECT 1 FROM bookings WHERE service=$1 AND phone=$2 AND starts=$3
          AND status NOT IN ('cancelada','expirada')`,[data.service,data.phone,`${data.date}T${data.time}:00-05:00`]);
        if(rowCount) fail(409,'Ya existe una cita para el cliente, servicio y horario.');
        await create(client,data,user.id,true);
        seen.add(signature);
        accepted.push(index+2);
      } catch(error) {
        await client.query('ROLLBACK TO SAVEPOINT csv_row');
        if(!(error instanceof z.ZodError) && ![400,404,409].includes((error as {status:number}).status)) throw error;
        rejected.push({row:index+2,error:error instanceof z.ZodError?'Campos inválidos.':(error as Error).message});
      }
      await client.query('RELEASE SAVEPOINT csv_row');
    }
    const result={accepted,rejected,repeated:false};
    if(!preview) await client.query('INSERT INTO imports VALUES($1,$2)',[hash,JSON.stringify(result)]);
    return result;
  },preview);
  res.json({...report,preview});
});
server.post('/internal/access',async(req,res)=>{
  internal(req);
  const data=z.object({booking:id,secret:z.string().max(256),mode:z.enum(['cliente','carga','personal','revision'])}).parse(req.body);
  const user=['personal','revision'].includes(data.mode)?await staff(data.secret):null;
  const row=await schedule(async client=>(await client.query('SELECT id,due,status,token FROM bookings WHERE id=$1',[data.booking])).rows[0]);
  if(!row || (!user && row.token!==digest(data.secret))) fail(404,'Reserva no encontrada.');
  if(['carga','revision'].includes(data.mode) && row.status!=='pendiente') fail(409,'La reserva ya no admite comprobantes ni revisión.');
  res.json({due:row.due,status:row.status,actor:user?.id ?? 'cliente'});
});
server.post('/internal/decision',async(req,res)=>{
  internal(req);
  const data=z.object({event:id,booking:id,actor:z.string().max(40),action:z.enum(['aprobado','rechazado']),note:z.string().max(500).nullable()}).parse(req.body);
  const result=await schedule(async client=>{
    const {rows:[prior]}=await client.query('SELECT result FROM applied_events WHERE id=$1',[data.event]);
    if(prior) return prior.result;
    const {rows:[row]}=await client.query('SELECT status FROM bookings WHERE id=$1',[data.booking]);
    const result=row?.status==='pendiente'?'aplicado':'cerrada';
    if(result==='aplicado' && data.action==='aprobado'){
      await client.query("UPDATE bookings SET status='confirmada' WHERE id=$1",[data.booking]);
      await log(client,data.booking,data.actor,'confirmada',{event:data.event,note:data.note});
    } else if(row) {
      await log(client,data.booking,data.actor,result==='aplicado'?'anticipo rechazado':'decisión sobre cita cerrada',data);
    }
    await client.query('INSERT INTO applied_events VALUES($1,$2)',[data.event,result]);
    return result;
  });
  res.json({result});
});
server.use(express.static('public'));
server.use(errors);
server.listen(Number(process.env.PORT ?? 8080),'0.0.0.0');
