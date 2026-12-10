CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA IF NOT EXISTS reservas;
SET search_path TO reservas,public;
CREATE TABLE IF NOT EXISTS staff(id text primary key, hash text not null, role text not null check(role in ('admin','encargada')));
CREATE TABLE IF NOT EXISTS sessions(token text primary key, staff text references staff(id), expires timestamptz not null);
CREATE TABLE IF NOT EXISTS stations(id text primary key, kind text not null);
INSERT INTO stations VALUES ('P1','pestañas'),('P2','pestañas'),('C1','cejas/labios') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS services(id integer generated always as identity primary key, name text unique not null, kind text not null, price integer not null check(price>0), minutes integer not null check(minutes between 15 and 600), active boolean not null default true);
CREATE TABLE IF NOT EXISTS bookings(
 id uuid primary key, token text unique not null, service integer references services(id), station text references stations(id),
 name text not null, phone text not null, email text,
 starts timestamptz not null, ends timestamptz not null, expires timestamptz not null,
 price integer not null, minutes integer not null, due integer not null,
 status text not null check(status in ('pendiente','confirmada','cancelada','expirada','atendida')),
 CHECK (starts<ends),
 EXCLUDE USING gist (station WITH =, tstzrange(starts,ends,'[)') WITH &&) WHERE (status in ('pendiente','confirmada','atendida'))
);
CREATE TABLE IF NOT EXISTS history(id bigint generated always as identity primary key, booking uuid references bookings(id), actor text not null, action text not null, details jsonb not null, at timestamptz default now());
CREATE TABLE IF NOT EXISTS imports(hash text primary key, report jsonb not null);
CREATE TABLE IF NOT EXISTS applied_events(id uuid primary key, result text not null);
