import { readFileSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
import pg from 'pg';
import { env, transaction } from './common.js';

const db = new pg.Pool({connectionString:env('MIGRATION_DATABASE_URL')});
const roles = ['reservas','anticipos'] as const;
try {
  await transaction(db, async client => {
    await client.query('SELECT pg_advisory_xact_lock(31987)');
    for (const role of roles) {
      const password = env(role.toUpperCase() + '_DB_PASSWORD');
      if (!/^[A-Za-z0-9_-]{12,}$/.test(password)) throw new Error('Contraseña de BD inválida');
      await client.query(`DO $$ BEGIN CREATE ROLE ${role} LOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
      await client.query(`ALTER ROLE ${role} PASSWORD '${password}'`);
      await client.query(readFileSync(`db/${role}.sql`,'utf8'));
      await client.query(`REVOKE ALL ON SCHEMA ${role} FROM PUBLIC;
        GRANT USAGE ON SCHEMA ${role} TO ${role};
        GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA ${role} TO ${role};
        GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA ${role} TO ${role}`);
    }
    for (const [name,role] of [['admin','admin'],['encargada','encargada']]) {
      const password = process.env[name.toUpperCase()+'_PASSWORD'];
      if (!password) continue;
      if (password.length < 12) throw new Error('Contraseña de personal demasiado corta');
      const salt = randomBytes(16).toString('hex');
      await client.query('INSERT INTO reservas.staff VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',
        [name,salt+':'+scryptSync(password,salt,64).toString('hex'),role]);
    }
    if (process.env.SEED_DEMO === 'true') {
      await client.query(`INSERT INTO reservas.services(name,kind,price,minutes) VALUES
        ('Lash lifting · demo','pestañas',8903,60),('Extensiones · demo','pestañas',14500,90),
        ('Diseño de cejas · demo','cejas/labios',4500,30) ON CONFLICT(name) DO NOTHING`);
    }
  });
} finally { await db.end(); }
