CREATE SCHEMA IF NOT EXISTS anticipos;
SET search_path TO anticipos,public;
CREATE TABLE IF NOT EXISTS payments(booking uuid primary key, amount integer not null, status text not null check(status in ('en_revision','rechazado','aprobado')), object_key uuid not null, mime text not null, note text, decided_by text);
CREATE TABLE IF NOT EXISTS events(id uuid primary key, booking uuid references payments(booking), actor text not null, action text not null, note text, at timestamptz default now(), result text);
