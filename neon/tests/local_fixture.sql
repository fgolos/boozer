-- Minimal Auth stand-in for an empty, disposable local PostgreSQL database.
create schema neon_auth;
create table neon_auth."user" (
  id uuid primary key,
  name text not null,
  email text not null,
  "emailVerified" boolean not null,
  banned boolean
);
create table neon_auth.session (id uuid primary key, "userId" uuid, "expiresAt" timestamptz);
create table neon_auth."oauthClient" ("clientId" text primary key, disabled boolean);
create table neon_auth."oauthConsent" ("clientId" text, "userId" uuid, scopes jsonb, resources jsonb);

create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
