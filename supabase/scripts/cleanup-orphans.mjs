// Deletes evidence objects that were uploaded but never registered.
//
// An object is an orphan when no evidence_files row points at it and it is
// older than the grace period (default 3 hours, longer than the 2-hour signed
// upload token, so an upload in progress is never swept). Rows are listed with
// public.evidence_orphans() (service role only) and deleted through the
// Storage API, which removes the bytes as well as the metadata row.
//
// Usage, from apps/web (so @supabase/supabase-js resolves):
//   node --env-file=.env.local ../../supabase/scripts/cleanup-orphans.mjs            # dry run
//   node --env-file=.env.local ../../supabase/scripts/cleanup-orphans.mjs --delete   # delete
//   ... --older-than "6 hours"
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Safe to run
// from cron (e.g. hourly); it is idempotent.

import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(join(process.cwd(), "package.json"));
const { createClient } = require("@supabase/supabase-js");

const args = process.argv.slice(2);
const shouldDelete = args.includes("--delete");
const olderIndex = args.indexOf("--older-than");
const olderThan = olderIndex >= 0 ? args[olderIndex + 1] : "3 hours";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
    process.exitCode = 1;
    return;
  }

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("evidence_orphans", { older_than: olderThan });
  if (error) {
    console.error(`evidence_orphans failed: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const names = data.map((row) => row.name);
  console.log(`${names.length} orphan object(s) older than ${olderThan}.`);
  for (const row of data) console.log(`  ${row.created_at}  ${row.name}`);
  if (!shouldDelete || names.length === 0) {
    if (!shouldDelete && names.length > 0) console.log("Dry run. Pass --delete to remove them.");
    return;
  }

  for (let i = 0; i < names.length; i += 100) {
    const batch = names.slice(i, i + 100);
    const { error: removeError } = await supabase.storage.from("evidence").remove(batch);
    if (removeError) {
      console.error(`delete failed: ${removeError.message}`);
      process.exitCode = 1;
      return;
    }
  }
  console.log(`Deleted ${names.length} object(s).`);
}

await main();
