import express, { type ErrorRequestHandler, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import pg from 'pg';
import { ZodError } from 'zod';

export const env = (key: string) => {
  const value = process.env[key];
  if (!value) throw new Error(`Falta ${key}`);
  return value;
};
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const bearer = (req: Request) => req.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
export const equal = (a: string, b: string) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
export const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
export const hold = Number(process.env.HOLD_MINUTES ?? '120');
if (!Number.isInteger(hold) || hold < 1 || hold > 1440) throw new Error('HOLD_MINUTES inválido');
export const due = (price: number) => Math.floor((price + 2) / 5);
export function pool(schema: string) {
  const database = new pg.Pool({
    connectionString: env('DATABASE_URL'),
    options: `-c search_path=${schema},public`,
    connectionTimeoutMillis: 4000,
    max: 8,
  });
  // An idle connection is discarded by pg when PostgreSQL restarts.
  database.on('error', error => console.error('Conexión inactiva cerrada', error.name));
  return database;
}
export async function transaction<T>(db: pg.Pool, work: (client: pg.PoolClient) => Promise<T>, preview = false) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query(preview ? 'ROLLBACK' : 'COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
export function app() {
  const server = express();
  server.disable('x-powered-by');
  server.enable('case sensitive routing');
  server.set('trust proxy', Number(process.env.TRUST_PROXY ?? 0));
  server.use((_req, res, next) => {
    res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"});
    next();
  });
  server.use('/api', (_req, res, next) => { res.set('Cache-Control','no-store'); next(); });
  server.use('/api', rateLimit({windowMs:60000,limit:120,message:{error:'Demasiadas solicitudes. Intenta en un minuto.'}}));
  server.use(express.json({limit:'512kb'}));
  return server;
}
export const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) { res.end(); return; }
  if (err instanceof ZodError) { res.status(400).json({error:err.issues.map(i=>i.path.join('.') + ' ' + i.message).join(', ')}); return; }
  if (err.code === '23P01' || err.code === '23505') { res.status(409).json({error:'El registro entra en conflicto con otro existente.'}); return; }
  const status = Number(err.status) || 500;
  if (status >= 500) console.error('Error de solicitud', err.code ?? err.name);
  res.status(status).json({error:status >= 500 ? 'El servicio no está disponible temporalmente.' : err.message});
};
export function internal(req: Request) {
  if (!equal(req.get('x-internal-key') ?? '', env('INTERNAL_KEY'))) fail(403,'Acceso denegado.');
}
export async function requestService(base: string, path: string, payload: unknown) {
  const res = await fetch(base + path, {
    method:'POST',headers:{'content-type':'application/json','x-internal-key':env('INTERNAL_KEY')},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(5000),
  });
  if (!res.ok) fail(res.status < 500 ? res.status : 503,'No se pudo validar la operación.');
  return res.json();
}
