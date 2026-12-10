import { getProtocolState } from "@/lib/server/chain";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Live vault state read from the Solana program, plus APY and TVL history derived from its events. */
export async function GET() {
  try {
    return json(await getProtocolState(), 15);
  } catch (e) {
    return fail(e);
  }
}
