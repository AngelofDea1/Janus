import { getEvents } from "@/lib/server/chain";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Decoded program events, newest first. ?kind=YieldHarvested&user=<address> to filter. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind"), user = q.get("user");
  try {
    let ev = await getEvents(300);
    if (kind) ev = ev.filter((e) => e.kind === kind);
    if (user) ev = ev.filter((e) => "user" in e && e.user === user);
    return json({ events: ev.slice(0, 200) }, user ? 5 : 20);
  } catch (e) {
    return fail(e);
  }
}
