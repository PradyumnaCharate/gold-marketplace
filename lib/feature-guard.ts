import "server-only";
import { ApiError } from "./api";
import { getShop } from "./catalog";
import { features, type Features } from "./features";

/** 404 for a module the shop does not have. The backend refuses too; this also stops a cached answer (config) from outliving the switch. */
export async function requireFeature(name: keyof Features): Promise<void> {
  if (!features((await getShop()).entitlements)[name]) throw new ApiError(404, "NOT_FOUND", "Not found");
}
