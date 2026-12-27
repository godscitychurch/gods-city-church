#!/bin/bash
# Throwaway local database for the tests: Postgres on 5490, PostgREST on 3990. Needs PostgREST at $PGRST.
HERE=$(cd "$(dirname "$0")" && pwd); D=/tmp/gcpg; B=/usr/lib/postgresql/16/bin; PGRST=${PGRST:-/tmp/pgrst/postgrest}
[ -f $D/postmaster.pid ] && su postgres -c "$B/pg_ctl -D $D stop -m immediate" >/dev/null
rm -rf $D; mkdir $D; chown postgres $D
su postgres -c "$B/initdb -D $D -A trust >/dev/null"
setsid su postgres -c "$B/postgres -D $D -p 5490 -k /tmp" >/tmp/gcpg.log 2>&1 </dev/null &
P="psql -h /tmp -p 5490 -U postgres -qAt -v ON_ERROR_STOP=1"
for i in $(seq 20); do sleep .5; $P -c 'select 1' >/dev/null 2>&1 && break; done
$P <<'SQL'
create role anon; create role authenticated; create role authenticator login noinherit; grant anon, authenticated to authenticator;
create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub','')::uuid $$;
grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
SQL
for f in "$HERE"/../database/0*.sql; do $P -f "$f" || exit 1; done
if [ -x "$PGRST" ]; then
  [ -f /tmp/gcrest.pid ] && kill $(cat /tmp/gcrest.pid) 2>/dev/null; sleep 1
  printf 'db-uri="postgres://authenticator@localhost:5490/postgres"\ndb-schemas="public"\ndb-anon-role="anon"\ndb-max-rows=1000\nserver-port=3990\njwt-secret="%s"\n' "$(printf 'x%.0s' {1..40})" >/tmp/gcrest.conf
  setsid "$PGRST" /tmp/gcrest.conf >/tmp/gcrest.log 2>&1 </dev/null & echo $! >/tmp/gcrest.pid
  for i in $(seq 20); do curl -s localhost:3990/ >/dev/null && break; sleep .3; done
fi
echo ready
