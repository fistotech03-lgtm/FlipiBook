import React, { useState, useEffect } from 'react';
import { useAdmin } from '../../../context/AdminContext';
import AdminHeaderActions from '../../../components/AdminHeaderActions';
import AdminDropdown from '../../../components/AdminDropdown';
import AlertModal from '../../../components/AlertModal';
import CustomScrollbar from '../../../components/CustomScrollbar';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Eye,
  EyeOff,
  Loader2
} from 'lucide-react';
import {
  getAdminRoles,
  getManagementStaffUsers,
  createManagementStaffUser,
  updateManagementStaffUser,
  deleteManagementStaffUser
} from '../../../services/adminApi';

const buildRoleUserIdPrefix = (roleName = '') => {
  const code = String(roleName || 'USER')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'USER';
  return `FLIPI_${code}`;
};

const isSuperAdminUser = (u) => {
  if (!u) return false;
  const id = String(u.userId || '').trim().toUpperCase();
  const desig = String(u.designation || '').trim().toLowerCase();
  const role = String(u.role || '').trim().toLowerCase();
  return (
    id === 'FLIP_ADMIN01' ||
    desig === 'super admin' ||
    role === 'super_admin' ||
    role === 'super admin'
  );
};

const generateUserId = (num, designation = '') =>
  `${buildRoleUserIdPrefix(designation)}${String(num).padStart(4, '0')}`;
const PAGE_SIZE = 10;

const validatePassword = (password) => {
  if (!password || typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < 8 || password.length > 16) {
    return 'Password must be between 8 and 16 characters.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must contain at least 1 uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must contain at least 1 lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must contain at least 1 number.';
  }
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password)) {
    return 'Password must contain at least 1 special character.';
  }
  return '';
};

