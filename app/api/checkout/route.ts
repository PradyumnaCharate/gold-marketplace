import { route, type Out } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { cartGone, clearCartCookies, fetchCart, readCartCookies } from "@/lib/cart-server";
import { once, orderTokenCookie, publicCheckout, type CheckoutResponse } from "@/lib/checkout-server";
import { ORDERS_COOKIE } from "@/lib/orders-cookie";
import { checkoutSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

/**
 * Places the order. Money is never computed here: the backend cart is the source of totals, and checkout recomputes everything.
 * One Idempotency-Key per attempt (the browser makes a new attempt id after every definitive answer), so a double click or a retry
 * after a lost response cannot create two orders.
 */
export const POST = route({ body: checkoutSchema }, async ({ req, body: b, authed }) => {
  const { attemptId, expectedTotalMinor, ...rest } = b;
  return once(attemptId, async (): Promise<Out> => {
    const { id, token } = readCartCookies(req);
    if (!id) throw new ApiError(422, "CART_EMPTY", "Your cart is empty.");
    const city = rest.shippingAddress.city;
    const out = await authed(async (a) => {
      let cart;
      try {
        cart = await fetchCart(a, id, token, { city, methodId: rest.shippingMethodId });
      } catch (e) {
        if (cartGone(e)) throw new ApiError(422, "CART_EMPTY", "Your cart is empty.");
        throw e;
      }
      if (!cart.lines.length) throw new ApiError(422, "CART_EMPTY", "Your cart is empty.");
      if (expectedTotalMinor !== undefined && expectedTotalMinor !== cart.grandTotalMinor) {
        throw new ApiError(409, "PRICE_CHANGED", "The price of your order changed (gold rates move). Please review the new total and place the order again.", { cart });
      }
      const { name, phone, email, shippingAddress, ...more } = rest;
      const payload = {
        cartId: id,
        ...(email ? { email } : {}),
        ...(name ? { name } : {}),
        ...(phone ? { phone } : {}),
        shippingAddress: { ...shippingAddress, name: shippingAddress.name || name, phone: shippingAddress.phone || phone, country: "IN" },
        ...more,
      };
      // drop undefined so the strict backend schema does not see them
      const clean = JSON.parse(JSON.stringify(payload));
      return sf<CheckoutResponse>("/checkout", { method: "POST", accessToken: a, cartToken: token, idempotencyKey: attemptId, body: clean });
    }, false);
    const manual = out.payment?.provider === "manual";
    return {
      data: publicCheckout(out),
      cookies: (res) => {
        if (out.orderToken) orderTokenCookie(res, req.cookies.get(ORDERS_COOKIE)?.value, String(out.orderId), out.orderToken);
        // a manual or free order is final: the cart is spent. A gateway order keeps the cart until the payment goes through.
        if (manual) clearCartCookies(res);
      },
    };
  });
});
