import { sf } from "@/lib/api";
import { route } from "@/lib/bff";
import { requireFeature } from "@/lib/feature-guard";
import type { HomeTryConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = route({}, async () => {
  await requireFeature("homeTry");
  return { data: await sf<HomeTryConfig>("/home-try/config", { revalidate: 60, tags: ["home-try"] }) };
});