export default function AdminUserPage() {
  const { showToast } = useAdmin();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null); // null = Add mode, object = Edit mode
  const [sortAsc, setSortAsc] = useState(true);
  const [passwordError, setPasswordError] = useState('');
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [currentPage, setCurrentPage] = useState(1);

  const togglePasswordVisibility = (userId) => {
    setVisiblePasswords((prev) => ({
      ...prev,
      [userId]: !prev[userId]
    }));
  };

  // Fetch from MongoDB backend on mount
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);

  useEffect(() => {
    const fetchBackendData = async () => {
      try {
        const [rolesRes, usersRes] = await Promise.all([
          getAdminRoles().catch(() => null),
          getManagementStaffUsers().catch(() => null)
        ]);

        let currentRolesMap = new Map();
        if (rolesRes?.success && rolesRes.roles) {
          const mappedRoles = rolesRes.roles.map((r) => {
            const roleName = r.Role || r.roleName || r.name || '';
            const rId = String(r.roleId || r._id || '');
            if (r._id) currentRolesMap.set(String(r._id), roleName);
            if (r.roleId) currentRolesMap.set(String(r.roleId), roleName);
            return {
              id: rId,
              name: roleName
            };
          });
          setRoles(mappedRoles);
        }

        if (usersRes?.success && Array.isArray(usersRes.users) && usersRes.users.length > 0) {
          const mappedUsers = usersRes.users.map((u, i) => {
            const uid = u.userid || u.userId;
            const pwd = u.password;
            const rawDesignation = String(u.designation || '').trim();
            const resolvedDesignation = currentRolesMap.get(rawDesignation) || u.designation;

            return {
              sNo: i + 1,
              id: u._id,
              name: u.name,
              userId: uid,
              password: pwd || '',
              designation: resolvedDesignation,
              roleId: u.roleId || '',
              createdDate: u.createddate
                ? new Date(u.createddate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : (u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Nov 23, 2026'),
              email: u.e_mailid || u.email,
              status: u.status || 'Active'
            };
          });
          setUsers(mappedUsers);
        } else {
          setUsers([]);
        }
      } catch (err) {
        console.error('Failed to load users from backend:', err);
      } finally {
        setIsLoadingUsers(false);
      }
    };

    fetchBackendData();
  }, []);

  // Deduplicate and filter available roles for selection
  const availableRoles = React.useMemo(() => {
    const seen = new Set();
    const result = [];

    // Filter out duplicate role names, individual person custom roles (e.g., "Role - PersonName"),
    // and standardize Admin / Super Administrator into a single clear option
    for (const r of roles) {
      const cleanName = (r.name || '').trim();
      if (!cleanName) continue;

      // Skip internal personal custom permission roles if present
      if (cleanName.includes(' - FLIP_') || (cleanName.includes(' - ') && !cleanName.toLowerCase().includes('admin'))) {
        continue;
      }

      const key = cleanName.toLowerCase();
      // Group any duplicate Admin/Super Administrator entries into one
      const isSuperAdmin = key === 'admin' || key === 'super admin' || key === 'super administrator';
      const dedupeKey = isSuperAdmin ? 'admin' : key;

      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        result.push({
          id: isSuperAdmin ? 'Admin' : (r.id || r.name),
          name: isSuperAdmin ? 'Admin' : cleanName
        });
      }
    }

    return result;
  }, [roles]);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    roleId: '',
    designation: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmittingUser, setIsSubmittingUser] = useState(false);

  const staffOnly = users.filter((u) => String(u.userId || '').toLowerCase() !== 'admin');
  const nextPrefix = buildRoleUserIdPrefix(newUser.designation);
  const nextPrefixRegex = new RegExp(`^${nextPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`, 'i');
  let maxSeq = 0;
  staffOnly.forEach((u) => {
    const match = String(u.userId || '').match(nextPrefixRegex);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  });
  const nextUserId = generateUserId(maxSeq + 1, newUser.designation);

  const [userToDelete, setUserToDelete] = useState(null);

  const handleDelete = (id) => {
    const target = users.find((u) => u.userId === id);
    if (isSuperAdminUser(target) || String(id || '').trim().toUpperCase() === 'FLIP_ADMIN01') {
      showToast('Super Admin account cannot be deleted', 'error');
      return;
    }
    setUserToDelete(id);
  };

  const confirmDelete = async () => {
    if (!userToDelete) return;
    const id = userToDelete;
    const target = users.find((u) => u.userId === id);
    if (isSuperAdminUser(target) || String(id || '').trim().toUpperCase() === 'FLIP_ADMIN01') {
      setUserToDelete(null);
      showToast('Super Admin account cannot be deleted', 'error');
      return;
    }
    const updated = users.filter((u) => u.userId !== id);
    setUsers(updated);
    setUserToDelete(null);

    try {
      await deleteManagementStaffUser(id);
      showToast('User deleted successfully', 'success');
    } catch (e) {
      console.error('Delete user backend error:', e);
      showToast('Failed to delete user on server', 'error');
    }
  };

  const handleOpenAddModal = () => {
    setEditingUser(null);
    setPasswordError('');
    setNewUser({
      name: '',
      email: '',
      password: '',
      roleId: '',
      designation: ''
    });
    setShowPassword(false);
    setShowAddModal(true);
  };

  const handleOpenEditModal = (userToEdit) => {
    setEditingUser(userToEdit);
    setPasswordError('');
    const isSuperAdmin =
      String(userToEdit.userId || '').toLowerCase() === 'admin' ||
      String(userToEdit.name || '').toLowerCase().includes('super administrator') ||
      String(userToEdit.designation || '').toLowerCase() === 'admin';

    const isLegacyHash = typeof userToEdit.password === 'string' && userToEdit.password.startsWith('$2b$');

    setNewUser({
      name: userToEdit.name || '',
      email: userToEdit.email || '',
      password: isLegacyHash ? '' : (userToEdit.password || ''),
      roleId: isSuperAdmin ? 'Admin' : (userToEdit.roleId || userToEdit.designation || ''),
      designation: userToEdit.designation || ''
    });
    setShowPassword(false);
    setShowAddModal(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!newUser.name || isSubmittingUser) return;

    if (editingUser) {
      // Edit / Update existing user: if password entered, validate it; otherwise keep current
      let effectivePassword = editingUser.password;
      if (newUser.password && newUser.password.trim()) {
        const passErr = validatePassword(newUser.password.trim());
        if (passErr) {
          setPasswordError(passErr);
          return;
        }
        effectivePassword = newUser.password.trim();
      }

      const updatedUser = {
        ...editingUser,
        ...newUser,
        password: effectivePassword
      };

      setIsSubmittingUser(true);
      try {
        await updateManagementStaffUser(editingUser.userId, {
          name: newUser.name,
          email: newUser.email,
          password: effectivePassword,
          designation: newUser.designation,
          roleId: newUser.roleId
        });
        showToast('User updated successfully', 'success');
      } catch (err) {
        console.error('Update user backend error:', err);
        showToast(err?.response?.data?.message || 'Failed to update user', 'error');
      } finally {
        setIsSubmittingUser(false);
      }

      const updatedList = users.map((u) => (u.userId === editingUser.userId ? updatedUser : u));
      setUsers(updatedList);
      setShowAddModal(false);
      setEditingUser(null);
      setPasswordError('');
      return;
    }

    // Creating new user: manual password is required with rules
    const passToValidate = (newUser.password || '').trim();
    const passErr = validatePassword(passToValidate);
    if (passErr) {
      setPasswordError(passErr);
      return;
    }

    const effectivePassword = passToValidate;

    setIsSubmittingUser(true);
    try {
      // 1. Save directly to MongoDB via Backend Service
      const res = await createManagementStaffUser({
        name: newUser.name,
        email: newUser.email,
        password: effectivePassword,
        designation: newUser.designation,
        roleId: newUser.roleId
      });

      if (!res?.success) {
        showToast(`Failed to save user: ${res?.message || 'Server error'}`, 'error');
        return;
      }

      const assignedId = res?.user?.userid || res?.user?.userId || nextUserId;

      const newRecord = {
        ...newUser,
        password: effectivePassword,
        sNo: users.length + 1,
        userId: assignedId,
        createdDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        status: 'Active'
      };
      const updated = [...users, newRecord];
      setUsers(updated);
      showToast('Staff user created successfully', 'success');
    } catch (err) {
      console.error('Save user backend error:', err);
      const errMsg = err.response?.data?.message || err.message || 'Server error';
      showToast(`Error saving user to database: ${errMsg}`, 'error');
    } finally {
      setIsSubmittingUser(false);
    }

    setShowAddModal(false);
    setNewUser({
      name: '',
      email: '',
      password: '',
      roleId: '',
      designation: ''
    });
    setPasswordError('');
    setShowPassword(false);
  };

  const filteredUsers = users
    .filter((u) => {
      const q = searchTerm.toLowerCase();
      const roleObj = roles.find((r) => r.id === u.roleId);
      const roleName = roleObj ? roleObj.name.toLowerCase() : '';
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.userId || '').toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        roleName.includes(q)
      );
    })
    .sort((a, b) => {
      return sortAsc
        ? new Date(a.createdDate) - new Date(b.createdDate)
        : new Date(b.createdDate) - new Date(a.createdDate);
    });

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const paginatedUsers = filteredUsers.slice(startIndex, startIndex + PAGE_SIZE);

  return (
    <div className="w-full h-[calc(100vh-4vw)] flex flex-col gap-[1vw] font-sans select-none text-slate-800 antialiased overflow-hidden">
      {/* Top Header */}
      <div className="flex items-start justify-between shrink-0">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Admin Users
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Manage system users, roles, and administrative access.
          </p>
        </div>
        <AdminHeaderActions />
      </div>

      {/* Toolbar Card (matching Template Management) */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[0.9vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col md:flex-row md:items-center justify-between gap-[0.8vw] shrink-0">
        {/* Active Users Heading */}
        <div className="flex items-center gap-[0.5vw]">
          <h2 className="text-[0.95vw] font-semibold text-slate-900">
            Active Users <span className="text-slate-400 font-normal">({filteredUsers.length})</span>
          </h2>
        </div>

        {/* Right Search Bar + Add Users Button */}
        <div className="flex items-center gap-[0.7vw] flex-wrap">
          <div className="relative w-full md:w-[20vw]">
            <Search className="w-[0.95vw] h-[0.95vw] absolute left-[0.85vw] top-1/2 -translate-y-1/2 text-[#F05338] pointer-events-none" />
            <input
              type="text"
              placeholder="Search users..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-[2.4vw] pr-[0.9vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
            />
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="flex items-center gap-[0.4vw] px-[0.95vw] py-[0.45vw] bg-[#F05338] hover:bg-[#d94127] text-white text-[0.76vw] font-medium rounded-[0.5vw] shadow-xs transition cursor-pointer shrink-0"
          >
            <Plus className="w-[0.85vw] h-[0.85vw]" />
            <span>Add Users</span>
          </button>
        </div>
      </div>

      {/* Standalone Users Table Card (matching Template Management) */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <table className="w-full table-fixed text-left border-collapse text-[0.76vw] shrink-0">
          <colgroup>
            <col className="w-[6%]" />
            <col className="w-[13%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
            <col className="w-[19%]" />
            <col className="w-[13%]" />
            <col className="w-[10%]" />
            <col className="w-[8%]" />
            <col className="w-[7%]" />
          </colgroup>
          <thead className="bg-slate-50">
            <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
              <th className="py-[0.7vw] px-[1vw] text-center">S.NO</th>
              <th className="py-[0.7vw] px-[1vw]">User ID</th>
              <th className="py-[0.7vw] px-[1vw]">Name</th>
              <th className="py-[0.7vw] px-[1vw]">Designation</th>
              <th className="py-[0.7vw] px-[1vw]">Email</th>
              <th className="py-[0.7vw] px-[1vw]">Password</th>
              <th
                onClick={() => setSortAsc(!sortAsc)}
                className="py-[0.7vw] px-[1vw] cursor-pointer hover:text-slate-800 transition select-none"
              >
                <div className="flex items-center gap-[0.28vw]">
                  <span>Created Date</span>
                  <span className="text-[#F05338] font-semibold">{sortAsc ? '↑' : '↓'}</span>
                </div>
              </th>
              <th className="py-[0.7vw] px-[1vw] text-center">Status</th>
              <th className="py-[0.7vw] px-[1vw] text-center">Action</th>
            </tr>
          </thead>
        </table>

        <CustomScrollbar direction="vertical" className="flex-1 min-h-0">
          <table className="w-full table-fixed text-left border-collapse text-[0.76vw]">
            <colgroup>
              <col className="w-[6%]" />
              <col className="w-[13%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[19%]" />
              <col className="w-[13%]" />
              <col className="w-[10%]" />
              <col className="w-[8%]" />
              <col className="w-[7%]" />
            </colgroup>
            <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
              {isLoadingUsers ? (
                <tr>
                  <td colSpan={9} className="py-[3vw] text-center text-slate-500">
                    <div className="inline-flex items-center gap-[0.5vw]">
                      <Loader2 className="w-[1.1vw] h-[1.1vw] animate-spin text-[#F05338]" />
                      <span>Loading users...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-[2.5vw] text-center text-slate-500">
                    No users found.
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((u, idx) => (
                <tr
                  key={u.id || u.userId || idx}
                  className="group hover:bg-[#fafafa] transition-colors duration-150 text-[#4b5563]"
                >
                  {/* S.NO */}
                  <td className="py-[1.05vw] px-[1vw] text-center text-slate-500 font-medium">
                    {u.sNo}
                  </td>

                  {/* User ID */}
                  <td className="py-[1.05vw] px-[1vw] font-mono text-slate-600 font-medium whitespace-nowrap truncate">
                    {u.userId ? (
                      u.userId
                    ) : (
                      <span className="text-amber-500 font-sans text-[0.7vw] bg-amber-50 px-[0.56vw] py-0.5 rounded">Unassigned</span>
                    )}
                  </td>

                  {/* Name */}
                  <td className="py-[1.05vw] px-[1vw] truncate">
                    <span className="font-semibold text-slate-900 group-hover:text-black transition-colors whitespace-nowrap">
                      {u.name}
                    </span>
                  </td>

                  {/* Designation */}
                  <td className="py-[1.05vw] px-[1vw] truncate">
                    <span className="text-slate-700 font-medium whitespace-nowrap">
                        {(() => {
                          const desig = String(u.designation || '').trim();
                          // If designation is a MongoDB ObjectId (24 hex characters) or matches any role id
                          if (/^[0-9a-fA-F]{24}$/.test(desig)) {
                            const foundRole = roles.find((r) => String(r.id) === desig);
                            if (foundRole) return foundRole.name || 'Super Admin';
                            return 'Super Admin';
                          }
                          return desig || '-';
                        })()}
                      </span>
                  </td>

                  {/* Email */}
                  <td className="py-[1.05vw] px-[1vw] text-slate-600">
                    {u.email ? (
                      <span className="truncate block" title={u.email}>
                        {u.email}
                      </span>
                    ) : (
                      <span className="text-amber-500 text-[0.7vw] bg-amber-50 px-[0.56vw] py-0.5 rounded">Not Set</span>
                    )}
                  </td>

                  {/* Password Column */}
                  <td className="py-[1.05vw] px-[1vw] text-slate-600 whitespace-nowrap font-mono text-[0.75vw]">
                    <div className="flex items-center gap-[0.45vw]">
                      <span
                        className="truncate max-w-[12ch]"
                        title={visiblePasswords[u.userId] ? (u.password || '') : undefined}
                      >
                        {visiblePasswords[u.userId]
                          ? (u.password || '')
                          : (u.password ? '•'.repeat(Math.min(Math.max(u.password.length, 8), 10)) : '')}
                      </span>
                      {u.password && (
                        <button
                          type="button"
                          onClick={() => togglePasswordVisibility(u.userId)}
                          className="shrink-0 text-gray-400 hover:text-gray-600 transition cursor-pointer p-[0.15vw] rounded hover:bg-gray-100"
                          title={visiblePasswords[u.userId] ? 'Hide password' : 'Show password'}
                        >
                          {visiblePasswords[u.userId] ? (
                            <EyeOff className="w-[0.85vw] h-[0.85vw]" />
                          ) : (
                            <Eye className="w-[0.85vw] h-[0.85vw]" />
                          )}
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Created Date */}
                  <td className="py-[1.05vw] px-[1vw] text-slate-600 whitespace-nowrap">
                    {u.createdDate}
                  </td>

                  {/* Status Badge */}
                  <td className="py-[1.05vw] px-[1vw] text-center">
                    <span className="inline-block px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#ecfdf5] text-[#10b981]">
                      {u.status || 'Active'}
                    </span>
                  </td>

                  {/* Actions: Edit & Delete */}
                  <td className="py-[1.05vw] px-[1vw] text-center">
                    <div className="flex items-center justify-center gap-[0.7vw]">
                      {/* Edit */}
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(u)}
                        className="p-[0.2vw] rounded hover:bg-blue-50 text-blue-500 hover:text-blue-700 transition cursor-pointer"
                        title="Edit User"
                      >
                        <Edit2 className="w-[0.85vw] h-[0.85vw]" />
                      </button>

                      {/* Delete (disabled/hidden for Super Admin) */}
                      {!isSuperAdminUser(u) && (
                        <button
                          type="button"
                          onClick={() => handleDelete(u.userId)}
                          className="p-[0.2vw] rounded hover:bg-red-50 text-red-400 hover:text-red-600 transition cursor-pointer"
                          title="Delete User"
                        >
                          <Trash2 className="w-[0.85vw] h-[0.85vw]" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </CustomScrollbar>

        {/* Pagination Controls (matching Template Management) */}
        <div className="flex items-center justify-between text-[0.74vw] text-slate-600 px-[1.1vw] py-[0.75vw] border-t border-slate-100 shrink-0">
          <span>
            Showing {filteredUsers.length > 0 ? startIndex + 1 : 0}–
            {Math.min(startIndex + PAGE_SIZE, filteredUsers.length)} of {filteredUsers.length} Users
          </span>

          <div className="flex items-center gap-[0.3vw]">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safePage <= 1
                  ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
              }`}
              aria-label="Previous page"
            >
              <ChevronLeft className="w-[0.9vw] h-[0.9vw]" />
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                type="button"
                onClick={() => setCurrentPage(page)}
                className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.76vw] font-medium transition-colors ${
                  safePage === page
                    ? 'bg-[#F05338] text-white shadow-xs cursor-pointer'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
                }`}
              >
                {page}
              </button>
            ))}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safePage >= totalPages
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

      {/* Add User Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-[1.11vw]">
          <div className="bg-white rounded-[1vw] shadow-2xl w-full max-w-[28vw] overflow-visible border border-gray-100 animate-in fade-in zoom-in-95 duration-150 transition-all">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-[1.5vw] py-[1.1vw] border-b border-gray-100 bg-[#f8fafc] rounded-t-[1vw]">
              <div>
                <h3 className="text-[1.05vw] font-semibold text-[#111827]">
                  {editingUser ? 'Update User' : 'Add New User'}
                </h3>
                <p className="text-[0.72vw] text-gray-400 mt-[0.1vw]">
                  {editingUser ? 'Update administrative credentials and assigned role' : 'Create administrative credentials and assign roles'}
                </p>
              </div>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveUser} autoComplete="off" className="p-[1.5vw] space-y-[1.1vw] text-[0.8vw]">
              {/* 1. Full Name */}
              <div className="space-y-[0.35vw]">
                <label className="block text-[#334155] font-semibold text-[0.8vw]">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  placeholder="e.g. John Doe"
                  className="w-full bg-[#f8fafc] border border-gray-200 text-[#1e293b] text-[0.82vw] rounded-[0.55vw] px-[1vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white transition"
                />
              </div>

              {/* 2. Select Designation */}
              <div className="space-y-[0.35vw]">
                <label className="block text-[#334155] font-semibold text-[0.8vw]">
                  Select Designation <span className="text-gray-400 font-normal">({availableRoles.length} available)</span>
                </label>
                {availableRoles.length > 0 ? (
                  <AdminDropdown
                    options={availableRoles.map((r) => ({
                      label: r.name,
                      value: r.id
                    }))}
                    value={newUser.roleId}
                    placeholder="Select Designation"
                    onChange={(selId) => {
                      const matched = availableRoles.find((r) => r.id === selId);
                      setNewUser({
                        ...newUser,
                        roleId: selId,
                        designation: matched?.name || newUser.designation
                      });
                    }}
                    width="100%"
                  />
                ) : (
                  <div className="p-[0.7vw] rounded-[0.55vw] bg-amber-50/70 border border-amber-200/60 text-amber-800 text-[0.75vw] flex items-center gap-[0.5vw]">
                    <ShieldAlert className="w-[0.9vw] h-[0.9vw] text-amber-600 shrink-0" />
                    <span>No roles created yet. You can create roles under <b>Role Access</b>.</span>
                  </div>
                )}
              </div>

              {/* 3. Email ID */}
              <div className="space-y-[0.35vw]">
                <label className="block text-[#334155] font-semibold text-[0.8vw]">
                  Email ID
                </label>
                <input
                  type="email"
                  name="staff-new-email"
                  autoComplete="off"
                  readOnly={!editingUser}
                  onFocus={(e) => e.target.removeAttribute('readonly')}
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  placeholder="e.g. user@flipibook.com"
                  className="w-full bg-[#f8fafc] border border-gray-200 text-[#1e293b] text-[0.82vw] rounded-[0.55vw] px-[1vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white transition"
                />
              </div>

              {/* 4. Password */}
              <div className="space-y-[0.35vw]">
                <label className="block text-[#334155] font-semibold text-[0.8vw]">
                  Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="staff-new-password"
                    autoComplete="new-password"
                    readOnly={!editingUser}
                    onFocus={(e) => e.target.removeAttribute('readonly')}
                    value={newUser.password}
                    onChange={(e) => {
                      setNewUser({ ...newUser, password: e.target.value });
                      if (passwordError) setPasswordError('');
                    }}
                    placeholder={
                      editingUser
                        ? (String(editingUser.password || '').startsWith('$2b$')
                            ? 'Enter plain-text password to replace hash'
                            : 'Enter password')
                        : 'Enter password (8-16 characters)'
                    }
                    className={`w-full bg-[#f8fafc] border ${passwordError ? 'border-red-400 focus:ring-red-400' : 'border-gray-200 focus:ring-blue-500'} text-[#1e293b] text-[0.82vw] rounded-[0.55vw] pl-[1vw] pr-[2.5vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:bg-white transition`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-[0.8vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-[0.9vw] h-[0.9vw]" />
                    ) : (
                      <Eye className="w-[0.9vw] h-[0.9vw]" />
                    )}
                  </button>
                </div>
                {passwordError ? (
                  <p className="text-[0.72vw] text-red-500 font-medium">{passwordError}</p>
                ) : (
                  <p className="text-[0.7vw] text-gray-400 leading-tight">
                    Must be 8–16 characters with at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character.
                  </p>
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-[0.7vw] pt-[1vw] border-t border-gray-100">
                <button
                  type="button"
                  disabled={isSubmittingUser}
                  onClick={() => setShowAddModal(false)}
                  className="text-[0.8vw] font-semibold text-[#475569] hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed px-[1.1vw] py-[0.5vw] rounded-[0.5vw] transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingUser}
                  className="bg-[#0f172a] hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[0.8vw] font-semibold px-[1.3vw] py-[0.5vw] rounded-[0.5vw] shadow-xs hover:shadow transition cursor-pointer inline-flex items-center gap-[0.45vw]"
                >
                  {isSubmittingUser && <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" />}
                  <span>
                    {isSubmittingUser
                      ? (editingUser ? 'Updating...' : 'Creating...')
                      : (editingUser ? 'Update User' : 'Add User')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Deleting User */}
      <AlertModal
        isOpen={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        onConfirm={confirmDelete}
        type="danger"
        title="Delete Staff User"
        message={`Are you sure you want to delete user ${userToDelete}? This action cannot be undone.`}
        showCancel
        confirmText="Delete"
        cancelText="Cancel"
      />
    </div>
  );
}
