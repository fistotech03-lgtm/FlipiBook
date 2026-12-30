import React, { useState, useEffect } from 'react';
import { useAdmin } from '../../../context/AdminContext';
import AdminHeaderActions from '../../../components/AdminHeaderActions';
import { AdminDropdown } from '@shared/ui';
import { AlertModal } from '@shared/ui';
import { CustomScrollbar } from '@shared/ui';
import PasswordField from '../../../components/PasswordField';
import ResetPasswordModal from './ResetPasswordModal';
import StaffEmailField from './StaffEmailField';
import { PASSWORD_HINT, validatePassword } from '../../../utils/passwordPolicy';
import { isSameEmail, validateStaffEmail } from '../../../utils/staffEmail';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  KeyRound,
  Power,
  Loader2
} from 'lucide-react';
import {
  getAdminRoles,
  getManagementStaffUsers,
  createManagementStaffUser,
  updateManagementStaffUser,
  deleteManagementStaffUser
} from '../../../services/adminApi';

const isSuperAdminUser = (u) => Boolean(u?.isSuperAdmin);

const PAGE_SIZE = 10;

export default function AdminUserPage() {
  const { adminUser, showToast } = useAdmin();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null); // null = Add mode, object = Edit mode
  const [sortAsc, setSortAsc] = useState(true);
  const [formErrors, setFormErrors] = useState({}); // by field, or `form` for the rest
  const [currentPage, setCurrentPage] = useState(1);

  // Fetch from MongoDB backend on mount
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    const fetchBackendData = async () => {
      try {
        const [rolesRes, usersRes] = await Promise.all([
          getAdminRoles(),
          getManagementStaffUsers()
        ]);

        let currentRolesMap = new Map();
        if (rolesRes?.success && rolesRes.roles) {
          const mappedRoles = rolesRes.roles.map((r) => {
            const roleName = r.Role || r.roleName || r.name || '';
            const rId = String(r._id || '');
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
          const mappedUsers = usersRes.users.map((u) => {
            const uid = u.userid || u.userId;
            const rawDesignation = String(u.designation || '').trim();
            const resolvedDesignation = currentRolesMap.get(rawDesignation) || u.designation;

            return {
              id: u._id,
              name: u.name,
              userId: uid,
              designation: resolvedDesignation,
              roleId: u.roleId || '',
              isSuperAdmin: Boolean(u.isSuperAdmin),
              createdDate: u.createddate
                ? new Date(u.createddate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : (u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'),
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
        setLoadError('Unable to load users. Please refresh the page.');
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

    // Leave out duplicate names and old roles made for one person ("Role - PersonName")
    for (const r of roles) {
      const cleanName = (r.name || '').trim();
      if (!cleanName) continue;

      // Skip internal personal custom permission roles if present
      if (cleanName.includes(' - FLIP_') || (cleanName.includes(' - ') && !cleanName.toLowerCase().includes('admin'))) {
        continue;
      }

      // Super Admin can never be assigned
      const key = cleanName.toLowerCase();
      if (['superadmin', 'superadministrator'].includes(key.replace(/[\s_-]+/g, '')) || seen.has(key)) continue;
      seen.add(key);
      result.push({ id: r.id, name: cleanName });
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
  const [isSubmittingUser, setIsSubmittingUser] = useState(false);

  const [userToDelete, setUserToDelete] = useState(null);
  const [userToReset, setUserToReset] = useState(null);

  // Super Admin manages everyone except their own account and the main Super Admin. Others can only
  // change their own name
  const canManage = Boolean(adminUser?.isSuperAdmin);
  const isOwnAccount = (u) => u.userId === adminUser?.userId;
  const canControlAccount = (u) => canManage && !isOwnAccount(u) && u.userId !== 'FLIP_ADMIN01';
  const isActive = (u) => u.status !== 'De-Active';
  const activeCount = users.filter(isActive).length;

  const [userToSwitch, setUserToSwitch] = useState(null); // activate or deactivate
  const confirmStatusChange = async () => {
    const target = userToSwitch;
    if (!target) return;
    const status = isActive(target) ? 'De-Active' : 'Active';
    setUserToSwitch(null);
    try {
      await updateManagementStaffUser(target.id, { status });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, status } : u)));
      showToast(`${target.name} is now ${status === 'Active' ? 'active' : 'inactive'}`, 'success');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Unable to change the status. Please try again.', 'error');
    }
  };

  const handleDelete = (target) => {
    if (isSuperAdminUser(target)) {
      showToast('Super Admin account cannot be deleted', 'error');
      return;
    }
    setUserToDelete(target);
  };

  const confirmDelete = async () => {
    if (!userToDelete) return;
    const target = userToDelete;
    setUserToDelete(null);
    try {
      await deleteManagementStaffUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      showToast('User deleted successfully', 'success');
    } catch (err) {
      console.error('Delete user backend error:', err);
      showToast(err?.response?.data?.message || 'Failed to delete user', 'error');
    }
  };

  const handleOpenAddModal = () => {
    setEditingUser(null);
    setFormErrors({});
    setNewUser({
      name: '',
      email: '',
      password: '',
      roleId: '',
      designation: ''
    });
    setShowAddModal(true);
  };

  const handleOpenEditModal = (userToEdit) => {
    setEditingUser(userToEdit);
    setFormErrors({});
    setNewUser({
      name: userToEdit.name || '',
      email: userToEdit.email || '',
      roleId: userToEdit.roleId || roles.find((r) => r.name === userToEdit.designation)?.id || '',
      designation: userToEdit.designation || ''
    });
    setShowAddModal(true);
  };

  const setField = (field) => (value) => {
    setNewUser((prev) => ({ ...prev, [field]: value }));
    setFormErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (isSubmittingUser) return;

    const errors = {
      name: newUser.name.trim() ? '' : 'Full name is required.',
      designation: newUser.designation ? '' : 'Select a designation.',
      email: editingUser && isSameEmail(newUser.email, editingUser.email)
        ? ''
        : validateStaffEmail(newUser.email, users, editingUser?.id),
      password: editingUser ? '' : validatePassword(newUser.password)
    };
    if (Object.values(errors).some(Boolean)) {
      setFormErrors(errors);
      return;
    }

    setIsSubmittingUser(true);
    try {
      const { password, ...details } = newUser;
      const res = editingUser
        ? await updateManagementStaffUser(editingUser.id, details)
        : await createManagementStaffUser({ ...details, password });
      const saved = {
        name: res.user.name,
        email: res.user.email,
        designation: res.user.designation,
        roleId: res.user.roleId || '',
        status: res.user.status || 'Active'
      };
      if (editingUser) {
        setUsers((prev) => prev.map((u) => (u.id === editingUser.id ? { ...u, ...saved } : u)));
      } else {
        setUsers((prev) => [
          ...prev,
          {
            ...saved,
            id: res.user._id,
            userId: res.user.userId,
            createdDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          }
        ]);
      }
      showToast(editingUser ? 'User updated successfully' : 'Staff user created successfully', 'success');
      setShowAddModal(false);
      setEditingUser(null);
    } catch (err) {
      // The form stays open so the problem can be corrected
      const { field, message } = err?.response?.data || {};
      const shownField = ['name', 'designation', 'email', 'password'].includes(field) ? field : 'form';
      setFormErrors({ [shownField]: message || 'Unable to save the user. Please try again.' });
    } finally {
      setIsSubmittingUser(false);
    }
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
            {canManage
              ? 'Manage system users, roles, and administrative access.'
              : 'Your account. Super Admin manages staff accounts and access.'}
          </p>
        </div>
        <AdminHeaderActions />
      </div>

      {/* Toolbar Card (matching Template Management) */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[0.9vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col md:flex-row md:items-center justify-between gap-[0.8vw] shrink-0">
        {/* Active Users Heading */}
        <div className="flex items-center gap-[0.5vw]">
          <h2 className="text-[0.95vw] font-semibold text-slate-900">
            Active Users <span className="text-slate-400 font-normal">({activeCount})</span>
          </h2>
          {users.length > activeCount && (
            <span className="text-[0.76vw] text-slate-500">{users.length - activeCount} inactive</span>
          )}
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

          {canManage && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="flex items-center gap-[0.4vw] px-[0.95vw] py-[0.45vw] bg-[#F05338] hover:bg-[#d94127] text-white text-[0.76vw] font-medium rounded-[0.5vw] shadow-xs transition cursor-pointer shrink-0"
            >
              <Plus className="w-[0.85vw] h-[0.85vw]" />
              <span>Add Users</span>
            </button>
          )}
        </div>
      </div>

      {/* Standalone Users Table Card (matching Template Management) */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <table className="w-full table-fixed text-left border-collapse text-[0.76vw] shrink-0">
          <colgroup>
            <col className="w-[6%]" />
            <col className="w-[15%]" />
            <col className="w-[15%]" />
            <col className="w-[14%]" />
            <col className="w-[21%]" />
            <col className="w-[11%]" />
            <col className="w-[8%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead className="bg-slate-50">
            <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
              <th className="py-[0.7vw] px-[1vw] text-center">S.NO</th>
              <th className="py-[0.7vw] px-[1vw]">User ID</th>
              <th className="py-[0.7vw] px-[1vw]">Name</th>
              <th className="py-[0.7vw] px-[1vw]">Designation</th>
              <th className="py-[0.7vw] px-[1vw]">Email</th>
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
              <col className="w-[15%]" />
              <col className="w-[15%]" />
              <col className="w-[14%]" />
              <col className="w-[21%]" />
              <col className="w-[11%]" />
              <col className="w-[8%]" />
              <col className="w-[10%]" />
            </colgroup>
            <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
              {isLoadingUsers ? (
                <tr>
                  <td colSpan={8} className="py-[3vw] text-center text-slate-500">
                    <div className="inline-flex items-center gap-[0.5vw]">
                      <Loader2 className="w-[1.1vw] h-[1.1vw] animate-spin text-[#F05338]" />
                      <span>Loading users...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-[2.5vw] text-center text-slate-500">
                    {loadError || 'No users found.'}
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
                    {startIndex + idx + 1}
                  </td>

                  {/* User ID */}
                  <td className="py-[1.05vw] px-[1vw] text-slate-600 font-medium whitespace-nowrap truncate">
                    {u.userId ? (
                      u.userId
                    ) : (
                      <span className="text-amber-500 text-[0.7vw] bg-amber-50 px-[0.56vw] py-0.5 rounded">Unassigned</span>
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

                  {/* Created Date */}
                  <td className="py-[1.05vw] px-[1vw] text-slate-600 whitespace-nowrap">
                    {u.createdDate}
                  </td>

                  {/* Status Badge */}
                  <td className="py-[1.05vw] px-[1vw] text-center">
                    <span
                      className={`inline-block px-[0.8vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium ${
                        isActive(u) ? 'bg-[#ecfdf5] text-[#10b981]' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {isActive(u) ? 'Active' : 'Inactive'}
                    </span>
                  </td>

                  {/* Actions: Edit & Delete */}
                  <td className="py-[1.05vw] px-[1vw] text-center">
                    <div className="flex items-center justify-center gap-[0.45vw]">
                      {/* Edit */}
                      {(canManage || isOwnAccount(u)) && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(u)}
                          className="p-[0.2vw] rounded hover:bg-blue-50 text-blue-500 hover:text-blue-700 transition cursor-pointer"
                          title="Edit User"
                        >
                          <Edit2 className="w-[0.85vw] h-[0.85vw]" />
                        </button>
                      )}

                      {canControlAccount(u) && (
                        <button
                          type="button"
                          onClick={() => setUserToReset(u)}
                          className="p-[0.2vw] rounded hover:bg-amber-50 text-amber-500 hover:text-amber-700 transition cursor-pointer"
                          title="Reset Password"
                        >
                          <KeyRound className="w-[0.85vw] h-[0.85vw]" />
                        </button>
                      )}

                      {canControlAccount(u) && (
                        <button
                          type="button"
                          onClick={() => setUserToSwitch(u)}
                          className={`p-[0.2vw] rounded transition cursor-pointer ${
                            isActive(u)
                              ? 'hover:bg-slate-100 text-slate-500 hover:text-slate-700'
                              : 'hover:bg-emerald-50 text-emerald-500 hover:text-emerald-700'
                          }`}
                          title={isActive(u) ? 'Deactivate User' : 'Activate User'}
                        >
                          <Power className="w-[0.85vw] h-[0.85vw]" />
                        </button>
                      )}

                      {/* Delete (hidden for Super Admin) */}
                      {canManage && !isSuperAdminUser(u) && (
                        <button
                          type="button"
                          onClick={() => handleDelete(u)}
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
                  onChange={(e) => setField('name')(e.target.value)}
                  placeholder="e.g. John Doe"
                  className="w-full bg-[#f8fafc] border border-gray-200 text-[#1e293b] text-[0.82vw] rounded-[0.55vw] px-[1vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white transition"
                />
                {formErrors.name && <p className="text-[0.72vw] text-red-500 font-medium">{formErrors.name}</p>}
              </div>

              {/* 2. Select Designation */}
              <div className="space-y-[0.35vw]">
                <label className="block text-[#334155] font-semibold text-[0.8vw]">
                  Select Designation <span className="text-red-500">*</span> <span className="text-gray-400 font-normal">({availableRoles.length} available)</span>
                </label>
                {isSuperAdminUser(editingUser) || !canManage ? (
                  <p className="text-[0.82vw] text-[#1e293b] py-[0.35vw]">{newUser.designation || '-'}</p>
                ) : availableRoles.length > 0 ? (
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
                      setFormErrors((prev) => ({ ...prev, designation: '', form: '' }));
                    }}
                    width="100%"
                  />
                ) : (
                  <div className="p-[0.7vw] rounded-[0.55vw] bg-amber-50/70 border border-amber-200/60 text-amber-800 text-[0.75vw] flex items-center gap-[0.5vw]">
                    <ShieldAlert className="w-[0.9vw] h-[0.9vw] text-amber-600 shrink-0" />
                    <span>No roles created yet. You can create roles under <b>Role Access</b>.</span>
                  </div>
                )}
                {formErrors.designation && <p className="text-[0.72vw] text-red-500 font-medium">{formErrors.designation}</p>}
              </div>

              {/* 3. Email ID */}
              <StaffEmailField
                value={newUser.email}
                onChange={setField('email')}
                error={formErrors.email}
                users={users}
                isListLoaded={!isLoadingUsers && !loadError}
                editingUser={editingUser}
                disabled={!canManage}
              />

              {/* 4. Password: chosen here only for new accounts, then changed with Reset Password */}
              {!editingUser && (
                <PasswordField
                  label="Temporary Password"
                  value={newUser.password}
                  onChange={setField('password')}
                  error={formErrors.password}
                  hint={`${PASSWORD_HINT} They can change it later in Settings.`}
                />
              )}

              {formErrors.form && (
                <p role="alert" className="text-[0.75vw] text-red-600 font-medium">{formErrors.form}</p>
              )}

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

      {userToReset && (
        <ResetPasswordModal
          user={userToReset}
          onClose={() => setUserToReset(null)}
          onSaved={() => {
            showToast(`Temporary password set for ${userToReset.name}`, 'success');
            setUserToReset(null);
          }}
        />
      )}

      <AlertModal
        isOpen={Boolean(userToSwitch)}
        onClose={() => setUserToSwitch(null)}
        onConfirm={confirmStatusChange}
        type="warning"
        title={userToSwitch && isActive(userToSwitch) ? 'Deactivate User?' : 'Activate User?'}
        message={
          userToSwitch && isActive(userToSwitch)
            ? `${userToSwitch.name} will be signed out now and cannot sign in until activated again.`
            : `${userToSwitch?.name || 'This user'} will be able to sign in again.`
        }
        showCancel
        confirmText={userToSwitch && isActive(userToSwitch) ? 'Deactivate' : 'Activate'}
        cancelText="Cancel"
      />

      {/* Confirmation Dialog for Deleting User */}
      <AlertModal
        isOpen={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        onConfirm={confirmDelete}
        type="danger"
        title="Delete Staff User"
        message={`Are you sure you want to delete ${userToDelete?.name || 'this user'}? This action cannot be undone.`}
        showCancel
        confirmText="Delete"
        cancelText="Cancel"
      />
    </div>
  );
}
