/**
 * The shop's category taxonomy, shared by the storefront filters, the Sanity
 * product field and the Studio's "By category" menu — so adding a category
 * here offers it everywhere at once.
 *
 * Groups are the headings in the shop's Category filter, in display order.
 */
export const DEPARTMENT_GROUPS: { group: string; departments: string[] }[] = [
  {
    group: "Complexion",
    departments: [
      "Foundation",
      "Face Primer",
      "Setting Powder",
      "Setting & Finishing Spray",
    ],
  },
  { group: "Eyes", departments: ["Eyeshadow", "Eye Lash Adhesive"] },
  {
    group: "Lips",
    departments: ["Lipsticks", "Lipstains", "Lip Liners", "Lip Gloss", "Lip Care"],
  },
  {
    group: "Skincare",
    departments: [
      "Face Serums",
      "Face Moisturizer",
      "Face Toners",
      "Face Wash or Cleanser",
      "Suncare and Sunscreen",
      "Skincare",
      "Bath & Body",
    ],
  },
  { group: "Fragrance", departments: ["Fragrance"] },
  { group: "Haircare", departments: ["Haircare"] },
  {
    group: "Tools & Accessories",
    departments: ["Brushes", "Makeup", "Makeup Wipes & Removers"],
  },
];

/** Every category, flat, in filter order. */
export const departments = DEPARTMENT_GROUPS.flatMap((g) => g.departments);
