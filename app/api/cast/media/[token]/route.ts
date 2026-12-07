import { NextResponse, type NextRequest } from "next/server";
import { sfImage } from "@/lib/api";
import { TOKEN_RE } from "@/lib/tryon-server";

export const dynamic = "force-dynamic";

/** Image for the TV receiver. A TV sends no cookies and no keys: the short-lived signed token is the credential. */
export async function GET(_req: NextRequest, rc: { params: Promise<{ token: string }> }) {
  const { token } = await rc.params;
  if (!TOKEN_RE.test(token)) return new NextResponse(null, { status: 404 });
  const img = await sfImage("cast", token);
  if (!img) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(img.body, {
    headers: { "Content-Type": img.type, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin", "X-Robots-Tag": "noindex" },
  });
}
