/**
 * Server-only order logic: pricing, saving orders to Sanity, and Paystack.
 * Never import this from a client component — it reads secret keys.
 *
 * The browser only ever says *what* is being bought (product, size,
 * quantity). Every price, the delivery fee and the total are worked out here
 * from Sanity, so nothing typed or tampered with in the browser can change
 * what the customer is charged.
 */
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { createClient, groq } from "next-sanity";
import { apiVersion, dataset, projectId } from "@/sanity/env";
import { getSiteContent } from "@/sanity/content";
import { normalizeOptions } from "@/lib/options";
import type { Product } from "@/components/ProductCard";
import { sendOrderEmails, type OrderForEmail } from "@/lib/order-emails";

const PAYSTACK_API = "https://api.paystack.co";

export class CheckoutError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/* ---------------- Sanity ---------------- */

function writeClient() {
  const token = process.env.SANITY_WRITE_TOKEN;
  if (!token) throw new CheckoutError("Orders can't be saved right now. Please contact us to order.", 503);
  // No CDN: prices must be current, and orders are read back straight after
  // they're written. Published only, so a half-edited draft price is never charged.
  return createClient({ projectId, dataset, apiVersion, token, useCdn: false, perspective: "published" });
}

const pricingQuery = groq`
  *[_type == "product" && coalesce(slug.current, _id) in $ids]{
    "id": coalesce(slug.current, _id),
    name, price, originalPrice, stockCount, sizes,
    "options": options[]{ name, price, originalPrice, stockCount }
  }
`;

/* ---------------- Input ---------------- */

export interface CheckoutRequest {
  items: { id: string; size?: string; quantity: number }[];
  delivery: string;
  payment: "paystack" | "cash";
  customer: { name: string; phone: string; email: string; address?: string; notes?: string };
}

const clean = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseCheckout(body: unknown): CheckoutRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  const c = (b.customer ?? {}) as Record<string, unknown>;
  const customer = {
    name: clean(c.name, 120),
    phone: clean(c.phone, 40),
    email: clean(c.email, 160),
    address: clean(c.address, 600),
    notes: clean(c.notes, 600),
  };
  if (!customer.name || !customer.phone) throw new CheckoutError("Please add your name and phone number.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new CheckoutError("Please check your email address.");

  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length || items.length > 50) throw new CheckoutError("Your bag is empty.");
  const parsed = items.map((raw) => {
    const i = (raw ?? {}) as Record<string, unknown>;
    const quantity = Number(i.quantity);
    if (!clean(i.id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new CheckoutError("Something in your bag isn't right. Please refresh and try again.");
    }
    return { id: clean(i.id, 200), size: clean(i.size, 120) || undefined, quantity };
  });

  const payment = b.payment === "cash" ? "cash" : "paystack";
  return { items: parsed, delivery: clean(b.delivery, 40), payment, customer };
}

/* ---------------- Pricing ---------------- */

const round2 = (n: number) => Math.round(n * 100) / 100;

async function priceOrder(req: CheckoutRequest) {
  const ids = [...new Set(req.items.map((i) => i.id))];
  const found = await writeClient().fetch<Product[]>(pricingQuery, { ids });
  const byId = new Map(found.map((p) => [p.id, normalizeOptions(p)]));

  const items = req.items.map(({ id, size, quantity }) => {
    const product = byId.get(id);
    if (!product) {
      throw new CheckoutError("An item in your bag is no longer available. Please refresh and try again.");
    }
    const option = product.options?.find((o) => o.name === size);
    if (product.options?.length && !option) {
      throw new CheckoutError(`Please choose a size for ${product.name} again.`);
    }
    const unitPrice = option?.price ?? product.price;
    const stock = option ? option.stockCount : product.stockCount;
    const label = option ? `${product.name} (${option.name})` : product.name;
    if (typeof stock === "number" && stock < quantity) {
      throw new CheckoutError(
        stock <= 0 ? `${label} has just sold out.` : `Only ${stock} left of ${label}. Please lower the quantity.`
      );
    }
    return {
      productId: id,
      name: product.name,
      size: option?.name,
      unitPrice,
      quantity,
      lineTotal: round2(unitPrice * quantity),
    };
  });

  const { delivery: methods } = await getSiteContent();
  const delivery = methods.find((d) => d.id === req.delivery);
  if (!delivery) throw new CheckoutError("Please choose a delivery method.");
  if (req.payment === "cash" && delivery.id === "nationwide") {
    throw new CheckoutError("Cash on delivery is for Accra deliveries and store pickup only.");
  }
  if (delivery.id !== "pickup" && !req.customer.address) {
    throw new CheckoutError("Please add your delivery address.");
  }

  const subtotal = round2(items.reduce((n, i) => n + i.lineTotal, 0));
  return { items, delivery, subtotal, total: round2(subtotal + delivery.fee) };
}

