import React, { useState, useEffect } from 'react';
import { Plus, Shield, X, Save, Check, Search, Edit2, Trash2, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import AdminHeaderActions from '../../../components/AdminHeaderActions';
import { AdminDropdown } from '@shared/ui';
import { AlertModal } from '@shared/ui';
import { useAdmin } from '../../../context/AdminContext';
import {
  getAdminRoles,
  createAdminRole,
  updateAdminRole,
  deleteAdminRole,
  updateAdminRolePermissions,
  getManagementStaffUsers
} from '../../../services/adminApi';

// Default permissions state
const DEFAULT_MODULE_PERMISSIONS = [
  {
    name: 'Dashboard',
    description: 'Analytics, statistics, and system overview',
    enabled: false,
  },
  {
    name: '3D Editor Assets',
    description: 'Manage 3D assets, models, materials, and canvas editor files',
    enabled: false,
  },
  {
    name: 'User Management',
    description: 'User accounts, credential controls, and access',
    enabled: false,
  },
  {
    name: 'User Pricing',
    description: 'Subscription plans, pricing tiers, and feature limits',
    enabled: false,
  },
  {
    name: 'Custom Plan Requests',
    description: 'Review, manage, and respond to custom subscription plan requests',
    enabled: false,
  },
  {
    name: 'Template Management',
    description: 'Document templates and design presets',
    enabled: false,
  },
  {
    name: 'Forum & Feedback',
    description: 'Community discussions, posts, and user feedback moderation',
    enabled: false,
  },
  {
    name: 'Support Tickets',
    description: 'Customer support tickets, inquiries, and issue resolution',
    enabled: false,
  },
  {
    name: 'Designer',
    description: 'Designer workspace, template creation, and submission portal',
    enabled: false,
  },
  {
    name: 'Management - Role Access',
    description: 'Role access control, designation privileges, and permissions matrix',
    enabled: false,
  },
  {
    name: 'Management - User',
    description: 'Internal staff and management users, account credentials, and roles',
    enabled: false,
  },
];

const createPermissionsState = (enabled = false) =>
  DEFAULT_MODULE_PERMISSIONS.map((p) => ({ ...p, enabled }));

const mergeWithDefaultPermissions = (permissionsList) => {
  if (!Array.isArray(permissionsList)) {
    return createPermissionsState(false);
  }
  return DEFAULT_MODULE_PERMISSIONS.map((defaultMod) => {
    const matched = permissionsList.find(
      (p) => p && String(p.name || '').toLowerCase() === defaultMod.name.toLowerCase()
    );
    return {
      ...defaultMod,
      enabled: matched ? Boolean(matched.enabled) : false
    };
  });
};

const accessArrayToPermissions = (accessList) => {
  if (!Array.isArray(accessList) || accessList.length === 0) return null;
  const accessMap = {};
  accessList.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const [k, v] = Object.entries(item)[0] || [];
    if (k) accessMap[k.toLowerCase().trim()] = Boolean(v);
  });
  return DEFAULT_MODULE_PERMISSIONS.map((p) => ({
    ...p,
    enabled: Boolean(accessMap[p.name.toLowerCase()])
  }));
};

// Helper to format Role ID
const formatRoleId = (num) => `R_ID${String(num).padStart(2, '0')}`;

const enforceRoleModulePolicy = (permsList) =>
  Array.isArray(permsList) ? permsList : createPermissionsState(false);

// Helpers to identify Super Admin roles/targets consistently
const normalizeSuperAdminKey = (val) => String(val || '').toLowerCase().replace(/[\s_]+/g, '');
const isSuperAdminRole = (val) => normalizeSuperAdminKey(val) === 'superadmin';
const isSuperAdminTargetValue = (val) => normalizeSuperAdminKey(val).includes('superadmin');
const isSuperAdminUserRecord = (u) =>
  isSuperAdminRole(u?.role) ||
  isSuperAdminRole(u?.designation) ||
  isSuperAdminTargetValue(u?.name);

// Filter non-super_admin users matching a role or designation
const getAssignedUsersForDesignation = (desig, usersList, rolesList) => {
  const desigClean = (desig || '').trim().toLowerCase();
  if (!desigClean) return [];

  return usersList.filter((u) => {
    if (isSuperAdminUserRecord(u)) return false;

    const matchedRole = rolesList.find((r) => r.id === u.roleId);
    const userRoleName = (matchedRole?.name || u.roleId || '').trim().toLowerCase();
    const userDesig = (u.designation || '').trim().toLowerCase();

    return userRoleName === desigClean || userDesig === desigClean;
  });
};

