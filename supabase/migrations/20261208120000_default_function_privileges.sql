-- ---------------------------------------------------------------------------
-- Functions created from now on must not be callable by the API roles.
--
-- 20261207120000_hardening.sql used the per-schema form
--   alter default privileges in schema public revoke execute on functions from public, ...
-- which cannot remove PUBLIC's EXECUTE: that grant comes from the built-in,
-- global default, and per-schema entries can only add to it. Probe before this
-- migration (as postgres, inside a rolled-back transaction): a new function in
-- public had a null ACL and anon / authenticated could execute it.
--
-- The global form below (no IN SCHEMA) changes the built-in default for
-- functions created by postgres, the role that runs migrations. The per-schema
-- lines then keep anon / authenticated out and give service_role, the route
-- handlers' role, explicit access.
-- ---------------------------------------------------------------------------

alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
alter default privileges for role postgres in schema public grant execute on functions to service_role;
