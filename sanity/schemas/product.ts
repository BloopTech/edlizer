import { defineArrayMember, defineField, defineType } from "sanity";
import { departments } from "../../lib/departments";

/**
 * Mirrors the `Product` interface in components/ProductCard.tsx so anything
 * authored here renders identically to the built-in catalogue.
 */
export const product = defineType({
  name: "product",
  title: "Product",
  type: "document",
  groups: [
    { name: "content", title: "Content", default: true },
    { name: "media", title: "Photography" },
    { name: "commerce", title: "Price & stock" },
    { name: "flags", title: "Badges" },
  ],
  fields: [
    defineField({
      name: "name",
      title: "Product name",
      type: "string",
      group: "content",
      validation: (r) => r.required(),
    }),
    defineField({
      name: "slug",
      title: "Slug",
      type: "slug",
      group: "content",
      description: "Used as the product id. Generate it from the name.",
      options: { source: "name", maxLength: 96 },
      validation: (r) => r.required(),
    }),
    defineField({
      name: "brand",
      title: "Brand",
      type: "string",
      group: "content",
      description: "The house that makes it — powers the shop's brand filter.",
    }),
    defineField({
      name: "categories",
      title: "Categories",
      type: "array",
      group: "content",
      of: [{ type: "string" }],
      description:
        "Must match the category names used by the shop filters, e.g. Foundation, Face Primer, Skincare.",
      options: { list: departments },
      validation: (r) => r.min(1).error("Pick at least one category."),
    }),
    defineField({
      name: "description",
      title: "Description",
      type: "text",
      rows: 4,
      group: "content",
      description: "Shown in quick view. Two or three sentences reads best.",
    }),
    defineField({
      // Superseded by "options" below, which carries a price and stock per
      // size. Kept so older records still load; hidden once it is empty.
      name: "sizes",
      title: "Shades / sizes (old list)",
      type: "array",
      group: "content",
      of: [{ type: "string" }],
      readOnly: true,
      hidden: ({ value }) => !value?.length,
      description:
        "These now live under Price & stock → Sizes / shades, where each one can have its own price and stock.",
    }),

    defineField({
      name: "image",
      title: "Main photo",
      type: "image",
      group: "media",
      options: { hotspot: true },
      validation: (r) => r.required(),
    }),
    defineField({
      name: "gallery",
      title: "Additional photos",
      type: "array",
      group: "media",
      of: [{ type: "image", options: { hotspot: true } }],
      description: "Extra angles shown as thumbnails in quick view.",
    }),

    defineField({
      name: "price",
      title: "Price (GHS)",
      type: "number",
      group: "commerce",
      description: "For a product sold in several sizes at different prices, set each size's price under Sizes / shades below.",
      validation: (r) => r.required().min(0),
    }),
    defineField({
      name: "originalPrice",
      title: "Was price (GHS)",
      type: "number",
      group: "commerce",
      description:
        "Set this only for a genuine reduction — it puts the product on the Deals page and shows a strikethrough.",
      validation: (r) => r.min(0),
    }),
    defineField({
      name: "stockCount",
      title: "Units in stock",
      type: "number",
      group: "commerce",
      description: "0 marks the product out of stock.",
      initialValue: 0,
      validation: (r) => r.required().min(0),
    }),
    defineField({
      name: "options",
      title: "Sizes / shades",
      type: "array",
      group: "commerce",
      description:
        "Add one row per size or shade. Leave a row's price or stock blank to use the product's price and stock above. Once any row has its own stock, the shop counts stock per row.",
      of: [
        defineArrayMember({
          type: "object",
          name: "productOption",
          title: "Size / shade",
          fields: [
            defineField({
              name: "name",
              title: "Size or shade",
              type: "string",
              description: "e.g. 8 FL OZ / 236 ML, or Ivory",
              validation: (r) => r.required(),
            }),
            defineField({
              name: "price",
              title: "Price (GHS)",
              type: "number",
              description: "Blank = same as the product price.",
              validation: (r) => r.min(0),
            }),
            defineField({
              name: "originalPrice",
              title: "Was price (GHS)",
              type: "number",
              description: "Only for a genuine reduction on this size.",
              validation: (r) => r.min(0),
            }),
            defineField({
              name: "stockCount",
              title: "Units in stock",
              type: "number",
              description: "Blank = shares the product's stock.",
              validation: (r) => r.min(0).integer(),
            }),
          ],
          preview: {
            select: { title: "name", price: "price", stock: "stockCount" },
            prepare: ({ title, price, stock }) => ({
              title,
              subtitle: [
                price != null ? `GHS ${price}` : "Product price",
                stock != null ? `${stock} in stock` : null,
              ]
                .filter(Boolean)
                .join(" · "),
            }),
          },
        }),
      ],
    }),

    defineField({
      name: "isBestSeller",
      title: "Best seller",
      type: "boolean",
      group: "flags",
      initialValue: false,
    }),
    defineField({
      name: "isNew",
      title: "New arrival",
      type: "boolean",
      group: "flags",
      initialValue: false,
    }),
    defineField({
      name: "isFlashDeal",
      title: "Flash deal",
      type: "boolean",
      group: "flags",
      initialValue: false,
    }),
    defineField({
      name: "discountBadge",
      title: "Badge text",
      type: "string",
      group: "flags",
      description: 'Optional short label, e.g. "TOP BRAND".',
    }),
  ],
  preview: {
    select: { title: "name", subtitle: "brand", media: "image", price: "price", options: "options" },
    prepare({ title, subtitle, media, price, options }) {
      const sized = (options ?? []).length;
      return {
        title,
        subtitle: [
          subtitle,
          price != null ? `GHS ${price}` : null,
          sized ? `${sized} sizes` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        media,
      };
    },
  },
});
