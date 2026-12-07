import { NextResponse } from "next/server";
import { sf } from "@/lib/api";
import type { Rate } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await sf<Rate[]>("/rates", { revalidate: 60, tags: ["rates"] });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
  } catch {
    return NextResponse.json({ data: [] }, { status: 503 });
  }
}
