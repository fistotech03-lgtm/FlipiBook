/** Merge rules for live template updates. Pure functions, every lookup by id through a Map. */

const versionOf = (template) => Number(template?.version) || 0;
const timeOf = (value) => (value ? new Date(value).getTime() || 0 : 0);

/** Late answers never replace newer data; page saves keep the version, so equal is accepted. */
export const pickNewer = (current, incoming) =>
  current && versionOf(incoming) < versionOf(current) ? current : incoming;

/** A freshly loaded list, keeping rows that were updated live while it was loading. */
export const mergeTemplateList = (current, loaded, deletedIds = new Set()) => {
  const byId = new Map(current.map((t) => [t.id, t]));
  return loaded.filter((t) => !deletedIds.has(t.id)).map((t) => pickNewer(byId.get(t.id), t));
};

/** Replace, insert (newest created first) or remove one row. */
export const applyTemplateToList = (current, template, { belongs }) => {
  const index = current.findIndex((t) => t.id === template.id);
  if (!belongs) return index < 0 ? current : current.filter((t) => t.id !== template.id);
  if (index >= 0) {
    const next = [...current];
    next[index] = pickNewer(current[index], template);
    return next;
  }
  const created = timeOf(template.createdAt);
  const at = current.findIndex((t) => timeOf(t.createdAt) < created);
  return at < 0
    ? [...current, template]
    : [...current.slice(0, at), template, ...current.slice(at)];
};

/** What a submit tells the server: the corrections this page really showed. */
export const toSeenCorrections = (corrections) =>
  (Array.isArray(corrections) ? corrections : [])
    .filter(Boolean)
    .map(({ id, createdAt }) => ({ id, createdAt }));

const nextFreeLabel = (used) => {
  for (let i = 0; i < 26; i += 1) {
    const label = String.fromCharCode(65 + i);
    if (!used.has(label)) return label;
  }
  let n = 27;
  while (used.has(String(n))) n += 1;
  return String(n);
};

/**
 * New server corrections arrive while an admin has unsent changes.
 * base = the server list this page showed before. An edit renews `createdAt`, so a different time
 * than in `base` means "changed here, not sent yet" and is kept; the rest follows the server.
 */
export const mergeLiveCorrections = ({ base = [], local = [], server = [] }) => {
  const baseById = new Map(base.map((c) => [c.id, c]));
  const serverById = new Map(server.map((c) => [c.id, c]));
  const localIds = new Set(local.map((c) => c.id));
  const list = [];
  let hasUnsent = false;

  for (const item of local) {
    const known = baseById.get(item.id);
    const current = serverById.get(item.id);
    const isChangedHere = !known || timeOf(known.createdAt) !== timeOf(item.createdAt);
    const isSent = current && timeOf(current.createdAt) === timeOf(item.createdAt);
    if (isChangedHere && !isSent) {
      list.push(item);
      hasUnsent = true;
    } else if (current) {
      list.push(current);
    }
  }
  for (const item of server) {
    if (localIds.has(item.id)) continue;
    if (baseById.has(item.id)) hasUnsent = true; // deleted here, not sent yet
    else list.push(item);
  }

  // A correction another admin added can carry the same letter as an unsent one
  const used = new Set(list.filter((c) => serverById.has(c.id)).map((c) => c.label));
  return {
    hasUnsent,
    list: list.map((c) => {
      if (serverById.has(c.id)) return c;
      const label = used.has(c.label) ? nextFreeLabel(used) : c.label;
      used.add(label);
      return label === c.label ? c : { ...c, label };
    }),
  };
};
