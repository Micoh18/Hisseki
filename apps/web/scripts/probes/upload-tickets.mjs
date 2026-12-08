// Probe for audit item 16: a signed upload URL is issued only where a verified
// file can follow, every URL is recorded, and a work cannot pile them up.
//
// Needs the upload_tickets migration applied, and CRON_SECRET in the
// environment (the same value the server runs with) for the sweep route.
//
//   node --env-file=.env.local scripts/probes/upload-tickets.mjs

import {
  api,
  check,
  cleanup,
  finish,
  newArtist,
  openRegisteredWork,
  putObject,
  randomPng,
  recordMilestone,
  register,
  service,
  uploadUrl,
  uploadUrlWhenAnchored,
} from "./lib.mjs";

const CAP = 8;
const supabase = service();
const artist = await newArtist();

async function tickets(workSlug) {
  const { data: work } = await supabase.from("works").select("id").eq("artist_address", artist.address).eq("slug", workSlug).single();
  const { data, error } = await supabase.from("upload_tickets").select("storage_path, created_at").eq("work_id", work.id);
  if (error) throw new Error(`upload_tickets read failed: ${error.message}`);
  return { workId: work.id, rows: data };
}

try {
  const work = await openRegisteredWork(artist);
  const png = randomPng();

  // Nothing is anchored yet.
  const early = await uploadUrl(artist, work, 0, png);
  check("no URL for a milestone that is not on Stellar", early.status === 409 && early.code === "not_anchored_yet", `HTTP ${early.status} ${early.code}`);
  const earlySeal = await api("/api/evidence/upload-url", {
    method: "POST",
    body: { artist: artist.address, slug: work.slug, kind: "final_export", mimeType: "image/png", byteSize: png.length, proof: work.proof },
  });
  check("no URL for the final export of an unsealed work", earlySeal.status === 409 && earlySeal.code === "not_anchored_yet", `HTTP ${earlySeal.status} ${earlySeal.code}`);
  check("a refused request leaves no ticket", (await tickets(work.slug)).rows.length === 0);

  // Anchor M1: now a URL is issued and recorded.
  const index = await recordMilestone(artist, work, png);
  const first = await uploadUrlWhenAnchored(artist, work, index, png);
  check("a URL is issued once the slot is anchored", first.status === 201, `HTTP ${first.status} ${first.code ?? ""}`);
  let state = await tickets(work.slug);
  check("the issued URL is recorded", state.rows.some((row) => row.storage_path === first.body.storagePath));

  // Fill the work up to the cap, a few at once so the limit is raced.
  const more = [];
  for (let i = 1; i < CAP; i += 1) more.push(await uploadUrl(artist, work, index, png));
  check(`${CAP} unfinished URLs are allowed`, more.every((answer) => answer.status === 201), more.map((a) => a.status).join(" "));
  const over = await Promise.all([uploadUrl(artist, work, index, png), uploadUrl(artist, work, index, png), uploadUrl(artist, work, index, png)]);
  check(
    "further URLs are refused with 429 upload_limit, also when asked at once",
    over.every((answer) => answer.status === 429 && answer.code === "upload_limit"),
    over.map((a) => `${a.status} ${a.code}`).join(", "),
  );
  state = await tickets(work.slug);
  check("refused requests leave no ticket behind", state.rows.length === CAP, `${state.rows.length} tickets`);
  const { data: open } = await supabase.rpc("open_upload_tickets", { work: state.workId });
  check("open_upload_tickets counts them", open === CAP, String(open));

  // A path whose URL was issued too long ago, and one this server never issued, cannot be registered.
  const stale = more[0];
  await putObject(stale, png);
  await supabase.from("upload_tickets").delete().eq("storage_path", stale.body.storagePath);
  const unknown = await register(artist, work, index, stale.body.storagePath);
  check("a path without a ticket is not registered", unknown.status === 409 && unknown.code === "upload_expired", `HTTP ${unknown.status} ${unknown.code}`);
  await supabase.from("upload_tickets").insert({
    storage_path: stale.body.storagePath,
    work_id: state.workId,
    created_at: new Date(Date.now() - 160 * 60 * 1000).toISOString(),
  });
  const expired = await register(artist, work, index, stale.body.storagePath);
  check("a path past the registration window is not registered", expired.status === 409 && expired.code === "upload_expired", `HTTP ${expired.status} ${expired.code}`);

  // The orphan listing the sweeps use: only this work's unregistered objects.
  await putObject(first, png);
  const prefix = `${artist.address}/${work.slug}/`;
  const listed = async (under) => {
    const { data, error } = await supabase.rpc("evidence_orphans_under", { prefix: under, older_than: "0 seconds" });
    if (error) throw new Error(`evidence_orphans_under failed: ${error.message}`);
    return data.map((row) => row.name).sort();
  };
  check(
    "evidence_orphans_under lists this work's unregistered objects",
    JSON.stringify(await listed(prefix)) === JSON.stringify([first.body.storagePath, stale.body.storagePath].sort()),
  );
  check("and nothing under another prefix", (await listed(`${prefix.slice(0, -1)}x/`)).length === 0);
  const fresh = await listed(prefix).then(async () => {
    const { data } = await supabase.rpc("evidence_orphans_under", { prefix });
    return data.length;
  });
  check("with the default grace (3 hours) a fresh upload is not an orphan", fresh === 0, String(fresh));

  // Register the real one: the slot closes.
  const registered = await register(artist, work, index, first.body.storagePath);
  check("the uploaded file is registered", registered.status === 201, `HTTP ${registered.status} ${registered.code ?? ""}`);
  check("a registered object is no longer listed as an orphan", !(await listed(prefix)).includes(first.body.storagePath));
  const again = await uploadUrl(artist, work, index, png);
  check("no URL for a slot that already has its file", again.status === 409 && again.code === "already_registered", `HTTP ${again.status} ${again.code}`);

  // The global sweep route.
  const closed = await api("/api/maintenance/sweep-orphans");
  const wrong = await api("/api/maintenance/sweep-orphans", { headers: { authorization: "Bearer not-the-secret" } });
  check("the sweep route refuses a request without the secret", closed.status === 401, `HTTP ${closed.status} ${closed.code}`);
  check("and one with a wrong secret", wrong.status === 401, `HTTP ${wrong.status} ${wrong.code}`);
  if (process.env.CRON_SECRET) {
    const swept = await api("/api/maintenance/sweep-orphans", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    check(
      "with the secret it runs and reports",
      swept.status === 200 && Number.isInteger(swept.body.deleted) && Number.isInteger(swept.body.tickets),
      `HTTP ${swept.status} ${JSON.stringify(swept.body)}`,
    );
    check("a fresh unregistered upload survives the sweep (grace period)", (await listed(prefix)).includes(stale.body.storagePath));
  } else {
    console.log("skip  authorized sweep: CRON_SECRET is not in this environment");
  }
} finally {
  await cleanup(artist);
}
finish();
