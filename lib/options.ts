import type { Product, ProductOption } from "@/components/ProductCard";

/**
 * Sizes and shades. Each option may carry its own price and stock; anything
 * left blank in the Studio falls back to the product's own price and stock.
 *
 * `normalizeOptions` runs once when the catalogue loads, so every component
 * downstream can trust that:
 *   - each option has a concrete price and stock,
 *   - `product.price` is the cheapest option (what "From GHS…" and the price
 *     filter use), and
 *   - `product.stockCount` is the total across options when stock is counted
 *     per option.
 */
export function normalizeOptions(product: Product): Product {
  // Older records list sizes as plain names.
  const raw: ProductOption[] = product.options?.length
    ? product.options.filter((o) => o?.name)
    : (product.sizes ?? []).map((name) => ({ name }));
  if (!raw.length) return { ...product, options: undefined };

  const perOptionStock = raw.some((o) => typeof o.stockCount === "number");
  const options = raw.map((o) => {
    const ownPrice = typeof o.price === "number";
    return {
      name: o.name,
      price: ownPrice ? o.price! : product.price,
      // A size with its own price only shows a reduction if it has its own
      // "was" price; otherwise it inherits the product's.
      originalPrice: ownPrice ? o.originalPrice ?? undefined : o.originalPrice ?? product.originalPrice,
      stockCount: perOptionStock ? o.stockCount ?? 0 : product.stockCount,
    };
  });

  const cheapest = options.reduce((a, b) => (b.price < a.price ? b : a));
  return {
    ...product,
    options,
    sizes: options.map((o) => o.name),
    price: cheapest.price,
    originalPrice: cheapest.originalPrice,
    stockCount: perOptionStock
      ? options.reduce((n, o) => n + (o.stockCount ?? 0), 0)
      : product.stockCount,
  };
}

/** True when the sizes are not all the same price, so cards say "From". */
export function hasPriceRange(product: Product): boolean {
  const prices = new Set(product.options?.map((o) => o.price));
  return prices.size > 1;
}

/** The product as it is bought in one size: that size's price and stock. */
export function withOption(product: Product, name?: string): Product {
  const option = product.options?.find((o) => o.name === name);
  if (!option) return product;
  return {
    ...product,
    price: option.price ?? product.price,
    originalPrice: option.originalPrice,
    stockCount: option.stockCount ?? product.stockCount,
  };
}

/** The size to preselect: the first one in stock, else the first listed. */
export function defaultOption(product: Product): string | undefined {
  const options = product.options ?? [];
  return (options.find((o) => (o.stockCount ?? 0) > 0) ?? options[0])?.name;
}
