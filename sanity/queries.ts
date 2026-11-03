import { groq } from "next-sanity";

/**
 * Image fields are dereferenced to plain CDN URLs because the storefront's
 * `Product` type expects `image: string`. Returning the raw asset reference
 * here would render every card broken.
 */
const productFields = groq`
  "id": coalesce(slug.current, _id),
  name,
  brand,
  categories,
  "category": coalesce(categories[0], "Makeup"),
  price,
  originalPrice,
  stockCount,
  isBestSeller,
  isFlashDeal,
  isNew,
  discountBadge,
  // Falls back to the branded placeholder so a product awaiting photography
  // still appears in the shop rather than vanishing from the catalogue.
  "image": coalesce(image.asset->url, "/assets/products/placeholder.svg"),
  "gallery": gallery[].asset->url,
  description,
  sizes,
  // Per-size price and stock; lib/options.ts fills any blanks from the product.
  "options": options[]{ name, price, originalPrice, stockCount }
`;

/** Every product with at least a name and a price. Photography is optional —
 *  the storefront shows a placeholder tile and keeps it out of the homepage. */
export const allProductsQuery = groq`
  *[_type == "product" && defined(name) && defined(price)]
    | order(coalesce(isBestSeller, false) desc, name asc) {
    ${productFields}
  }
`;

export const productBySlugQuery = groq`
  *[_type == "product" && slug.current == $slug][0] {
    ${productFields}
  }
`;

/**
 * The three singleton content documents, shaped to match `SiteContent` in
 * lib/site.ts. Missing or empty fields are filled from the defaults in
 * sanity/content.ts, so a half-finished document never blanks the site.
 */
export const siteContentQuery = groq`{
  "settings": *[_id == "siteSettings"][0]{
    phones, email, hours, location, instagram, tiktok
  },
  "homepage": *[_id == "homepage"][0]{
    "slides": heroSlides[defined(image.asset)]{
      "src": image.asset->url,
      "file": image.asset->originalFilename,
      "hotspot": image.hotspot,
      alt, kicker, lead, accent
    },
    "body": heroBody,
    primaryCta,
    secondaryCta,
    "pillars": pillars[]{ title, copy },
    "testimonials": testimonials[]{ author, role, quote },
    // Sized for the gallery tiles and lightbox; originals can run to several MB.
    "gallery": ritualGallery[defined(image.asset)]{
      "url": image.asset->url + "?w=1200&auto=format",
      title,
      tag
    }
  },
  "shopInfo": *[_id == "shopInfo"][0]{
    "delivery": deliveryOptions[]{ "id": _key, label, note, fee },
    "faqs": faqs[]{ "q": question, "a": answer }
  }
}`;
