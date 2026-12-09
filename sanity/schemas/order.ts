import { defineArrayMember, defineField, defineType } from "sanity";

/**
 * An order placed on the website. Orders are written by the checkout, not
 * created in the Studio: the shop's job here is to move each one along
 * (Paid → Delivered) and see who to deliver to. Everything the customer
 * entered and every amount is read-only, so a stray click can't change what
 * was paid for.
 */
export const ORDER_STATUSES = [
  { title: "Paid — to deliver", value: "paid" },
  { title: "Cash on delivery — to deliver", value: "cash_on_delivery" },
  { title: "Awaiting payment", value: "awaiting_payment" },
  { title: "Payment failed", value: "failed" },
  { title: "Delivered", value: "delivered" },
  { title: "Cancelled", value: "cancelled" },
];

const statusTitle = (value?: string) =>
  ORDER_STATUSES.find((s) => s.value === value)?.title ?? value ?? "";

export const order = defineType({
  name: "order",
  title: "Order",
  type: "document",
  fields: [
    defineField({
      name: "status",
      title: "Status",
      type: "string",
      description: "Change to Delivered once the order has reached the customer.",
      options: { list: ORDER_STATUSES, layout: "radio" },
      initialValue: "awaiting_payment",
    }),
    defineField({ name: "reference", title: "Order reference", type: "string", readOnly: true }),
    defineField({ name: "createdAt", title: "Placed", type: "datetime", readOnly: true }),
    defineField({
      name: "paymentMethod",
      title: "Payment method",
      type: "string",
      readOnly: true,
      options: {
        list: [
          { title: "Paid online (Paystack)", value: "paystack" },
          { title: "Cash on delivery", value: "cash" },
        ],
      },
    }),
    defineField({
      name: "customer",
      title: "Customer",
      type: "object",
      readOnly: true,
      fields: [
        defineField({ name: "name", title: "Name", type: "string" }),
        defineField({ name: "phone", title: "Phone", type: "string" }),
        defineField({ name: "email", title: "Email", type: "string" }),
        defineField({ name: "address", title: "Delivery address", type: "text", rows: 3 }),
        defineField({ name: "notes", title: "Order notes", type: "text", rows: 2 }),
      ],
    }),
    defineField({
      name: "delivery",
      title: "Delivery",
      type: "object",
      readOnly: true,
      fields: [
        defineField({ name: "id", title: "Method id", type: "string", hidden: true }),
        defineField({ name: "label", title: "Method", type: "string" }),
        defineField({ name: "fee", title: "Fee (GHS)", type: "number" }),
      ],
    }),
    defineField({
      name: "items",
      title: "Items",
      type: "array",
      readOnly: true,
      of: [
        defineArrayMember({
          type: "object",
          name: "orderItem",
          fields: [
            defineField({ name: "productId", title: "Product id", type: "string", hidden: true }),
            defineField({ name: "name", title: "Product", type: "string" }),
            defineField({ name: "size", title: "Size / shade", type: "string" }),
            defineField({ name: "unitPrice", title: "Unit price (GHS)", type: "number" }),
            defineField({ name: "quantity", title: "Quantity", type: "number" }),
            defineField({ name: "lineTotal", title: "Line total (GHS)", type: "number" }),
          ],
          preview: {
            select: { name: "name", size: "size", quantity: "quantity", lineTotal: "lineTotal" },
            prepare: ({ name, size, quantity, lineTotal }) => ({
              title: `${quantity} × ${name}`,
              subtitle: [size, `GHS ${lineTotal}`].filter(Boolean).join(" · "),
            }),
          },
        }),
      ],
    }),
    defineField({ name: "subtotal", title: "Subtotal (GHS)", type: "number", readOnly: true }),
    defineField({ name: "total", title: "Total (GHS)", type: "number", readOnly: true }),
    defineField({
      name: "payment",
      title: "Payment details",
      type: "object",
      readOnly: true,
      hidden: ({ document }) => document?.paymentMethod !== "paystack",
      fields: [
        defineField({ name: "paidAt", title: "Paid at", type: "datetime" }),
        defineField({ name: "channel", title: "Paid with", type: "string" }),
        defineField({ name: "amountPaid", title: "Amount paid (GHS)", type: "number" }),
        defineField({ name: "gatewayResponse", title: "Paystack response", type: "string" }),
      ],
    }),
  ],
  orderings: [
    { title: "Newest first", name: "newest", by: [{ field: "createdAt", direction: "desc" }] },
  ],
  preview: {
    select: { reference: "reference", name: "customer.name", total: "total", status: "status" },
    prepare: ({ reference, name, total, status }) => ({
      title: `${reference ?? "Order"} — ${name ?? "Unknown"}`,
      subtitle: `GHS ${total ?? 0} · ${statusTitle(status)}`,
    }),
  },
});
