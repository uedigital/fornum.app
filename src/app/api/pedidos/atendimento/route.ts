import { getCurrentStore, getDiningSettings } from "@/lib/data";

/** Formas de atendimento da loja, para as telas abertas (os três níveis leem; o proxy exige login). */
export async function GET() {
  const settings = await getDiningSettings((await getCurrentStore()).slug);
  return Response.json(settings, { headers: { "Cache-Control": "no-store" } });
}
