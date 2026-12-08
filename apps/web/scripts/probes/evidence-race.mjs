// Probe for audit item 15: concurrent registrations of one storagePath must
// never delete the object once a row points at it.
//
// The dangerous interleaving is a request that checks "is this path
// registered?" just before another request inserts the row, and "is the slot
// taken?" just after. So besides two simultaneous registrations this fires a
// train of requests a few milliseconds apart, from the first request until
// just after its row exists.
//
//   node --env-file=.env.local scripts/probes/evidence-race.mjs

import {
  check,
  cleanup,
  finish,
  newArtist,
  objectExists,
  openRegisteredWork,
  putObject,
  randomPng,
  recordMilestone,
  register,
  service,
  sleep,
  uploadUrlWhenAnchored,
} from "./lib.mjs";

const SPACING_MS = 10;
const MAX_REQUESTS = 400;
const TAIL_REQUESTS = 10;

const artist = await newArtist();
try {
  const work = await openRegisteredWork(artist);

  const png = randomPng();
  const index = await recordMilestone(artist, work, png);
  const ticket = await uploadUrlWhenAnchored(artist, work, index, png);
  check("upload URL issued for the anchored slot", ticket.status === 201, `HTTP ${ticket.status} ${ticket.code ?? ""}`);
  await putObject(ticket, png);
  const path = ticket.body.storagePath;

  let created = false;
  const fire = () =>
    register(artist, work, index, path).then((answer) => {
      if (answer.status === 201) created = true;
      return answer;
    });
  // Two at once, then one every few milliseconds until a little after the row exists.
  const calls = [fire(), fire()];
  for (let i = 0, after = 0; i < MAX_REQUESTS && after < TAIL_REQUESTS; i += 1) {
    await sleep(SPACING_MS);
    calls.push(fire());
    if (created) after += 1;
  }
  const answers = await Promise.all(calls);
  const tally = {};
  for (const answer of answers) {
    const key = `${answer.status}${answer.code ? ` ${answer.code}` : ""}`;
    tally[key] = (tally[key] ?? 0) + 1;
  }
  console.log(`${answers.length} requests:`, JSON.stringify(tally));

  check("exactly one request created the row", answers.filter((a) => a.status === 201).length === 1);
  check(
    "no request was told the slot belongs to another file",
    answers.every((a) => a.code !== "already_registered"),
  );
  const { data: rows } = await service().from("evidence_files").select("storage_path").eq("storage_path", path);
  check("one evidence row points at the path", rows?.length === 1);
  check("the registered object is still in the bucket", await objectExists(path));
} finally {
  await cleanup(artist);
}
finish();
