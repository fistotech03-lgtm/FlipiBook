const clean = (value) => String(value || '').trim().replace(/\s+/g, ' ');
const keyOf = (value) => clean(value).toLowerCase();

/** One entry per category, whatever its capitals. The first spelling wins. */
export const uniqueCategories = (categories) => {
  const byKey = new Map();
  for (const category of categories) {
    const key = keyOf(category);
    if (key && key !== 'others' && !byKey.has(key)) byKey.set(key, clean(category));
  }
  return [...byKey.values()];
};

/** Categories containing the typed text: those starting with it first, then by name. */
export const suggestCategories = (categories, typed) => {
  const query = keyOf(typed);
  if (!query) return [];
  const rank = (category) => (keyOf(category).startsWith(query) ? 0 : 1);
  return categories
    .filter((category) => keyOf(category).includes(query))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
};

/** The existing spelling of a typed category, so "wedding" does not become a second "Wedding". */
export const matchCategory = (categories, typed) =>
  categories.find((category) => keyOf(category) === keyOf(typed)) || clean(typed);
