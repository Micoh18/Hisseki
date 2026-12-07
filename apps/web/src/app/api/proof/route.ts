import type { NextRequest } from "next/server";
import { json, route } from "@/lib/server/http";
import { createProofChallenge } from "@/lib/server/proof";
import { address } from "@/lib/server/validate";

/**
 * GET /api/proof?address=G…|C…
 * Returns the unsigned authorization entry the caller signs to prove control
 * of `address`. See lib/server/proof.ts for the mechanism.
 */
export const GET = route("GET /api/proof", async (request: NextRequest) => {
  const addr = address(request.nextUrl.searchParams.get("address"));
  return json(await createProofChallenge(addr));
});
