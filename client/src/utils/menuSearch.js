import { BADGES } from "../constants/badges.js";

/**
 * Searchable fields (long descriptions intentionally excluded to avoid irrelevant matches).
 */
export const SEARCHABLE_FIELDS = ["name", "nameAr", "categories", "badges", "tags"];

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670]/g;
const ARABIC_TATWEEL_REGEX = /\u0640/g;

/**
 * Normalize English + Arabic text for reliable matching:
 * - Lowercase, trim, collapse multiple spaces
 * - Strip Arabic diacritics & tatweel
 * - Normalize Alef (أ/إ/آ -> ا), Yaa/Alef Maksura (ى -> ي), Taa Marbuta (ة -> ه)
 */
export function normalizeSearchText(input) {
  if (!input) return "";
  return String(input)
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_REGEX, "")
    .replace(ARABIC_TATWEEL_REGEX, "")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Singularize common English plurals (burgers -> burger, steaks -> steak, fries -> fry, sandwiches -> sandwich).
 */
export function singularizeWord(word) {
  if (!word || word.length <= 3 || !/^[a-z]+$/.test(word)) return word;
  if (word.endsWith("ies") && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (/(ches|shes|xes|sses|zes)$/.test(word) && word.length > 4) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) {
    return word.slice(0, -1);
  }
  return word;
}

function getCategoryId(cat) {
  if (!cat) return "";
  return typeof cat === "object" ? String(cat._id || "") : String(cat);
}

/**
 * Check whether an item belongs to a given category (primary or extraCategories).
 */
export function itemBelongsToCategory(item, categoryObj) {
  if (!categoryObj?._id) return false;
  const targetId = String(categoryObj._id);
  if (getCategoryId(item.category) === targetId) return true;
  if (Array.isArray(item.extraCategories)) {
    return item.extraCategories.some((ec) => getCategoryId(ec) === targetId);
  }
  return false;
}

/**
 * Build normalized searchable strings for an item based on SEARCHABLE_FIELDS.
 */
function buildSearchHaystack(item, categoryById) {
  const parts = [];

  if (SEARCHABLE_FIELDS.includes("name") && item.name) {
    parts.push(item.name);
  }
  if (SEARCHABLE_FIELDS.includes("nameAr") && item.nameAr) {
    parts.push(item.nameAr);
  }
  if (SEARCHABLE_FIELDS.includes("categories")) {
    const catIds = [
      getCategoryId(item.category),
      ...(Array.isArray(item.extraCategories) ? item.extraCategories.map(getCategoryId) : []),
    ].filter(Boolean);
    for (const cid of catIds) {
      const cat = categoryById.get(cid);
      if (cat) {
        if (cat.name) parts.push(cat.name);
        if (cat.nameAr) parts.push(cat.nameAr);
      }
    }
  }
  if (SEARCHABLE_FIELDS.includes("badges") && Array.isArray(item.badges)) {
    for (const b of item.badges) {
      parts.push(b);
      const meta = BADGES[String(b).toLowerCase()];
      if (meta?.label) parts.push(meta.label);
    }
  }
  if (SEARCHABLE_FIELDS.includes("tags") && Array.isArray(item.tags)) {
    for (const tag of item.tags) {
      parts.push(tag);
    }
  }

  return normalizeSearchText(parts.join(" "));
}

/**
 * Return true if every word in the query (or its singular form) matches the item's haystack.
 */
export function matchesSearchQuery(item, query, categoryById) {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return true;

  const words = normQuery.split(" ").filter(Boolean);
  if (words.length === 0) return true;

  const haystack = buildSearchHaystack(item, categoryById);
  return words.every((w) => {
    if (haystack.includes(w)) return true;
    const singular = singularizeWord(w);
    return singular !== w && haystack.includes(singular);
  });
}

/**
 * Filter, scope, and deduplicate menu items for client-side search.
 * - Landing search (no categorySlug/badgeKey): ordered by admin category order first
 *   (earliest category if an item is in multiple categories), then admin item order.
 * - Category (?category=...) or badge (?badge=...) search: filtered only, preserving
 *   the exact order returned by the menu API (no re-ranking).
 */
export function filterAndSortMenuItems({
  items = [],
  query = "",
  categories = [],
  categorySlug = "",
  badgeKey = "",
}) {
  const categoryById = new Map(categories.map((c) => [String(c._id), c]));
  const categoryIndexById = new Map(categories.map((c, idx) => [String(c._id), idx]));
  const activeCategoryObj = categorySlug
    ? categories.find((c) => c.slug === categorySlug || String(c._id) === categorySlug)
    : null;

  const seenIds = new Set();
  const normQuery = normalizeSearchText(query);
  const results = [];

  items.forEach((item, originalIndex) => {
    const id = String(item._id || item.slug || originalIndex);
    if (seenIds.has(id)) return;
    seenIds.add(id);

    if (categorySlug) {
      if (!activeCategoryObj || !itemBelongsToCategory(item, activeCategoryObj)) return;
    } else if (badgeKey) {
      const targetBadge = badgeKey.toLowerCase();
      if (!Array.isArray(item.badges) || !item.badges.some((b) => String(b).toLowerCase() === targetBadge)) {
        return;
      }
    }

    if (!matchesSearchQuery(item, normQuery, categoryById)) return;

    // Earliest category position in admin category order
    const catIds = [
      getCategoryId(item.category),
      ...(Array.isArray(item.extraCategories) ? item.extraCategories.map(getCategoryId) : []),
    ].filter(Boolean);
    let earliestCatIdx = categories.length;
    for (const cid of catIds) {
      const idx = categoryIndexById.get(cid);
      if (idx !== undefined && idx < earliestCatIdx) {
        earliestCatIdx = idx;
      }
    }

    results.push({ item, earliestCatIdx, originalIndex });
  });

  if (!categorySlug && !badgeKey) {
    results.sort((a, b) => a.earliestCatIdx - b.earliestCatIdx || a.originalIndex - b.originalIndex);
  }

  return results.map((r) => r.item);
}
