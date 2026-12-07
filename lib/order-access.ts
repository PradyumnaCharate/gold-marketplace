import "server-only";
import type { NextRequest } from "next/server";
import { ORDERS_COOKIE, parseOrderTokens } from "./orders-cookie";

export const guestTokenFor = (req: NextRequest, id: string): string | undefined => parseOrderTokens(req.cookies.get(ORDERS_COOKIE)?.value)[id];
