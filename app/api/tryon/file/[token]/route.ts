import { NextResponse, type NextRequest } from "next/server";
import { sfImage } from "@/lib/api";
import { TOKEN_RE } from "@/lib/tryon-server";

export const dynamic = "force-dynamic";

/** Same-origin proxy for a signed try-on image: the token (5 minutes) is the credential, so no cookies are involved and the backend host stays hidden. */
export async function GET(_req: NextRequest, rc: { params: Promise<{ token: string }> }) {
  const { token } = await rc.params;
  if (!TOKEN_RE.test(token)) return new NextResponse(null, { status: 404 });
  const img = await sfImage("tryon", token);
  if (!img) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(img.body, { headers: { "Content-Type": img.type, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline", "X-Robots-Tag": "noindex" } });
}