/* ---------------- Orders ---------------- */

const orderId = (reference: string) => `order-${reference}`;

/** EDL- plus 8 random characters: short enough to read out on the phone. */
function newReference() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return "EDL-" + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function placeOrder(req: CheckoutRequest, origin: string) {
  const priced = await priceOrder(req);
  const reference = newReference();
  const paystackKey = process.env.PAYSTACK_SECRET_KEY;
  if (req.payment === "paystack" && !paystackKey) {
    throw new CheckoutError("Online payment isn't available right now. Please choose cash on delivery or contact us.", 503);
  }

  const order: OrderForEmail & { _type: "order"; createdAt: string } = {
    _id: orderId(reference),
    _type: "order",
    reference,
    status: req.payment === "cash" ? "cash_on_delivery" : "awaiting_payment",
    createdAt: new Date().toISOString(),
    paymentMethod: req.payment,
    customer: req.customer,
    delivery: { id: priced.delivery.id, label: priced.delivery.label, fee: priced.delivery.fee },
    items: priced.items.map((i) => ({ _key: randomBytes(6).toString("hex"), _type: "orderItem", ...i })),
    subtotal: priced.subtotal,
    total: priced.total,
  };
  await writeClient().create(order);

  if (req.payment === "cash") {
    // A cash order is final now, so tell the shop and the customer — after
    // the response, so the customer isn't kept waiting on email.
    after(() => sendOrderEmails(order));
    return { reference, total: priced.total };
  }
  // Online orders are emailed once Paystack confirms the payment.

  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${paystackKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: req.customer.email,
      // Paystack takes the smallest unit: pesewas.
      amount: Math.round(priced.total * 100),
      currency: "GHS",
      reference,
      callback_url: `${origin}/checkout/complete`,
      metadata: {
        order_reference: reference,
        // Shows a "Cancel payment" link on Paystack's page that brings the
        // customer back to their bag.
        cancel_action: `${origin}/checkout`,
        custom_fields: [
          { display_name: "Customer", variable_name: "customer", value: req.customer.name },
          { display_name: "Phone", variable_name: "phone", value: req.customer.phone },
        ],
      },
    }),
  });
  const json = (await res.json().catch(() => null)) as
    | { status: boolean; message?: string; data?: { authorization_url: string } }
    | null;
  if (!res.ok || !json?.status || !json.data?.authorization_url) {
    console.error("Paystack initialize failed", res.status, json?.message);
    await writeClient().patch(orderId(reference)).set({ status: "failed", payment: { gatewayResponse: json?.message ?? `HTTP ${res.status}` } }).commit();
    throw new CheckoutError("We couldn't start the payment. Please try again in a moment.", 502);
  }
  return { reference, total: priced.total, paymentUrl: json.data.authorization_url };
}

/* ---------------- Payment confirmation ---------------- */

export type PaymentOutcome =
  | { state: "paid"; reference: string; total: number; email?: string }
  | { state: "pending" | "failed"; reference: string; message: string }
  | { state: "unknown"; reference: string };

type StoredOrder = OrderForEmail & { _rev: string };

/**
 * Asks Paystack what happened to a payment and records it on the order.
 * Used by both the customer's return page and the webhook, so it's safe to
 * run twice: a paid order is left alone, and an order the shop has already
 * moved on (Delivered, Cancelled) is never put back.
 */