export default function AdminRoleAccessPage() {
  const { showToast } = useAdmin();
  const [rolesList, setRolesList] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [permissionsMap, setPermissionsMap] = useState({});
  const [isLoadingRoles, setIsLoadingRoles] = useState(true);

  // Fetch roles and users from MongoDB backend on mount
  useEffect(() => {
    const fetchBackendData = async () => {
      try {
        const [rolesRes, usersRes] = await Promise.all([
          getAdminRoles().catch(() => null),
          getManagementStaffUsers().catch(() => null)
        ]);

        if (rolesRes?.success && rolesRes.roles) {
          const permMap = {
            super_admin: createPermissionsState(true)
          };

          const mappedRoles = rolesRes.roles.map((r) => {
            const roleName = r.Role || r.roleName || r.name || '';
            const roleDesig = r.designation || roleName;
            const rolePerms = Array.isArray(r.Access) && r.Access.length > 0
              ? accessArrayToPermissions(r.Access)
              : (r.permissions && r.permissions.length > 0 ? mergeWithDefaultPermissions(r.permissions) : null);
            if (rolePerms) {
              if (roleName) permMap[roleName] = rolePerms;
              if (roleDesig) permMap[`All ${roleDesig}`] = rolePerms;
              if (r.appliedPersonId) permMap[r.appliedPersonId] = rolePerms;
            }
            return {
              _id: r._id,
              id: r.roleId || r._id,
              roleId: r.roleId || r._id,
              name: roleName,
              createdDate: r.createdDate || r.createdAt || null
            };
          });
          setRolesList(mappedRoles);
          setPermissionsMap((prev) => ({ ...prev, ...permMap }));
        }

        if (usersRes?.success && usersRes.users && usersRes.users.length > 0) {
          const userPermMap = {};
          const mappedUsers = usersRes.users.map((u) => {
            const uid = u.userid || u.userId;
            // If user has Access array from DB, populate/sync into permMap for this user
            const parsedUserPerms = accessArrayToPermissions(u.Access);
            if (parsedUserPerms) {
              userPermMap[uid] = parsedUserPerms;
            }

            return {
              name: u.name,
              userId: uid,
              role: u.role || '',
              designation: u.designation,
              roleId: u.roleId || ''
            };
          });
          setPermissionsMap((prev) => ({ ...prev, ...userPermMap }));
          setUsersList(mappedUsers);
        } else {
          setUsersList([]);
        }
      } catch (err) {
        console.error('Error fetching role access from backend:', err);
      } finally {
        setIsLoadingRoles(false);
      }
    };

    fetchBackendData();
  }, []);

  // Designations list populated strictly by user-added roles AND designations typed in User Management
  // Excludes super_admin because super_admin permissions are permanent and cannot be restricted
  const designationsList = React.useMemo(() => {
    const list = [];

    // 1. Roles added via + Add Roles (exclude super_admin)
    rolesList.forEach((r) => {
      const name = (r.name || '').trim();
      if (name && !isSuperAdminRole(name) && !list.some((item) => item.toLowerCase() === name.toLowerCase())) {
        list.push(name);
      }
    });

    // 2. Custom designations entered on users (exclude super_admin)
    usersList.forEach((u) => {
      const desig = (u.designation || '').trim();
      if (desig && !isSuperAdminRole(desig) && !list.some((item) => item.toLowerCase() === desig.toLowerCase())) {
        list.push(desig);
      }
    });

    return list;
  }, [rolesList, usersList]);

  const [designation, setDesignation] = useState('');
  const [applyTo, setApplyTo] = useState('');

  // Compute dynamic "Apply To" options based on the chosen designation/role
  const applyToOptions = React.useMemo(() => {
    const options = [];
    if (!designation) return options;

    // 1. If super_admin is selected, Apply To should show super_admin
    if (isSuperAdminRole(designation)) {
      return [{ label: 'super_admin', value: 'super_admin' }];
    }

    const assignedUsers = getAssignedUsersForDesignation(designation, usersList, rolesList);

    // 2. Always include "All <Designation>" so role-level defaults can be configured even with 0-1 users
    options.push({ label: `All ${designation}`, value: `All ${designation}` });

    // 3. Add individual user options
    assignedUsers.forEach((u) => {
      options.push({ label: u.name, value: u.userId });
    });

    return options;
  }, [designation, usersList, rolesList]);

  // Add Role Modal State
  const [showAddRoleModal, setShowAddRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [isSubmittingRole, setIsSubmittingRole] = useState(false);

  // Next auto-generated Role ID
  const nextRoleId = formatRoleId(rolesList.length + 1);

  // Permissions containers: "Dashboard", "User Management", "Template Management", and "Management"
  const [permissions, setPermissions] = useState(DEFAULT_MODULE_PERMISSIONS);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Synchronize permissions state whenever "Apply To" or "Designation" changes
  useEffect(() => {
    if (!designation || !applyTo) {
      setPermissions(createPermissionsState(false));
      return;
    }

    const isSuperAdminTarget =
      isSuperAdminRole(designation) || isSuperAdminTargetValue(applyTo);

    const nextPermissions =
      permissionsMap[applyTo] ||
      (isSuperAdminTarget && (permissionsMap['super_admin'] || createPermissionsState(true))) ||
      permissionsMap[`All ${designation}`] ||
      permissionsMap[designation] ||
      createPermissionsState(false);

    setPermissions(enforceRoleModulePolicy(nextPermissions, designation));
  }, [applyTo, designation, permissionsMap]);

  // Persist permission updates directly into state & MongoDB backend
  const updateAndSavePermissions = async (newPermissions) => {
    if (!designation || !applyTo) return;
    const scopedPermissions = enforceRoleModulePolicy(newPermissions, designation);
    setPermissions(scopedPermissions);
    const targetKey = applyTo;
    if (targetKey) {
      const updatedPermMap = { ...permissionsMap, [targetKey]: scopedPermissions };
      if (isSuperAdminRole(designation) || isSuperAdminTargetValue(applyTo)) {
        updatedPermMap['super_admin'] = scopedPermissions;
      }
      if (applyTo === `All ${designation}`) {
        updatedPermMap[designation] = scopedPermissions;
        // When setting permissions on "All <Designation>", also update all users under this designation
        const assignedUsers = getAssignedUsersForDesignation(designation, usersList, rolesList);
        assignedUsers.forEach((u) => {
          updatedPermMap[u.userId] = scopedPermissions;
        });
      }
      setPermissionsMap(updatedPermMap);

      // Save to MongoDB collection 'adminroles' and user record
      try {
        // Find applied person details if an individual user was chosen
        const matchedUser = usersList.find((u) => u.userId === applyTo);
        const personName = matchedUser?.name || '';
        const personId = matchedUser?.userId || '';
        const isGroupTarget = applyTo === `All ${designation}`;
        const saveTargetKey = isGroupTarget ? (designation || targetKey) : applyTo;

        await updateAdminRolePermissions(saveTargetKey, scopedPermissions, {
          applyTo: isGroupTarget ? `All ${designation}` : (matchedUser ? personName : applyTo),
          appliedPersonName: personName,
          appliedPersonId: personId,
          isRoleTarget: isGroupTarget
        });
      } catch (err) {
        console.error('Failed to sync permissions to backend DB:', err);
      }
    }
  };

  // Toggle single permission card
  const handleToggle = (name) => {
    const updated = permissions.map((item) =>
      item.name === name ? { ...item, enabled: !item.enabled } : item
    );
    updateAndSavePermissions(updated);
  };

  // Enable all cards
  const handleEnableAll = () => {
    updateAndSavePermissions(enforceRoleModulePolicy(createPermissionsState(true), designation));
  };

  // Disable all cards
  const handleDisableAll = () => {
    updateAndSavePermissions(createPermissionsState(false));
  };

  // Explicit Save Changes button handler for the selected person/designation
  const handleExplicitSave = async () => {
    if (!designation) return;
    setIsSaving(true);
    await updateAndSavePermissions(permissions);
    setIsSaving(false);
    setSavedSuccess(true);
    showToast('Permissions updated successfully', 'success');
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const visiblePermissions = permissions;

  const enabledCount = visiblePermissions.filter((item) => item.enabled).length;
  const totalCount = visiblePermissions.length;
  const enabledPercentage = totalCount > 0 ? Math.round((enabledCount / totalCount) * 100) : 0;

  // Split-screen Role Management state
  const [roleSearch, setRoleSearch] = useState('');
  const [rolePage, setRolePage] = useState(1);
  const ROLE_PAGE_SIZE = 4;
  const [editingRole, setEditingRole] = useState(null);
  const [roleToDelete, setRoleToDelete] = useState(null);
  const [isDeletingRole, setIsDeletingRole] = useState(false);
  const [roleAlert, setRoleAlert] = useState({ isOpen: false, type: 'danger', title: '', message: '' });

  const handleSelectRole = (roleName) => {
    setDesignation(roleName);
    if (isSuperAdminRole(roleName)) {
      setApplyTo('super_admin');
      return;
    }
    setApplyTo(`All ${roleName}`);
  };

  const handleConfirmDeleteRole = async () => {
    if (!roleToDelete) return;
    setIsDeletingRole(true);
    try {
      const targetId = roleToDelete._id || roleToDelete.id;
      const res = await deleteAdminRole(targetId);
      if (!res?.success) {
        setRoleToDelete(null);
        setRoleAlert({
          isOpen: true,
          type: 'danger',
          title: 'Cannot Delete Role',
          message: res?.message || 'Unable to delete role.'
        });
        return;
      }

      const deletedName = roleToDelete.name;
      setRolesList((prev) => prev.filter((r) => (r._id || r.id) !== targetId));
      if (String(designation || '').toLowerCase() === String(deletedName || '').toLowerCase()) {
        setDesignation('');
        setApplyTo('');
      }
      setRoleToDelete(null);
      showToast(`Role "${deletedName}" deleted successfully`, 'success');
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Failed to delete role.';
      setRoleToDelete(null);
      setRoleAlert({
        isOpen: true,
        type: 'danger',
        title: 'Cannot Delete Role',
        message: msg
      });
    } finally {
      setIsDeletingRole(false);
    }
  };

  const filteredRolesList = React.useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return rolesList
      .filter((r) => !isSuperAdminRole(r.name))
      .filter((r) => {
        if (!q) return true;
        return (
          String(r.name || '').toLowerCase().includes(q) ||
          String(r.roleId || r.id || '').toLowerCase().includes(q)
        );
      });
  }, [rolesList, roleSearch]);

  const totalRolePages = Math.max(1, Math.ceil(filteredRolesList.length / ROLE_PAGE_SIZE));
  const safeRolePage = Math.min(rolePage, totalRolePages);
  const roleStartIndex = (safeRolePage - 1) * ROLE_PAGE_SIZE;
  const paginatedRolesList = filteredRolesList.slice(roleStartIndex, roleStartIndex + ROLE_PAGE_SIZE);

  useEffect(() => {
    setRolePage(1);
  }, [roleSearch]);

  // Permissions Card is editable only when both a designation and a target (person/group) are selected
  const isAdminSelected = isSuperAdminRole(designation);
  const isEditable = Boolean(designation && (isAdminSelected || applyTo));

  return (
    <div className="w-full space-y-[1.1vw] font-sans pb-[2vw] text-slate-800 antialiased">
      {/* Top Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Role Access
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Manage roles, designations, and module-level access permissions.
          </p>
        </div>

        <AdminHeaderActions />
      </div>

      {/* TOP HALF: Main Roles List (Template Management Table Style + Pagination) */}
      <div className="w-full bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        {/* Card Header */}
        <div className="px-[1.25vw] py-[0.9vw] border-b border-slate-100 flex flex-wrap items-center justify-between gap-[0.83vw]">
          <div className="flex items-center gap-[0.65vw]">
            <span className="w-[0.3vw] h-[1.2vw] bg-[#F05338] rounded-full inline-block" />
            <h2 className="text-[1vw] font-bold text-[#1e293b]">
              Roles &amp; Designations
            </h2>
            <span className="bg-slate-100 text-slate-600 text-[0.72vw] font-semibold px-[0.6vw] py-[0.15vw] rounded-full border border-slate-200/80">
              {filteredRolesList.length}
            </span>
          </div>

          <div className="flex items-center gap-[0.8vw]">
            <div className="relative">
              <Search className="w-[0.85vw] h-[0.85vw] text-slate-400 absolute left-[0.75vw] top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search roles..."
                className="pl-[2.1vw] pr-[0.9vw] py-[0.45vw] bg-[#f8fafc] border border-slate-200 rounded-[0.45vw] text-[0.76vw] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#F05338] w-[15vw]"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingRole(null);
                setNewRoleName('');
                setShowAddRoleModal(true);
              }}
              className="flex items-center gap-[0.45vw] px-[1.1vw] py-[0.48vw] bg-[#F05338] hover:bg-[#d94229] text-white text-[0.78vw] font-semibold rounded-[0.45vw] shadow-xs transition duration-150 cursor-pointer"
            >
              <Plus className="w-[0.9vw] h-[0.9vw]" />
              <span>Add Roles</span>
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="w-full overflow-x-auto">
          <table className="w-full table-fixed text-left border-collapse text-[0.76vw]">
            <colgroup>
              <col className="w-[7%]" />
              <col className="w-[16%]" />
              <col className="w-[33%]" />
              <col className="w-[16%]" />
              <col className="w-[16%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead className="bg-[#f8fafc] border-b border-slate-200/80 text-[0.7vw] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-[0.7vw] px-[1.2vw]">S.No</th>
                <th className="py-[0.7vw] px-[1.2vw]">Role ID</th>
                <th className="py-[0.7vw] px-[1.2vw]">Role / Designation Name</th>
                <th className="py-[0.7vw] px-[1.2vw]">Assigned Users</th>
                <th className="py-[0.7vw] px-[1.2vw]">Created Date</th>
                <th className="py-[0.7vw] px-[1vw] text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
              {isLoadingRoles ? (
                <tr>
                  <td colSpan={6} className="py-[2.5vw] text-center text-slate-500">
                    <div className="inline-flex items-center gap-[0.5vw]">
                      <Loader2 className="w-[1.1vw] h-[1.1vw] animate-spin text-[#F05338]" />
                      <span>Loading roles...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedRolesList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-[2.2vw] text-center text-slate-500">
                    No roles found. Click &ldquo;+ Add Roles&rdquo; to create one.
                  </td>
                </tr>
              ) : (
                paginatedRolesList.map((r, idx) => {
                  const assignedUsers = getAssignedUsersForDesignation(r.name, usersList, rolesList);
                  const formattedDate = r.createdDate
                    ? new Date(r.createdDate).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric'
                      })
                    : '—';

                  return (
                    <tr
                      key={r._id || r.id || idx}
                      className="hover:bg-[#fafafa] transition-colors duration-150"
                    >
                      <td className="py-[0.8vw] px-[1.2vw] text-slate-500 font-medium">
                        {roleStartIndex + idx + 1}
                      </td>
                      <td className="py-[0.8vw] px-[1.2vw] font-mono text-[0.74vw] text-slate-600">
                        {r.roleId || r.id || '—'}
                      </td>
                      <td className="py-[0.8vw] px-[1.2vw] font-medium text-[#111827]">
                        <span>{r.name}</span>
                      </td>
                      <td className="py-[0.8vw] px-[1.2vw] text-slate-600">
                        {assignedUsers.length} {assignedUsers.length === 1 ? 'user' : 'users'}
                      </td>
                      <td className="py-[0.8vw] px-[1.2vw] text-slate-500">{formattedDate}</td>
                      <td
                        className="py-[0.8vw] px-[1vw] text-center"
                      >
                        <div className="flex items-center justify-center gap-[0.65vw]">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRole(r);
                              setNewRoleName(r.name || '');
                              setShowAddRoleModal(true);
                            }}
                            className="p-[0.25vw] rounded hover:bg-blue-50 text-blue-500 hover:text-blue-700 transition cursor-pointer"
                            title="Edit Role"
                          >
                            <Edit2 className="w-[0.85vw] h-[0.85vw]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRoleToDelete(r)}
                            className="p-[0.25vw] rounded hover:bg-red-50 text-red-400 hover:text-red-600 transition cursor-pointer"
                            title="Delete Role"
                          >
                            <Trash2 className="w-[0.85vw] h-[0.85vw]" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls (matching Template Management) */}
        <div className="flex items-center justify-between text-[0.74vw] text-slate-600 px-[1.2vw] py-[0.7vw] border-t border-slate-100">
          <span>
            Showing {filteredRolesList.length > 0 ? roleStartIndex + 1 : 0}–
            {Math.min(roleStartIndex + ROLE_PAGE_SIZE, filteredRolesList.length)} of {filteredRolesList.length} Roles
          </span>

          <div className="flex items-center gap-[0.3vw]">
            <button
              type="button"
              disabled={safeRolePage <= 1}
              onClick={() => setRolePage((p) => Math.max(1, p - 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safeRolePage <= 1
                  ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
              }`}
              aria-label="Previous page"
            >
              <ChevronLeft className="w-[0.9vw] h-[0.9vw]" />
            </button>

            {Array.from({ length: totalRolePages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                type="button"
                onClick={() => setRolePage(page)}
                className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.76vw] font-medium transition-colors ${
                  safeRolePage === page
                    ? 'bg-[#F05338] text-white shadow-xs cursor-pointer'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
                }`}
              >
                {page}
              </button>
            ))}

            <button
              type="button"
              disabled={safeRolePage >= totalRolePages}
              onClick={() => setRolePage((p) => Math.min(totalRolePages, p + 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safeRolePage >= totalRolePages
                  ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
              }`}
              aria-label="Next page"
            >
              <ChevronRight className="w-[0.9vw] h-[0.9vw]" />
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM HALF: Modules & Access Card */}
      <div className={`w-full bg-white rounded-[0.8vw] border border-gray-100 shadow-xs p-[1.5vw] space-y-[1.3vw] transition-opacity duration-200 ${!isEditable ? 'opacity-65' : 'opacity-100'
        }`}>
        {/* Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-[0.83vw]">
          <div className="flex flex-wrap items-center gap-[0.8vw]">
            {/* Blue pill accent */}
            <span className="w-[0.32vw] h-[1.3vw] bg-[#2563eb] rounded-full inline-block"></span>
            <h2 className="text-[1.05vw] font-bold text-[#1e293b]">
              Modules & Access
            </h2>
            <span className="bg-[#f1f5f9] text-[#475569] text-[0.72vw] font-semibold px-[0.6vw] py-[0.2vw] rounded-full border border-gray-200">
              {enabledCount} / {totalCount} Enabled ({enabledPercentage}%)
            </span>
            {!designation ? (
              <span className="text-[0.72vw] text-amber-600 bg-amber-50 border border-amber-200 px-[0.6vw] py-[0.15vw] rounded-full font-medium">
                Please select a Role to configure access
              </span>
            ) : (!isAdminSelected && !applyTo) ? (
              <span className="text-[0.72vw] text-blue-600 bg-blue-50 border border-blue-200 px-[0.6vw] py-[0.15vw] rounded-full font-medium">
                Please select an Apply To target/person
              </span>
            ) : null}
          </div>

          {/* Role Dropdown + Apply To Dropdown + Quick action buttons */}
          <div className="flex flex-wrap items-center gap-[0.75vw]">
            <div className="flex items-center gap-[0.45vw]">
              <span className="text-[0.76vw] font-semibold text-[#1e293b]">Role:</span>
              <AdminDropdown
                options={designationsList.map((d) => ({ label: d, value: d }))}
                value={designation}
                placeholder={designationsList.length === 0 ? 'No Roles' : 'Select Role'}
                onChange={(val) => handleSelectRole(val)}
                width="11.5vw"
              />
            </div>

            {!isAdminSelected && (
              <div className="flex items-center gap-[0.45vw]">
                <span className="text-[0.76vw] font-semibold text-[#1e293b]">Apply To:</span>
                <AdminDropdown
                  options={applyToOptions}
                  value={applyTo}
                  placeholder="Select User"
                  onChange={(val) => setApplyTo(val)}
                  width="11.5vw"
                />
              </div>
            )}
            <button
              type="button"
              disabled={!isEditable}
              onClick={handleEnableAll}
              className="text-[#2563eb] hover:bg-blue-50/70 border border-[#bfdbfe] disabled:opacity-40 disabled:cursor-not-allowed text-[0.75vw] font-semibold px-[0.9vw] py-[0.35vw] rounded-[0.45vw] transition cursor-pointer"
            >
              Enable All
            </button>
            <button
              type="button"
              disabled={!isEditable}
              onClick={handleDisableAll}
              className="text-[#475569] hover:bg-gray-100/70 border border-gray-200 disabled:opacity-40 disabled:cursor-not-allowed text-[0.75vw] font-semibold px-[0.9vw] py-[0.35vw] rounded-[0.45vw] transition cursor-pointer"
            >
              Disable All
            </button>
            <button
              type="button"
              disabled={!isEditable || isSaving}
              onClick={handleExplicitSave}
              className={`flex items-center gap-[0.35vw] text-[0.75vw] font-semibold px-[1.1vw] py-[0.35vw] rounded-[0.45vw] shadow-xs transition cursor-pointer ${savedSuccess
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-[#2563eb] hover:bg-blue-700 text-white disabled:opacity-40 disabled:cursor-not-allowed'
                }`}
            >
              {savedSuccess ? (
                <>
                  <Check className="w-[0.85vw] h-[0.85vw]" />
                  <span>Saved!</span>
                </>
              ) : (
                <>
                  <Save className="w-[0.85vw] h-[0.85vw]" />
                  <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 3-Column Grid for Permissions */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[1vw]">
          {visiblePermissions.map((perm) => (
            <div
              key={perm.name}
              onClick={() => {
                if (isEditable) {
                  handleToggle(perm.name);
                }
              }}
              className={`group border border-gray-100 rounded-[0.7vw] p-[1.1vw] flex items-center justify-between transition shadow-2xs ${isEditable
                ? 'hover:border-gray-200 bg-[#fafafa]/50 hover:bg-white cursor-pointer'
                : 'bg-gray-50/60 cursor-not-allowed'
                }`}
            >
              <div className="space-y-[0.2vw] pr-[0.8vw]">
                <h3 className={`text-[0.88vw] font-bold transition ${isEditable ? 'text-[#334155] group-hover:text-black' : 'text-gray-400'
                  }`}>
                  {perm.name}
                </h3>
                <p className="text-[0.72vw] text-[#94a3b8] leading-tight">
                  {perm.description}
                </p>
              </div>

              {/* iOS style toggle switch */}
              <div
                className={`w-[2.6vw] h-[1.45vw] flex items-center rounded-full p-[0.18vw] transition-colors duration-200 ease-in-out shrink-0 ${perm.enabled && isEditable ? 'bg-[#2563eb]' : 'bg-[#e2e8f0]'
                  }`}
              >
                <div
                  className={`bg-white w-[1.1vw] h-[1.1vw] rounded-full shadow-xs transform transition-transform duration-200 ease-in-out ${perm.enabled && isEditable ? 'translate-x-[1.15vw]' : 'translate-x-0'
                    }`}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add / Edit Role Modal */}
      {showAddRoleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-[1.11vw]">
          <div className="bg-white rounded-[1vw] border border-gray-100 shadow-xl w-full max-w-[28vw] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-[1.5vw] py-[1.1vw] border-b border-gray-100 bg-[#f8fafc]">
              <div className="flex items-center gap-[0.6vw]">
                <div className="w-[1.8vw] h-[1.8vw] rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Shield className="w-[1vw] h-[1vw]" />
                </div>
                <div>
                  <h3 className="text-[1vw] font-bold text-[#1e293b]">
                    {editingRole ? 'Edit Role' : 'Add New Role'}
                  </h3>
                  <p className="text-[0.72vw] text-gray-400">
                    {editingRole
                      ? 'Update role / designation name'
                      : 'Create a new system role for access control'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddRoleModal(false);
                  setEditingRole(null);
                  setNewRoleName('');
                }}
                className="text-gray-400 hover:text-gray-600 p-[0.3vw] rounded-[0.4vw] hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-[1.1vw] h-[1.1vw]" />
              </button>
            </div>

            {/* Modal Body & Footer */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const roleTitle = newRoleName.trim();
                if (!roleTitle || isSubmittingRole) return;
                setIsSubmittingRole(true);

                if (editingRole) {
                  try {
                    const targetId = editingRole._id || editingRole.id;
                    const res = await updateAdminRole(targetId, {
                      Role: roleTitle,
                      roleName: roleTitle
                    });
                    if (!res?.success) {
                      setRoleAlert({
                        isOpen: true,
                        type: 'danger',
                        title: 'Update Failed',
                        message: res?.message || 'Unable to update role.'
                      });
                      return;
                    }

                    const oldName = editingRole.name;
                    setRolesList((prev) =>
                      prev.map((r) => ((r._id || r.id) === targetId ? { ...r, name: roleTitle } : r))
                    );
                    setUsersList((prev) =>
                      prev.map((u) =>
                        String(u.designation || '').toLowerCase() === String(oldName || '').toLowerCase()
                          ? { ...u, designation: roleTitle }
                          : u
                      )
                    );
                    if (String(designation || '').toLowerCase() === String(oldName || '').toLowerCase()) {
                      setDesignation(roleTitle);
                    }
                    setShowAddRoleModal(false);
                    setEditingRole(null);
                    setNewRoleName('');
                    showToast(`Role "${roleTitle}" updated successfully`, 'success');
                  } catch (err) {
                    setRoleAlert({
                      isOpen: true,
                      type: 'danger',
                      title: 'Update Failed',
                      message: err?.response?.data?.message || err.message || 'Server error'
                    });
                  } finally {
                    setIsSubmittingRole(false);
                  }
                  return;
                }

                try {
                  const res = await createAdminRole({
                    roleId: nextRoleId,
                    roleName: roleTitle,
                    Role: roleTitle,
                    designation: roleTitle
                  });
                  if (!res?.success) {
                    setRoleAlert({
                      isOpen: true,
                      type: 'danger',
                      title: 'Create Failed',
                      message: res?.message || 'Server error'
                    });
                    return;
                  }
                  const createdId = res?.role?.roleId || nextRoleId;
                  const newRoleObj = {
                    _id: res?.role?._id,
                    id: createdId,
                    roleId: createdId,
                    name: roleTitle,
                    createdDate: res?.role?.createdDate || new Date().toISOString()
                  };
                  setRolesList((prev) => [...prev, newRoleObj]);
                  handleSelectRole(roleTitle);
                  setShowAddRoleModal(false);
                  setNewRoleName('');
                  showToast(`Role "${roleTitle}" created successfully`, 'success');
                } catch (err) {
                  console.error('Backend role create failed:', err);
                  setRoleAlert({
                    isOpen: true,
                    type: 'danger',
                    title: 'Create Failed',
                    message: err?.response?.data?.message || err.message || 'Server error'
                  });
                } finally {
                  setIsSubmittingRole(false);
                }
              }}
            >
            <div className="p-[1.5vw] space-y-[1.1vw]">
              <div className="space-y-[0.4vw]">
                <label className="text-[0.8vw] font-bold text-[#334155]">
                  Role Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g. Content Manager, Finance Lead..."
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className="w-full bg-[#f8fafc] border border-gray-200 text-[#1e293b] text-[0.82vw] rounded-[0.55vw] px-[1vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <p className="text-[0.7vw] text-gray-400">
                  {editingRole
                    ? 'Renaming updates any staff users assigned to this designation.'
                    : 'This role will automatically be added into the Designation list.'}
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-[0.7vw] px-[1.5vw] py-[1vw] border-t border-gray-100 bg-[#f8fafc]">
              <button
                type="button"
                disabled={isSubmittingRole}
                onClick={() => {
                  setShowAddRoleModal(false);
                  setEditingRole(null);
                  setNewRoleName('');
                }}
                className="text-[0.8vw] font-semibold text-[#475569] hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed px-[1.1vw] py-[0.5vw] rounded-[0.5vw] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newRoleName.trim() || isSubmittingRole}
                className="bg-[#0f172a] hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[0.8vw] font-semibold px-[1.2vw] py-[0.5vw] rounded-[0.5vw] shadow-xs transition cursor-pointer inline-flex items-center gap-[0.45vw]"
              >
                {isSubmittingRole && <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" />}
                <span>
                  {isSubmittingRole
                    ? (editingRole ? 'Saving...' : 'Creating...')
                    : (editingRole ? 'Save Role' : 'Create Role')}
                </span>
              </button>
            </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Role Confirmation */}
      <AlertModal
        isOpen={Boolean(roleToDelete)}
        onClose={() => setRoleToDelete(null)}
        onConfirm={handleConfirmDeleteRole}
        type="danger"
        title="Delete Role"
        message={`Are you sure you want to delete role "${roleToDelete?.name || ''}"? This action cannot be undone.`}
        showCancel
        confirmText="Delete"
        cancelText="Cancel"
        isLoading={isDeletingRole}
      />

      {/* General Role Alert */}
      <AlertModal
        isOpen={roleAlert.isOpen}
        onClose={() => setRoleAlert((prev) => ({ ...prev, isOpen: false }))}
        type={roleAlert.type}
        title={roleAlert.title}
        message={roleAlert.message}
        confirmText="Okay"
      />
    </div>
  );
}
