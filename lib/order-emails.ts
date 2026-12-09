/**
 * Order emails, sent through Resend (resend.com):
 *   - the shop gets an alert for every new order, cash or paid online;
 *   - the customer gets a confirmation.
 *
 * Server-only. With no RESEND_API_KEY set this does nothing, so orders still
 * go through — they just don't email anyone.
 *
 * Env:
 *   RESEND_API_KEY      required to send anything
 *   ORDER_EMAIL_FROM    sender, on a domain verified in Resend
 *                       (default "Edlizer Beauty <orders@edlizerbeauty.com>")
 *   ORDER_ALERT_EMAIL   where shop alerts go; comma-separate several.
 *                       Defaults to the email under Store details in Sanity.
 */
import { getSiteContent } from "@/sanity/content";
import { allPhonesDisplay } from "@/lib/site";

export interface OrderForEmail {
  _id: string;
  reference: string;
  status: string;
  paymentMethod: "paystack" | "cash";
  customer: { name: string; phone: string; email: string; address?: string; notes?: string };
  delivery: { id: string; label: string; fee: number };
  items: { name: string; size?: string; unitPrice: number; quantity: number; lineTotal: number }[];
  subtotal: number;
  total: number;
  payment?: { channel?: string };
}

const SITE_URL = "https://www.edlizerbeauty.com";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const ghs = (n: number) => `GHS ${n.toFixed(2)}`;

async function send(to: string[], subject: string, html: string, replyTo?: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to.length) return;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.ORDER_EMAIL_FROM || "Edlizer Beauty <orders@edlizerbeauty.com>",
      to,
      subject,
      html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
  if (!res.ok) console.error("Order email failed", subject, res.status, await res.text().catch(() => ""));
}

/* ---------------- Layout ---------------- */

function itemsTable(order: OrderForEmail) {
  const rows = order.items
    .map(
      (i) => `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #e6e0d3;">
          <div style="font-weight:600;color:#171512;">${esc(i.name)}</div>
          ${i.size ? `<div style="color:#6f6a60;font-size:13px;">${esc(i.size)}</div>` : ""}
          <div style="color:#6f6a60;font-size:13px;">${i.quantity} × ${ghs(i.unitPrice)}</div>
        </td>
        <td style="padding:10px 0;border-bottom:1px solid #e6e0d3;text-align:right;vertical-align:top;white-space:nowrap;color:#171512;">${ghs(i.lineTotal)}</td>
      </tr>`
    )
    .join("");
  const line = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:6px 0;color:${strong ? "#171512" : "#6f6a60"};${strong ? "font-weight:700;font-size:16px;" : ""}">${label}</td>
     <td style="padding:6px 0;text-align:right;color:#171512;${strong ? "font-weight:700;font-size:16px;" : ""}">${value}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;">
    ${rows}
    ${line("Subtotal", ghs(order.subtotal))}
    ${line(`Delivery — ${esc(order.delivery.label)}`, order.delivery.fee ? ghs(order.delivery.fee) : "Free")}
    ${line("Total", ghs(order.total), true)}
  </table>`;
}

function layout(heading: string, intro: string, body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f7f4ee;font-family:Helvetica,Arial,sans-serif;color:#201c17;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
      <tr><td style="background:#171512;padding:20px 28px;color:#C58E2A;font-size:20px;letter-spacing:4px;font-weight:700;">EDLIZER BEAUTY</td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 8px;font-size:22px;color:#171512;">${heading}</h1>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#6f6a60;">${intro}</p>
        ${body}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

const paidLabel = (o: OrderForEmail) =>
  o.paymentMethod === "cash"
    ? "Cash on delivery — collect payment on delivery"
    : `Paid online${o.payment?.channel ? ` (${esc(o.payment.channel)})` : ""}`;

/* ---------------- Emails ---------------- */

export function shopAlertEmail(order: OrderForEmail) {
  const c = order.customer;
  const studio = `${SITE_URL}/studio/intent/edit/id=${encodeURIComponent(order._id)};type=order/`;
  const waNumber = c.phone.replace(/\D/g, "").replace(/^0/, "233");
  const detail = (label: string, value?: string) =>
    value ? `<tr><td style="padding:4px 12px 4px 0;color:#6f6a60;vertical-align:top;white-space:nowrap;">${label}</td><td style="padding:4px 0;color:#171512;">${value}</td></tr>` : "";
  const subject =
    order.paymentMethod === "cash"
      ? `New order ${order.reference} — cash on delivery, ${ghs(order.total)}`
      : `New paid order ${order.reference} — ${ghs(order.total)}`;
  const html = layout(
    "New order to deliver",
    `<strong style="color:#171512;">${esc(order.reference)}</strong> · ${paidLabel(order)}`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:20px;">
       ${detail("Customer", esc(c.name))}
       ${detail("Phone", `<a href="tel:${esc(c.phone)}" style="color:#171512;">${esc(c.phone)}</a> · <a href="https://wa.me/${waNumber}" style="color:#C58E2A;">WhatsApp</a>`)}
       ${detail("Email", `<a href="mailto:${esc(c.email)}" style="color:#171512;">${esc(c.email)}</a>`)}
       ${detail("Delivery", esc(order.delivery.label))}
       ${detail("Address", c.address ? esc(c.address).replace(/\n/g, "<br>") : undefined)}
       ${detail("Notes", c.notes ? esc(c.notes).replace(/\n/g, "<br>") : undefined)}
     </table>
     ${itemsTable(order)}
     <p style="margin:24px 0 0;"><a href="${studio}" style="display:inline-block;background:#171512;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:13px;font-weight:700;letter-spacing:1px;">OPEN ORDER IN SANITY</a></p>
     <p style="margin:12px 0 0;font-size:12px;color:#a49e91;">Mark it Delivered in Sanity once it reaches the customer.</p>`
  );
  return { subject, html };
}

export function customerEmail(order: OrderForEmail, phones: string) {
  const first = order.customer.name.split(/\s+/)[0];
  const next =
    order.delivery.id === "pickup"
      ? "Your order will be ready to collect in store. We'll let you know when it's packed."
      : "We'll call or WhatsApp you to arrange delivery.";
  const subject =
    order.paymentMethod === "cash"
      ? `Your Edlizer Beauty order ${order.reference}`
      : `Payment received — order ${order.reference}`;
  const html = layout(
    `Thank you, ${esc(first)}`,
    `${order.paymentMethod === "cash" ? "We've received your order" : "We've received your payment"} — reference <strong style="color:#171512;">${esc(order.reference)}</strong>. ${next}${
      order.paymentMethod === "cash" ? " Please have the cash ready when it arrives." : ""
    }`,
    `${itemsTable(order)}
     <p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#6f6a60;">Questions about your order? Call or WhatsApp us on ${esc(phones)}, or just reply to this email.</p>`
  );
  return { subject, html };
}

/** Sends both emails for a new order. Never throws: an email problem must
 *  not undo an order that has been placed or paid for. */
export async function sendOrderEmails(order: OrderForEmail) {
  if (!process.env.RESEND_API_KEY) return;
  try {
    const { details } = await getSiteContent();
    const shopTo = (process.env.ORDER_ALERT_EMAIL || details.email || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const alert = shopAlertEmail(order);
    const confirmation = customerEmail(order, allPhonesDisplay(details));
    await Promise.all([
      send(shopTo, alert.subject, alert.html, order.customer.email),
      send([order.customer.email], confirmation.subject, confirmation.html, shopTo[0]),
    ]);
  } catch (error) {
    console.error("Order emails failed", order.reference, error);
  }
}
