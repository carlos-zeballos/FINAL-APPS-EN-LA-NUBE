import express from 'express';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { GetObjectCommand, HeadBucketCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { z } from 'zod';
import { app, bearer, env, errors, fail, pool, requestService, transaction } from './common.js';

const db=pool('anticipos');
const server=app();
const endpoint=process.env.S3_ENDPOINT;
const s3=new S3Client({region:process.env.AWS_REGION ?? 'us-east-1',endpoint,forcePathStyle:!!endpoint});
const bucket=env('S3_BUCKET');
const reservations=env('RESERVAS_URL');
const bookingRoute='/api/anticipos/:id';
const bookingId=z.uuid();
const mimeTypes={
  'application/pdf':(buf:Buffer)=>buf.subarray(0,5).toString()==='%PDF-',
  'image/jpeg':(buf:Buffer)=>buf.subarray(0,3).toString('hex')==='ffd8ff',
  'image/png':(buf:Buffer)=>buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a',
};

async function reconcile() {
  await transaction(db,async client=>{
    const {rows:[event]}=await client.query('SELECT * FROM events WHERE result IS NULL ORDER BY at LIMIT 1 FOR UPDATE SKIP LOCKED');
    if(!event) return;
    const {result}=await requestService(reservations,'/internal/decision',
      {event:event.id,booking:event.booking,actor:event.actor,action:event.action,note:event.note});
    await client.query('UPDATE events SET result=$1 WHERE id=$2',[result,event.id]);
    if(result==='cerrada' && event.action==='aprobado') {
      await client.query("UPDATE payments SET status='rechazado',note='La cita se cerró antes de aplicar la aprobación.' WHERE booking=$1",[event.booking]);
    }
  });
}
const retry=()=>reconcile().catch(()=>console.error('Reconciliación pendiente'));
setInterval(retry,5000).unref();
server.get('/health',async(_req,res)=>{
  await db.query('SELECT 1 FROM payments LIMIT 1');
  if(endpoint) await s3.send(new HeadBucketCommand({Bucket:bucket}),{abortSignal:AbortSignal.timeout(2000)});
  res.send('ok');
});
server.get(bookingRoute,async(req,res)=>{
  const booking=bookingId.parse(req.params.id);
  const mode=req.query.personal==='1'?'personal':'cliente';
  const access=await requestService(reservations,'/internal/access',{booking,secret:bearer(req),mode});
  const {rows:[payment]}=await db.query(`SELECT amount,status,note,EXISTS(
    SELECT 1 FROM events WHERE booking=$1 AND result IS NULL
  ) AS sincronizando FROM payments WHERE booking=$1`,[booking]);
  res.json(payment ?? {amount:access.due,status:'sin_comprobante',note:null});
});
server.put(bookingRoute,express.raw({type:()=>true,limit:'5mb'}),async(req,res)=>{
  const booking=bookingId.parse(req.params.id);
  const mime=z.enum(['application/pdf','image/jpeg','image/png']).parse(req.get('content-type'));
  const body=req.body as Buffer;
  if(!Buffer.isBuffer(body) || !mimeTypes[mime](body)) fail(400,'El contenido debe corresponder a un PDF, JPG o PNG.');
  const key=randomUUID();
  await transaction(db,async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[booking]);
    const access=await requestService(reservations,'/internal/access',{booking,secret:bearer(req),mode:'carga'});
    const {rows:[old]}=await client.query('SELECT status FROM payments WHERE booking=$1',[booking]);
    const {rowCount}=await client.query('SELECT 1 FROM events WHERE booking=$1 AND result IS NULL',[booking]);
    if((old && old.status!=='rechazado') || rowCount) fail(409,'Ya hay un comprobante en revisión o aprobado.');
    await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,ContentType:mime,Body:body}));
    try {
      await client.query(`INSERT INTO payments(booking,amount,status,object_key,mime) VALUES($1,$2,'en_revision',$3,$4)
        ON CONFLICT(booking) DO UPDATE SET status=excluded.status,object_key=excluded.object_key,mime=excluded.mime,note=null,decided_by=null`,[booking,access.due,key,mime]);
    } catch(error) {
      await s3.send(new DeleteObjectCommand({Bucket:bucket,Key:key})).catch(()=>undefined);
      throw error;
    }
  });
  res.sendStatus(204);
});
server.get(bookingRoute+'/comprobante',async(req,res)=>{
  const booking=bookingId.parse(req.params.id);
  await requestService(reservations,'/internal/access',{booking,secret:bearer(req),mode:'personal'});
  const {rows:[payment]}=await db.query('SELECT object_key,mime FROM payments WHERE booking=$1',[booking]);
  if(!payment) fail(404,'No hay comprobante.');
  const file=await s3.send(new GetObjectCommand({Bucket:bucket,Key:payment.object_key}));
  const extensions:Record<string,string>={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'};
  res.type('application/octet-stream').attachment('comprobante.'+extensions[payment.mime]);
  await pipeline(file.Body as NodeJS.ReadableStream,res);
});
server.post(bookingRoute+'/revision',async(req,res)=>{
  const booking=bookingId.parse(req.params.id);
  const data=z.object({event:z.uuid(),action:z.enum(['aprobado','rechazado']),note:z.string().trim().max(500)}).parse(req.body);
  if(data.action==='rechazado' && !data.note) fail(400,'Indica por qué se rechaza el comprobante.');
  const {actor}=await requestService(reservations,'/internal/access',{booking,secret:bearer(req),mode:'personal'});
  await transaction(db,async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[booking]);
    const {rows:[prior]}=await client.query('SELECT * FROM events WHERE id=$1',[data.event]);
    if(prior){
      if(prior.booking!==booking || prior.actor!==actor || prior.action!==data.action || prior.note!==data.note) fail(409,'Identificador de revisión en uso.');
      return;
    }
    await requestService(reservations,'/internal/access',{booking,secret:bearer(req),mode:'revision'});
    const {rowCount}=await client.query("UPDATE payments SET status=$1,note=$2,decided_by=$3 WHERE booking=$4 AND status='en_revision'",
      [data.action,data.note,actor,booking]);
    if(!rowCount) fail(409,'Se necesita un comprobante en revisión.');
    await client.query('INSERT INTO events(id,booking,actor,action,note) VALUES($1,$2,$3,$4,$5)',[data.event,booking,actor,data.action,data.note]);
  });
  await retry();
  const {rows:[event]}=await db.query('SELECT result FROM events WHERE id=$1',[data.event]);
  res.status(event.result?200:202).json({result:event.result ?? 'pendiente'});
});
server.use(errors);
server.listen(Number(process.env.PORT ?? 8081),'0.0.0.0');
