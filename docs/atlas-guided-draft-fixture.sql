-- Isolated PostgreSQL CI only.
create schema if not exists auth;
create table if not exists auth.users(id uuid primary key);
create table if not exists public.projects(id uuid primary key);
