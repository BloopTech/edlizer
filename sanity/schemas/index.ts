import { type SchemaTypeDefinition } from "sanity";
import { product } from "./product";
import { siteSettings } from "./siteSettings";
import { homepage } from "./homepage";
import { shopInfo } from "./shopInfo";
import { order } from "./order";

export const schemaTypes: SchemaTypeDefinition[] = [order, product, siteSettings, homepage, shopInfo];

/** One-of-a-kind documents: opened directly from the Studio menu, never
 *  created, duplicated or deleted. Each one's id is its type name. */
export const SINGLETONS = new Set(["siteSettings", "homepage", "shopInfo"]);

/** Written by the website's checkout, never created by hand in the Studio. */
export const SITE_CREATED = new Set(["order"]);
