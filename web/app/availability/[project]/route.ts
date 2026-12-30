import { getProject } from "../../../lib/projects";

export const dynamic = "force-dynamic";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ project: string }> },
) {
  const service = getProject((await params).project);
  if (!service) return new Response(null, { status: 404 });
  let ready = false;
  try {
    const result = await fetch(service.url + "/healthz", {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(9500),
    });
    ready = result.status === 200 && (await result.text()).trim() === "OK";
  } catch {
    /* Never forward gateway error pages to the visitor. */
  }
  return Response.json({ ready }, { headers: { "Cache-Control": "no-store" } });
}