export async function confirmPayment(reference: string): Promise<PaymentOutcome> {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key || !/^EDL-[A-Z0-9]{8}$/.test(reference)) return { state: "unknown", reference };

  const sanity = writeClient();
  const order = await sanity.fetch<StoredOrder | null>(
    groq`*[_id == $id][0]`,
    { id: orderId(reference) }
  );
  if (!order) return { state: "unknown", reference };
  if (order.status !== "awaiting_payment" && order.status !== "failed") {
    return order.status === "cancelled"
      ? { state: "failed", reference, message: "This order was cancelled." }
      : { state: "paid", reference, total: order.total, email: order.customer?.email };
  }

  const res = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as {
    status: boolean;
    data?: {
      status: string;
      amount: number;
      currency: string;
      channel?: string;
      paid_at?: string;
      gateway_response?: string;
    };
  } | null;
  const tx = json?.data;
  if (!res.ok || !json?.status || !tx) return { state: "pending", reference, message: "We're still waiting to hear from Paystack." };

  if (tx.status === "success") {
    // Only count it as paid if the full amount arrived in cedis.
    if (tx.currency !== "GHS" || tx.amount !== Math.round(order.total * 100)) {
      console.error("Paystack amount mismatch", reference, tx.amount, tx.currency, order.total);
      await sanity.patch(orderId(reference)).set({ status: "failed", payment: { gatewayResponse: "Amount did not match the order" } }).commit();
      return { state: "failed", reference, message: "The amount paid didn't match your order. Please contact us." };
    }
    const payment = {
      paidAt: tx.paid_at ?? new Date().toISOString(),
      channel: tx.channel === "mobile_money" ? "Mobile Money" : tx.channel === "card" ? "Card" : tx.channel,
      amountPaid: tx.amount / 100,
      gatewayResponse: tx.gateway_response,
    };
    try {
      // Only succeeds if nobody changed the order since it was read, so when
      // the return page and the webhook arrive together, exactly one of them
      // records the payment and sends the emails.
      await sanity.patch(orderId(reference)).ifRevisionId(order._rev).set({ status: "paid", payment }).commit();
      after(() => sendOrderEmails({ ...order, status: "paid", payment }));
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode !== 409) throw error;
      // The other request got there first; nothing left to do.
    }
    return { state: "paid", reference, total: order.total, email: order.customer?.email };
  }

  if (tx.status === "failed") {
    await sanity.patch(orderId(reference)).set({ status: "failed", payment: { gatewayResponse: tx.gateway_response } }).commit();
    return { state: "failed", reference, message: tx.gateway_response || "The payment didn't go through." };
  }
  // "abandoned", "ongoing", "pending": a MoMo prompt may still be waiting on
  // the customer's phone. The webhook will mark it paid if it goes through.
  return { state: "pending", reference, message: "Your payment hasn't been completed yet." };
}

const hexEquals = (expected: Buffer, hex: string) =>
  /^[0-9a-f]{128}$/.test(hex) && timingSafeEqual(expected, Buffer.from(hex, "hex"));

/**
 * True when a webhook really came from Paystack. Two schemes are accepted:
 *
 * - `Paystack-Signature: t=<unix>,v1=<whk_id>:<hex>[,v1=…]` — the current
 *   one. HMAC-SHA512 of `t.` + raw body, keyed with the webhook signing
 *   secret (whsec_…, from Developers → API configuration), set as
 *   PAYSTACK_WEBHOOK_SECRET. Rejected if `t` is more than 5 minutes off.
 * - `x-paystack-signature: <hex>` — the older one, still sent while the
 *   account has a secret key: HMAC-SHA512 of the raw body, keyed with
 *   PAYSTACK_SECRET_KEY.
 */
export function isPaystackSignature(
  rawBody: Buffer,
  headers: { signature: string | null; legacySignature: string | null }
) {
  const signingSecret = process.env.PAYSTACK_WEBHOOK_SECRET;
  if (signingSecret && headers.signature) {
    let t: number | null = null;
    const signatures: string[] = [];
    for (const part of headers.signature.split(",")) {
      const i = part.indexOf("=");
      if (i === -1) continue;
      const key = part.slice(0, i).trim();
      const value = part.slice(i + 1).trim();
      if (key === "t" && /^[0-9]+$/.test(value)) t = Number(value);
      if (key === "v1" && value.includes(":")) signatures.push(value.slice(value.indexOf(":") + 1));
    }
    if (t !== null && Math.abs(Date.now() / 1000 - t) <= 300) {
      const expected = createHmac("sha512", signingSecret).update(`${t}.`).update(rawBody).digest();
      if (signatures.some((hex) => hexEquals(expected, hex))) return true;
    }
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (secretKey && headers.legacySignature) {
    const expected = createHmac("sha512", secretKey).update(rawBody).digest();
    if (hexEquals(expected, headers.legacySignature)) return true;
  }
  return false;
}
