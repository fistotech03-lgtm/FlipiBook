import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Folder, Plus, RotateCcw, MoreVertical, Edit2, Trash2, BookOpen, Layers } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import SettingsLink from './SettingsLink';
import { useDesignerTemplates } from '../context/DesignerTemplatesContext';
import { isDesignerOnlyUser } from '../store/slices/adminAuthSlice';
import { CustomScrollbar } from '@shared/ui';
import { AlertModal } from '@shared/ui';

/**
 * Left navigation sidebar for the Designer workspace (/designer/*).
 * Matches the Super Admin dark sidebar layout with Designer-specific routes.
 */
export default function DesignerSidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { adminUser, logout, showToast } = useAdmin();
  const {
    templates,
    folders,
    activeTemplateType,
    setActiveTemplateType,
    activeFolderId,
    setActiveFolderId,
    createFolder,
    renameFolder,
    deleteFolder,
  } = useDesignerTemplates();
  const hideBackToSuperAdmin = isDesignerOnlyUser(adminUser);

  const [isMyTemplatesOpen, setIsMyTemplatesOpen] = useState(true);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderInputName, setNewFolderInputName] = useState('');
  const [creatingFolderName, setCreatingFolderName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [tempName, setTempName] = useState('');
  const [folderMenuId, setFolderMenuId] = useState(null);
  const [folderToDelete, setFolderToDelete] = useState(null);
  const [isFolderLoading, setIsFolderLoading] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const typeFolders = useMemo(
    () => (folders || []).filter((f) => (f.templateType || 'book') === activeTemplateType),
    [folders, activeTemplateType]
  );

  const isNewFolderDuplicate = useMemo(() => {
    const trimmed = newFolderInputName.trim().toLowerCase();
    if (!trimmed) return false;
    if (['recent', 'all templates'].includes(trimmed)) return true;
    return typeFolders.some((f) => (f.name || '').trim().toLowerCase() === trimmed);
  }, [newFolderInputName, typeFolders]);

  const isEditFolderDuplicate = useMemo(() => {
    if (!editingId) return false;
    const trimmed = tempName.trim().toLowerCase();
    if (!trimmed) return false;
    const currentFolder = typeFolders.find((f) => f.id === editingId);
    if (currentFolder && (currentFolder.name || '').trim().toLowerCase() === trimmed) {
      return false;
    }
    if (['recent', 'all templates'].includes(trimmed)) return true;
    return typeFolders.some(
      (f) => f.id !== editingId && (f.name || '').trim().toLowerCase() === trimmed
    );
  }, [editingId, tempName, typeFolders]);

  const saveNewFolder = async () => {
    const trimmed = newFolderInputName.trim();
    if (!trimmed) {
      setIsCreatingFolder(false);
      setNewFolderInputName('');
      return;
    }
    if (isNewFolderDuplicate) return;
    setIsCreatingFolder(false);
    setNewFolderInputName('');
    setCreatingFolderName(trimmed);
    try {
      const created = await createFolder(trimmed, activeTemplateType);
      if (created?.id) selectFolder(created.id);
      showToast('Folder created successfully.', 'success');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to create folder.', 'error');
    } finally {
      setCreatingFolderName('');
    }
  };

  const startEditing = (folder) => {
    setFolderMenuId(null);
    setEditingId(folder.id);
    setTempName(folder.name);
  };

  const saveEdit = async () => {
    if (!editingId || !tempName.trim()) {
      setEditingId(null);
      setTempName('');
      return;
    }
    const folder = (folders || []).find((f) => f.id === editingId);
    const trimmed = tempName.trim();
    if (!folder || folder.name.trim() === trimmed) {
      setEditingId(null);
      setTempName('');
      return;
    }
    if (isEditFolderDuplicate) return;
    const targetId = folder.id;
    setEditingId(null);
    setTempName('');
    try {
      await renameFolder(targetId, trimmed);
      showToast('Folder renamed successfully.', 'success');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to rename folder.', 'error');
    }
  };

  useEffect(() => {
    const closeMenu = (e) => {
      if (!e.target.closest('[data-sidebar-folder-menu]')) {
        setFolderMenuId(null);
      }
    };
    document.addEventListener('mousedown', closeMenu);
    return () => document.removeEventListener('mousedown', closeMenu);
  }, []);

  const workspaceTemplates = (templates || []).filter((t) => {
    if (!t || t.status === 'Approved') return false;
    return (t.templateType || 'book') === activeTemplateType;
  });
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentCount = workspaceTemplates.filter((t) => {
    const ts = new Date(t.updatedAt || t.createdAt || 0).getTime();
    return ts >= sevenDaysAgo;
  }).length;
  const allCount = workspaceTemplates.length;
  const isMyTemplatesRoute =
    location.pathname === '/designer/my-templates' || /^\/designer\/my-templates\/\d+$/.test(location.pathname);

  const selectTemplateType = (nextType) => {
    setActiveTemplateType(nextType);
    setActiveFolderId(null);
    setIsMyTemplatesOpen(true);
    if (!isMyTemplatesRoute) {
      navigate('/designer/my-templates');
    }
  };

  const selectFolder = (nextId) => {
    setActiveFolderId(nextId);
    if (!isMyTemplatesRoute) {
      navigate('/designer/my-templates');
    }
  };

  const navLinkClass = ({ isActive }) =>
    `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
      isActive
        ? 'bg-[#2c3749] text-white font-medium shadow-xs'
        : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
    }`;

  return (
    <aside className="w-[18vw] bg-[#151c28] border-r border-[#1f293d] h-screen flex flex-col justify-between pt-[1.3vw] pb-[1.5vw] px-[1.2vw] select-none text-white flex-shrink-0">
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Brand Header */}
        <div className="flex items-center justify-center px-[0.85vw] pb-[1.2vw] border-b border-[#212a3b]">
          <img
            src="/Logo/logo.svg"
            alt="FlipiBook"
            className="w-[11.5vw] h-auto object-contain"
          />
        </div>

        {/* Navigation Items */}
        <nav className="mt-[1.4vw] space-y-[0.25vw]">
          {/* Dashboard */}
          <NavLink to="/designer/dashboard" className={navLinkClass}>
            <span>
              <svg
                className="w-[1.1vw] h-[1.1vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
            </span>
            <span>Dashboard</span>
          </NavLink>

          {/* My Templates Accordion Dropdown (matching Management dropdown) */}
          <div
            className={`rounded-[0.5vw] overflow-hidden transition-all duration-300 ${
              isMyTemplatesOpen
                ? 'ring-1 ring-[#283548] bg-[#1a2232]/60'
                : ''
            }`}
          >
            <div
              onClick={() => {
                setIsMyTemplatesOpen((prev) => !prev);
                if (!isMyTemplatesRoute) {
                  navigate('/designer/my-templates');
                }
              }}
              className={`w-full flex items-center justify-between px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
                isMyTemplatesRoute && !isMyTemplatesOpen
                  ? 'text-white font-medium bg-[#1e2738]'
                  : isMyTemplatesOpen
                  ? 'text-white font-medium hover:bg-[#1e2738]/70'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
              }`}
            >
              <div className="flex items-center gap-[0.75vw]">
                <span className="shrink-0">
                  <svg
                    className="w-[1.1vw] h-[1.1vw]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                    <polyline points="10 9 9 9 8 9" />
                  </svg>
                </span>
                <span>My Templates</span>
              </div>
              <svg
                className={`w-[0.9vw] h-[0.9vw] transition-transform duration-300 text-gray-300 ${isMyTemplatesOpen ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </div>

            <div
              className={`grid transition-all duration-300 ease-in-out ${
                isMyTemplatesOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div className="px-[0.35vw] pb-[0.35vw] pt-[0.15vw] space-y-[0.2vw]">
                  <button
                    type="button"
                    onClick={() => selectTemplateType('book')}
                    className={`w-full flex items-center gap-[0.7vw] px-[0.75vw] py-[0.48vw] rounded-[0.45vw] text-[0.82vw] transition-all cursor-pointer select-none ${
                      isMyTemplatesRoute && activeTemplateType === 'book'
                        ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                        : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                    }`}
                  >
                    <BookOpen className="w-[1vw] h-[1vw] shrink-0" strokeWidth={1.8} />
                    <span>Book Template</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectTemplateType('popup')}
                    className={`w-full flex items-center gap-[0.7vw] px-[0.75vw] py-[0.48vw] rounded-[0.45vw] text-[0.82vw] transition-all cursor-pointer select-none ${
                      isMyTemplatesRoute && activeTemplateType === 'popup'
                        ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                        : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                    }`}
                  >
                    <Layers className="w-[1vw] h-[1vw] shrink-0" strokeWidth={1.8} />
                    <span>Pop-up Template</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Approved Templates */}
          <NavLink to="/designer/approved-templates" className={navLinkClass}>
            <span>
              <svg
                className="w-[1.1vw] h-[1.1vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            </span>
            <span>Approved Templates</span>
          </NavLink>
        </nav>

        {/* Your Folders Section (matching Frontend FlipbooksSidebar) */}
        <div className="mt-[1.4vw] pt-[1.2vw] border-t border-[#212a3b] flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between mb-[0.75vw] flex-none px-[0.2vw]">
            <span className="text-[0.95vw] font-bold text-white">Your Folders</span>
            <button
              type="button"
              onClick={() => {
                setIsCreatingFolder(true);
                setNewFolderInputName('');
              }}
              className="flex items-center gap-[0.25vw] px-[0.6vw] py-[0.2vw] rounded-[0.4vw] bg-[#222d3d] hover:bg-[#2b394d] text-gray-300 hover:text-white text-[0.75vw] font-medium border border-[#2f3d52] transition-colors cursor-pointer"
            >
              <Plus size="0.85vw" /> Add
            </button>
          </div>

          <CustomScrollbar
            direction="vertical"
            color="#2c3749"
            hoverColor="#3e4e66"
            width="0.3vw"
            className="flex-1 min-h-0 pr-[0.25vw]"
          >
            <div className="space-y-[0.25vw]">
              {/* Recent */}
              <div
                onClick={() => selectFolder('recent')}
                className={`w-full flex items-center justify-between px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
                  isMyTemplatesRoute && activeFolderId === 'recent'
                    ? 'bg-[#2c3749] text-white font-medium'
                    : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`}
              >
                <div className="flex items-center gap-[0.75vw]">
                  <RotateCcw size="1.1vw" className={`shrink-0 ${isMyTemplatesRoute && activeFolderId === 'recent' ? 'text-white' : 'text-gray-300'}`} />
                  <span>Recent</span>
                </div>
                <span className={`text-[0.8vw] ${isMyTemplatesRoute && activeFolderId === 'recent' ? 'text-white font-medium' : 'text-gray-400'}`}>
                  {recentCount}
                </span>
              </div>

              {/* All Templates */}
              <div
                onClick={() => selectFolder(null)}
                className={`w-full flex items-center justify-between px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
                  isMyTemplatesRoute && activeFolderId === null
                    ? 'bg-[#2c3749] text-white font-medium'
                    : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`}
              >
                <div className="flex items-center gap-[0.75vw]">
                  <Folder size="1.15vw" className={`shrink-0 fill-current ${isMyTemplatesRoute && activeFolderId === null ? 'text-white' : 'text-gray-300'}`} />
                  <span>All Templates</span>
                </div>
                <span className={`text-[0.8vw] ${isMyTemplatesRoute && activeFolderId === null ? 'text-white font-medium' : 'text-gray-400'}`}>
                  {allCount}
                </span>
              </div>

              {/* Custom Folders */}
              {typeFolders.map((folder) => {
                const count = workspaceTemplates.filter((t) => t.folderId === folder.id).length;
                const isSelected = isMyTemplatesRoute && activeFolderId === folder.id;
                const isEditing = editingId === folder.id;
                const isDefault =
                  Boolean(folder.isDefault) ||
                  ['my flipbooks', 'my flipbook', 'default'].includes(
                    (folder.name || '').trim().toLowerCase()
                  );

                if (isEditing) {
                  return (
                    <div
                      key={folder.id}
                      style={{ border: isEditFolderDuplicate ? '1.5px solid #ef4444' : '1.5px solid #ffffff' }}
                      className="w-full px-[0.85vw] py-[0.55vw] rounded-[0.5vw] bg-[#1c2636] shadow-sm flex flex-col"
                    >
                      <input
                        autoFocus
                        type="text"
                        value={tempName}
                        onChange={(e) => setTempName(e.target.value)}
                        onBlur={() => {
                          if (isEditFolderDuplicate) {
                            setEditingId(null);
                            setTempName('');
                          } else {
                            saveEdit();
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!isEditFolderDuplicate) saveEdit();
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                            setTempName('');
                          }
                        }}
                        className="w-full text-[0.875vw] font-medium text-white bg-transparent focus:outline-none"
                      />
                      {isEditFolderDuplicate && (
                        <p className="text-[#ef4444] text-[0.65vw] font-medium mt-[0.2vw] px-[0.1vw]">
                          This folder name already exists
                        </p>
                      )}
                    </div>
                  );
                }

                return (
                  <div key={folder.id} className="relative group" data-sidebar-folder-menu>
                    <div
                      onClick={() => selectFolder(folder.id)}
                      className={`w-full flex items-center justify-between px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
                        isSelected
                          ? 'bg-[#2c3749] text-white font-medium'
                          : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-[0.75vw] min-w-0">
                        <Folder size="1.15vw" className="shrink-0 text-[#f59e0b] fill-[#f59e0b]" />
                        <span className="truncate">{folder.name}</span>
                      </div>
                      <div className="flex items-center shrink-0">
                        <span
                          className={`text-[0.8vw] ${
                            folderMenuId === folder.id ? 'hidden' : 'group-hover:hidden'
                          } ${isSelected ? 'text-white font-medium' : 'text-gray-400'}`}
                        >
                          {count}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFolderMenuId((prev) => (prev === folder.id ? null : folder.id));
                          }}
                          className={`${
                            folderMenuId === folder.id ? 'inline-flex' : 'hidden group-hover:inline-flex'
                          } items-center justify-center p-[0.12vw] rounded hover:bg-white/10 text-gray-300 hover:text-white transition cursor-pointer`}
                          aria-label="Folder options"
                        >
                          <MoreVertical size="0.85vw" />
                        </button>
                      </div>
                    </div>

                    {folderMenuId === folder.id && (
                      <div className="absolute right-0 top-full mt-[0.25vw] w-[8.5vw] bg-[#1e2738] border border-[#2f3d52] rounded-[0.45vw] shadow-xl py-[0.25vw] px-[0.2vw] z-50 text-[0.76vw]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditing(folder);
                          }}
                          className="w-full flex items-center gap-[0.45vw] px-[0.65vw] py-[0.38vw] rounded-[0.35vw] text-gray-200 hover:bg-[#2c3749] cursor-pointer"
                        >
                          <Edit2 size="0.8vw" />
                          <span>Rename</span>
                        </button>
                        {!isDefault && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFolderMenuId(null);
                              setFolderToDelete(folder);
                            }}
                            className="w-full flex items-center gap-[0.45vw] px-[0.65vw] py-[0.38vw] rounded-[0.35vw] text-red-400 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 size="0.8vw" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Inline New Folder Input */}
              {isCreatingFolder && (
                <div
                  style={{ border: isNewFolderDuplicate ? '1.5px solid #ef4444' : '1.5px solid #ffffff' }}
                  className="w-full px-[0.85vw] py-[0.55vw] rounded-[0.5vw] bg-[#1c2636] shadow-sm flex flex-col"
                >
                  <input
                    autoFocus
                    type="text"
                    placeholder="Folder Name..."
                    value={newFolderInputName}
                    onChange={(e) => setNewFolderInputName(e.target.value)}
                    onBlur={() => {
                      if (isNewFolderDuplicate) {
                        setIsCreatingFolder(false);
                        setNewFolderInputName('');
                      } else {
                        saveNewFolder();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!isNewFolderDuplicate) saveNewFolder();
                      } else if (e.key === 'Escape') {
                        setIsCreatingFolder(false);
                        setNewFolderInputName('');
                      }
                    }}
                    className="w-full text-[0.875vw] font-medium text-white bg-transparent focus:outline-none placeholder-gray-500"
                  />
                  {isNewFolderDuplicate && (
                    <p className="text-[#ef4444] text-[0.65vw] font-medium mt-[0.2vw] px-[0.1vw]">
                      This folder name already exists
                    </p>
                  )}
                </div>
              )}

              {/* Creating Folder Loading Row */}
              {creatingFolderName && (
                <div
                  style={{ border: '1.5px solid #ffffff' }}
                  className="w-full flex items-center justify-between gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] bg-[#1c2636] text-white text-[0.875vw] font-medium shadow-sm"
                >
                  <div className="flex items-center gap-[0.75vw] min-w-0 flex-1">
                    <Folder size="1.15vw" className="text-[#f59e0b] fill-[#f59e0b] shrink-0" />
                    <span className="truncate">{creatingFolderName}</span>
                  </div>
                  <div className="w-[1.1vw] h-[1.1vw] border-[2px] border-white border-t-transparent rounded-full animate-spin shrink-0" />
                </div>
              )}
            </div>
          </CustomScrollbar>
        </div>

      {/* Delete Folder Confirmation */}
      <AlertModal
        isOpen={Boolean(folderToDelete)}
        onClose={() => {
          if (!isFolderLoading) setFolderToDelete(null);
        }}
        onConfirm={async () => {
          if (!folderToDelete || isFolderLoading) return;
          try {
            setIsFolderLoading(true);
            await deleteFolder(folderToDelete.id);
            if (activeFolderId === folderToDelete.id) setActiveFolderId(null);
            showToast('Folder deleted.', 'success');
          } catch (err) {
            showToast(err?.response?.data?.message || 'Failed to delete folder.', 'error');
          } finally {
            setIsFolderLoading(false);
            setFolderToDelete(null);
          }
        }}
        type="danger"
        title="Delete Folder"
        message={`Delete folder "${folderToDelete?.name || ''}"? All templates inside will also be permanently deleted.`}
        showCancel
        confirmText="Delete"
        cancelText="Cancel"
        isLoading={isFolderLoading}
      />
      </div>

      {/* Back to Super Admin (above divider) */}
      {!hideBackToSuperAdmin && (
        <div className="pt-[0.5vw] pb-[0.5vw]">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="w-full flex items-center gap-[0.85vw] px-[0.95vw] py-[0.65vw] rounded-[0.55vw] text-[0.83vw] font-medium text-[#9ca3af] hover:text-white hover:bg-[#1e2636] transition cursor-pointer"
          >
            <svg
              className="w-[1.05vw] h-[1.05vw]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>Back to Super Admin</span>
          </button>
        </div>
      )}

      {/* Bottom Actions */}
      <div className="pt-[1vw] border-t border-[#212a3b] space-y-[0.3vw]">
        <SettingsLink to="/designer/settings" />

        <button
          type="button"
          onClick={() => setShowLogoutConfirm(true)}
          className="w-full flex items-center gap-[0.85vw] px-[0.95vw] py-[0.65vw] rounded-[0.55vw] text-[0.83vw] font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 transition cursor-pointer"
        >
          <svg
            className="w-[1.05vw] h-[1.05vw]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          <span>Sign Out</span>
        </button>
      </div>

      {/* Sign Out Confirmation */}
      <AlertModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={() => {
          setShowLogoutConfirm(false);
          logout();
          navigate('/login');
        }}
        type="danger"
        title="Sign Out"
        message="Are you sure you want to log out?"
        showCancel
        confirmText="Sign Out"
        cancelText="Cancel"
      />
    </aside>
  );
}
