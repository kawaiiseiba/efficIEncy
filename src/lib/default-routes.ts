/**
 * The Strobel and Bonding standard routes that come with the app, as process
 * names matched against a department's process list. New installs start their
 * default department with them, and admins can reset a construction back to them.
 */
import { uid, type Section } from "./line";
import type { CatalogProcess } from "./process-catalog";
import { emptyStandards, SOLE_COMPONENTS, stepFrom, type Construction, type SoleSteps, type StandardRoute, type Standards } from "./style-templates";

const INLINE_COMMON_TAIL = [
  "Line Marking", "Outsole Cementing", "Upper Primer Application", "Upper Cementing", "Upper Filler Cementing and Attaching",
  "Filler Bottom Pressing", "Bottom Filler Cementing", "Outsole Attaching", "Outsole Pressing", "Outsole Wall Cementing",
  "Foxing Tape Cementing and Dettaching", "Foxing Tape Attaching", "Rolling", "Toe Bumper Cementing", "Toe and Heel Logo Cementing",
];

export const DEFAULT_ROUTES: Record<Construction, Record<Section, string[]>> = {
  strobel: {
    inline: [
      "Pairing and Place the Shoe and Shoe Last", "Filler Cementing", "Insert Plastic Cover and Shoe Last", "Heel Lasting",
      ...INLINE_COMMON_TAIL,
      "Heel Logo Attaching", "Rolling and Trimming the Foxing Tape", "Cross Pressing and Rolling", "In-line Rework", "Hang the Shoe",
    ],
    packing: ["Delasting and Arrange Shoelast", "Pairing (Packing)", "Insert Midsole", "Cleaning", "Packing Rework", "Labeling", "Wrapping", "Folding Box and Loader"],
  },
  bonding: {
    inline: [
      "Filler Cementing", "Insert Plastic Cover and Shoe Last", "Toe Lasting", "Side Lasting", "Heel Lasting",
      ...INLINE_COMMON_TAIL,
      "Toe Bumper and Heel Logo Attaching", "Rolling and Trimming the Foxing Tape", "Cross Pressing and Rolling", "In-line Rework", "Hang the Shoe",
    ],
    packing: ["Delasting and Arrange Shoelast", "Pairing (Packing)", "Cleaning", "Packing Rework", "Labeling", "Wrapping", "Folding Box and Loader"],
  },
};

/** Bonding's Sole Component starting processes that come with the app (In-Line process names). */
export const DEFAULT_BONDING_SOLE: Record<"texon" | "midsole", string> = {
  texon: "Bonding Allowance Cementing and Texon Board Cementing",
  midsole: "Bonding Allowance Cementing and Midsole Cementing",
};

/**
 * One construction's default route from this catalog. Steps already in `current` for the
 * same process keep their key, so extras placed around them stay put; extras and fastening options are kept.
 * Bonding keeps any sole component process already chosen and fills an empty one with DEFAULT_BONDING_SOLE.
 * `missing` lists default processes the catalog doesn't have (they are skipped).
 */
export function defaultRoute(construction: Construction, catalog: CatalogProcess[], current?: StandardRoute, newKey: () => string = uid) {
  const missing: string[] = [];
  const build = (section: Section) => {
    const used = new Set<string>();
    return DEFAULT_ROUTES[construction][section].flatMap((name) => {
      const entry = catalog.find((c) => c.section === section && c.name.trim().toLowerCase() === name.toLowerCase());
      if (!entry) { missing.push(name); return []; }
      const kept = current?.[section].find((s) => s.id === entry.id && !used.has(s.key));
      const key = kept?.key ?? newKey();
      used.add(key);
      return [stepFrom(entry, key)];
    });
  };
  const sole: SoleSteps = { ...current?.sole };
  if (construction === "bonding") {
    for (const [k] of SOLE_COMPONENTS) {
      if (sole[k]) continue;
      const name = DEFAULT_BONDING_SOLE[k];
      const entry = catalog.find((c) => c.section === "inline" && c.name.trim().toLowerCase() === name.toLowerCase());
      if (entry) sole[k] = stepFrom(entry, newKey()); else missing.push(name);
    }
  }
  const route: StandardRoute = { inline: build("inline"), packing: build("packing"), extras: current?.extras ?? [], ...(Object.keys(sole).length ? { sole } : {}), ...(current?.fastening ? { fastening: current.fastening } : {}) };
  return { route, missing };
}

/** Both default routes, for a department starting out with this catalog. */
export function defaultStandards(catalog: CatalogProcess[], newKey: () => string = uid): Standards {
  return { ...emptyStandards(), strobel: defaultRoute("strobel", catalog, undefined, newKey).route, bonding: defaultRoute("bonding", catalog, undefined, newKey).route };
}
