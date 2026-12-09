import type { NextRequest } from "next/server";
import { CheckoutError, parseCheckout, placeOrder } from "@/lib/orders";

/**
 * Places an order. Cash orders are confirmed straight away; online payments
 * get back a Paystack page to send the customer to.
 */
export async function POST(request: NextRequest) {
  try {
    const order = parseCheckout(await request.json().catch(() => null));
    const result = await placeOrder(order, request.nextUrl.origin);
    return Response.json(result);
  } catch (error) {
    if (error instanceof CheckoutError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Checkout failed", error);
    return Response.json(
      { error: "Something went wrong placing your order. Please try again." },
      { status: 500 }
    );
  }
}
