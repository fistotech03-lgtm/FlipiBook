/**
 * Shared Admin Module definitions and Access <-> Permissions converters.
 *
 * DB (`AdminUser.Access`) stores:
 *   [{ "Dashboard": 1 }, { "3D Editor Assets": 0 }, ...]
 *
 * Frontend (`permissions`) expects:
 *   [{ name: 'Dashboard', description: '...', enabled: true }, ...]
 */

const ADMIN_MODULES = Object.freeze([
  {
    name: 'Dashboard',
    description: 'Analytics, statistics, and system overview'
  },
  {
    name: '3D Editor Assets',
    description: 'Manage 3D assets, models, materials, and canvas editor files'
  },
  {
    name: 'User Management',
    description: 'User accounts, credential controls, and access'
  },
  {
    name: 'User Pricing',
    description: 'Subscription plans, pricing tiers, and feature limits'
  },
  {
    name: 'Custom Plan Requests',
    description: 'Review, manage, and respond to custom subscription plan requests'
  },
  {
    name: 'Template Management',
    description: 'Document templates and design presets'
  },
  {
    name: 'Forum & Feedback',
    description: 'Community discussions, posts, and user feedback moderation'
  },
  {
    name: 'Support Tickets',
    description: 'Customer support tickets, inquiries, and issue resolution'
  },
  {
    name: 'Designer',
    description: 'Designer workspace, template creation, and submission portal'
  },
  {
    name: 'Management - Role Access',
    description: 'Role access control, designation privileges, and permissions matrix'
  },
  {
    name: 'Management - User',
    description: 'Internal staff and management users, account credentials, and roles'
  }
]);

const MODULE_BY_KEY = new Map();
ADMIN_MODULES.forEach((mod) => {
  MODULE_BY_KEY.set(mod.name.toLowerCase(), mod);
});

/**
 * Build default DB Access array for all admin modules.
 * @param {boolean} enabled
 * @returns {Array<Object<string, number>>}
 */
const getDefaultAccessList = (enabled = false) => {
  const val = enabled ? 1 : 0;
  return ADMIN_MODULES.map((mod) => ({ [mod.name]: val }));
};

/**
 * Build default frontend permissions array for all admin modules.
 * @param {boolean} enabled
 * @returns {Array<{name: string, description: string, enabled: boolean}>}
 */
const getDefaultPermissions = (enabled = false) => {
  const flag = Boolean(enabled);
  return ADMIN_MODULES.map((mod) => ({ ...mod, enabled: flag }));
};

/**
 * Convert DB `AdminUser.Access` array into frontend `permissions` list.
 * @param {Array<Object<string, number|boolean>>} accessList
 * @returns {Array<{name: string, description: string, enabled: boolean}>}
 */
const formatAccessToPermissions = (accessList) => {
  if (!Array.isArray(accessList) || accessList.length === 0) {
    return getDefaultPermissions(false);
  }

  const accessMap = {};
  accessList.forEach((item) => {
    if (item && typeof item === 'object') {
      Object.entries(item).forEach(([key, val]) => {
        accessMap[String(key).toLowerCase().trim()] = Number(val) === 1 || val === true;
      });
    }
  });

  return ADMIN_MODULES.map((mod) => {
    const isEnabled = Boolean(accessMap[mod.name.toLowerCase().trim()]);
    return {
      ...mod,
      enabled: isEnabled
    };
  });
};

/**
 * Convert frontend `permissions` array into DB `AdminUser.Access` format.
 * @param {Array<{name?: string, enabled?: boolean}>} permissions
 * @returns {Array<Object<string, number>>}
 */
const formatPermissionsToAccess = (permissions) => {
  if (!Array.isArray(permissions)) return [];
  return permissions
    .filter((p) => p && p.name)
    .map((p) => {
      const rawKey = String(p.name).trim();
      const matched = MODULE_BY_KEY.get(rawKey.toLowerCase());
      const key = matched ? matched.name : rawKey;
      return { [key]: p.enabled ? 1 : 0 };
    });
};

/** Stored access as a full list: every known module once, 0 or 1. Old or unknown keys are dropped. */
const normalizeAccess = (access) => formatPermissionsToAccess(formatAccessToPermissions(access));

module.exports = {
  normalizeAccess,
  ADMIN_MODULES,
  getDefaultAccessList,
  getDefaultPermissions,
  formatAccessToPermissions,
  formatPermissionsToAccess
};
