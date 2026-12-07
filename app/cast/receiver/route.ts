import { getShop } from "@/lib/catalog";
import { NAMESPACE } from "@/lib/cast";
import { receiverHtml } from "@/lib/cast-receiver";
import { features } from "@/lib/features";

export const revalidate = 300;

/** The page the TV loads (register this url as the Custom Receiver in the Google Cast console). 404 when the shop has no Cast. */
export async function GET() {
  const shop = await getShop();
  if (!features(shop.entitlements).cast) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(receiverHtml(shop, NAMESPACE), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "same-origin" } });
}
