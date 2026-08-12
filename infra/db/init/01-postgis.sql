-- Runs once on first postgres container init. Migrations (packages/db) assume
-- these extensions already exist.
create extension if not exists postgis;
create extension if not exists pg_trgm;
