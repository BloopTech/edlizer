/**
 * One-off: moves each product's old "Shades / sizes" list (plain names) into
 * "Sizes / shades" (options with their own price and stock), then clears the
 * old list. Prices and stock are left blank, so every size keeps using the
 * product's price and stock until the shop fills them in.
 *
 * Usage:
 *   node scripts/migrate-sizes-to-options.mjs           # dry run
 *   node scripts/migrate-sizes-to-options.mjs --commit  # write
 *
 * Run it only once the storefront that reads "options" is deployed — the
 * previous build reads the old list and would lose its size selector.
 * Products that already have options are skipped, so re-running is safe.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@sanity/client";

const COMMIT = process.argv.includes("--commit");

const envFile = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) process.env[m[1]] ??= m[2];
  }
}

const token = process.env.SANITY_WRITE_TOKEN;
if (!token) {
  console.error("Missing SANITY_WRITE_TOKEN (checked env and .env.local).");
  process.exit(1);
}

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || "nhdvb0s6",
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || "production",
  apiVersion: process.env.NEXT_PUBLIC_SANITY_API_VERSION || "2024-01-01",
  token,
  useCdn: false,
  // Drafts too: an unpublished edit must not keep the old list.
  perspective: "raw",
});

const docs = await client.fetch(
  `*[_type == "product" && count(sizes) > 0 && (!defined(options) || count(options) == 0)]{ _id, name, sizes }`
);

if (!docs.length) {
  console.log("Nothing to migrate.");
  process.exit(0);
}

const tx = client.transaction();
for (const doc of docs) {
  console.log(`${COMMIT ? "✓" : "·"} ${doc.name}${doc._id.startsWith("drafts.") ? " (draft)" : ""}: ${doc.sizes.join(", ")}`);
  tx.patch(doc._id, (p) =>
    p
      .set({
        options: doc.sizes.map((name, i) => ({
          _key: `o${i}`,
          _type: "productOption",
          name,
        })),
      })
      .unset(["sizes"])
  );
}

if (COMMIT) {
  await tx.commit();
  console.log(`\nMigrated ${docs.length} document(s).`);
} else {
  console.log(`\nWould migrate ${docs.length} document(s). Re-run with --commit to write.`);
}
