/** 'popup' or 'book', from whatever a template or address calls its type. */
export const getTemplateType = (value) => (String(value || '').toLowerCase().includes('pop') ? 'popup' : 'book');

/** Template Management address: the categories of one type, or the templates of one category. */
export const getTemplateListPath = (value, category) =>
  category
    ? `/templates/1?type=${getTemplateType(value)}&category=${encodeURIComponent(category)}`
    : `/templates?type=${getTemplateType(value)}`;

const cleanCategory = (category) => String(category || '').trim().replace(/\s+/g, ' ') || 'Uncategorized';

/** Whether two category names are the same apart from capitals and spaces. */
export const isSameCategory = (a, b) => cleanCategory(a).toLowerCase() === cleanCategory(b).toLowerCase();

/** Each category with its number of templates, by name. */
export const countCategories = (templates) => {
  const byKey = new Map();
  for (const template of templates) {
    const name = cleanCategory(template.category);
    const entry = byKey.get(name.toLowerCase()) || { name, count: 0 };
    entry.count += 1;
    byKey.set(name.toLowerCase(), entry);
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
};

/** A menu option as it appears in the address: "Name (A-Z)" becomes "name-a-z". */
export const toUrlOption = (option) =>
  String(option || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The menu option an address names, or the first option when it names none of them. */
export const fromUrlOption = (options, value) => options.find((option) => toUrlOption(option) === value) || options[0];
