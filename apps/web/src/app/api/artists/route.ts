import { json, readJsonObject, route } from "@/lib/server/http";
import { assertProofOfControl } from "@/lib/server/proof";
import { serviceSupabase } from "@/lib/server/supabase";
import { address, alias, proofString } from "@/lib/server/validate";

/**
 * POST /api/artists { address, alias, proof }
 * Upserts the artist's public display name. 201 when created, 200 when updated.
 */
export const POST = route("POST /api/artists", async (request: Request) => {
  const body = await readJsonObject(request);
  const addr = address(body.address);
  const name = alias(body.alias);
  await assertProofOfControl(addr, proofString(body.proof));

  const supabase = serviceSupabase();
  const { data: existing, error: readError } = await supabase
    .from("artists")
    .select("address")
    .eq("address", addr)
    .maybeSingle();
  if (readError) throw new Error(`artists read failed: ${readError.message}`);

  const { data, error } = await supabase
    .from("artists")
    .upsert({ address: addr, alias: name }, { onConflict: "address" })
    .select("address, alias, handle, created_at")
    .single();
  if (error) throw new Error(`artists upsert failed: ${error.message}`);

  return json(
    { artist: { address: data.address, alias: data.alias, handle: data.handle, createdAt: data.created_at } },
    existing ? 200 : 201,
  );
});
