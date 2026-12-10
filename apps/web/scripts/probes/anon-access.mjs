// What the browser key (anon) can reach in the Supabase project: the public
// tables, read-only, and nothing else. Run it after applying a migration.
//
// It talks to Supabase directly and needs no running app. It writes nothing:
// every write it attempts must be refused.
//
//   node --env-file=.env.local scripts/probes/anon-access.mjs

import { createClient } from "@supabase/supabase-js";
import { check, finish, service } from "./lib.mjs";

const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const nowhere = "00000000-0000-0000-0000-000000000000";

for (const table of ["artists", "works", "evidence_files", "timelapse_markers"]) {
  const { error } = await anon.from(table).select("*").limit(1);
  check(`anon reads ${table}`, !error, error?.message ?? "");
}

for (const table of ["reports", "moderation_actions", "upload_tickets"]) {
  const { data, error } = await anon.from(table).select("*").limit(1);
  check(`anon reads nothing from ${table}`, Boolean(error) || data.length === 0, error ? `refused: ${error.code}` : "no rows visible");
}

const { error: ticketWrite } = await anon.from("upload_tickets").insert({ storage_path: "probe/none", work_id: nowhere });
check("anon cannot write an upload ticket", Boolean(ticketWrite), ticketWrite?.code ?? "accepted");
const { error: workWrite } = await anon.from("works").insert({ artist_address: "G".padEnd(56, "A"), slug: "probe" });
check("anon cannot write a work", Boolean(workWrite), workWrite?.code ?? "accepted");

const calls = [
  ["evidence_orphans", {}],
  ["evidence_orphans_under", { prefix: "" }],
  ["open_upload_tickets", { work: nowhere }],
  ["replace_timelapse_markers", { p_work_id: nowhere, p_markers: [] }],
];
for (const [name, args] of calls) {
  const { error } = await anon.rpc(name, args);
  check(`anon cannot call ${name}()`, Boolean(error), error ? `refused: ${error.code}` : "executed");
}

// The same functions answer the server's key, so a refusal above is about the role.
const trusted = service();
for (const [name, args] of calls.slice(0, 3)) {
  const { error } = await trusted.rpc(name, args);
  check(`service_role calls ${name}()`, !error, error?.message ?? "");
}

finish();
