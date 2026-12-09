import type { NextRequest } from "next/server";
import { confirmPayment, isPaystackSignature } from "@/lib/orders";

/**
 * Paystack calls this when a payment completes — including when the
 * customer closed the tab before coming back to the site, or approved a
 * MoMo prompt minutes later. Set this URL in the Paystack dashboard under
 * Settings → API Keys & Webhooks:
 *   https://www.edlizerbeauty.com/api/paystack/webhook
 */
export async function POST(request: NextRequest) {
  // The signature covers the exact bytes sent, so check it on the raw body
  // before parsing anything.
  const raw = Buffer.from(await request.arrayBuffer());
  const genuine = isPaystackSignature(raw, {
    signature: request.headers.get("paystack-signature"),
    legacySignature: request.headers.get("x-paystack-signature"),
  });
  if (!genuine) return new Response("Invalid signature", { status: 401 });

  const event = JSON.parse(raw.toString("utf8")) as { event?: string; data?: { reference?: string } };
  if (event.event === "charge.success" && event.data?.reference) {
    try {
      // Re-check with Paystack rather than trusting the payload, then record it.
      await confirmPayment(event.data.reference);
    } catch (error) {
      console.error("Webhook: could not record payment", event.data.reference, error);
      // A non-2xx makes Paystack retry later.
      return new Response("Retry", { status: 500 });
    }
  }
  return new Response("OK");
}
