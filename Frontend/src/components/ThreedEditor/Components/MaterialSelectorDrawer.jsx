import React, { useRef, useState, useMemo, useEffect, useCallback } from "react";
import { Icon } from "@iconify/react";
import { X, Search, Layers } from "lucide-react";
import axios from "axios";
import { textureData, fetchMaterials } from "../../../data/textureData";
import { resolveUploadsPath } from "../../../utils/assets/assetUtils";
import AddMaterial from "./AddMaterial";
import AlertModal from "../../../components/AlertModal";
import { useAuth } from "../../../context/AuthContext";
import { useEntitlements } from "../../../store/hooks";
import { get3dPlanAccess } from "../../../utils/threedEntitlements";

export default function MaterialSelectorDrawer({
  isOpen = false,
  onClose,
  onSelectTexture,
  selectedTextureId,
  onSelectColor,
  selectedColor,
  onOpenAddMaterial,
  refreshTrigger
}) {
  const [activeTab, setActiveTab] = useState("predefined"); // "predefined" | "uploaded"
  const { user } = useAuth();
  const entitlements = useEntitlements();
  const plan3d = useMemo(() => get3dPlanAccess(entitlements), [entitlements]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadedTextures, setUploadedTextures] = useState([]);
  const [presetMaterialsList, setPresetMaterialsList] = useState(() => [...textureData]);
  const [fetchedCategories, setFetchedCategories] = useState([]);
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [activeFolderMenuId, setActiveFolderMenuId] = useState(null);
  const [deletingFolder, setDeletingFolder] = useState(null);
  const [isDeletingFolder, setIsDeletingFolder] = useState(false);
  const [showInternalAddMaterial, setShowInternalAddMaterial] = useState(false);

  // High-performance direct DOM dragging refs
  const modalRef = useRef(null);
  const isDraggingRef = useRef(false);
  const posRef = useRef({ x: 0, y: 0 });
  const startMouseRef = useRef({ x: 0, y: 0 });
  const startPosRef = useRef({ x: 0, y: 0 });
  const rAFRef = useRef(null);

  // Dynamic Categories from Backend Preset Materials
  const predefinedCategoryList = useMemo(() => {
    const catsSet = new Set();
    presetMaterialsList.forEach((m) => {
      if (m && m.category && m.category !== "All" && m.id !== "none") {
        // Clean and format category title
        const trimmed = String(m.category).trim();
        if (trimmed) {
          catsSet.add(trimmed);
        }
      }
    });

    const dynamicCats = Array.from(catsSet).sort((a, b) => a.localeCompare(b));
    return ["All", ...dynamicCats, "X-Ray"];
  }, [presetMaterialsList]);

  const loadPresetMaterials = useCallback((force = false) => {
    fetchMaterials({ force }).then((loaded) => {
      if (Array.isArray(loaded) && loaded.length > 0) {
        setPresetMaterialsList([...loaded]);
      }
    });
  }, []);

  useEffect(() => {
    loadPresetMaterials(true);
  }, [loadPresetMaterials]);

  useEffect(() => {
    if (isOpen) {
      loadPresetMaterials(true);
    }
  }, [isOpen, loadPresetMaterials]);

  useEffect(() => {
    const handleLiveSync = (e) => {
      const r = e?.detail?.resource;
      if (r === 'assets3d' || r === 'focus') {
        loadPresetMaterials(true);
      }
    };
    window.addEventListener('flipibook:sync', handleLiveSync);
    return () => window.removeEventListener('flipibook:sync', handleLiveSync);
  }, [loadPresetMaterials]);

  // Set default category when activeTab changes
  useEffect(() => {
    if (activeTab === "predefined") {
      setSelectedCategory("All");
    } else {
      if (fetchedCategories.length > 0) {
        setSelectedCategory(fetchedCategories[0].name);
      } else {
        setSelectedCategory("");
      }
    }
  }, [activeTab, fetchedCategories]);

  // Smooth Hardware-Accelerated Dragging
  const handleMouseDownHeader = (e) => {
    if (e.target.closest('button') || e.target.closest('input')) return;
    
    isDraggingRef.current = true;
    startMouseRef.current = { x: e.clientX, y: e.clientY };
    startPosRef.current = { x: posRef.current.x, y: posRef.current.y };
    
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingRef.current) return;

      const deltaX = e.clientX - startMouseRef.current.x;
      const deltaY = e.clientY - startMouseRef.current.y;
      
      posRef.current = {
        x: startPosRef.current.x + deltaX,
        y: startPosRef.current.y + deltaY
      };

      if (rAFRef.current) cancelAnimationFrame(rAFRef.current);
      
      rAFRef.current = requestAnimationFrame(() => {
        if (modalRef.current) {
          modalRef.current.style.transform = `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`;
        }
      });
    };

    const handleMouseUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
      }
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("mouseup", handleMouseUp);

    const handleClickOutsideFolderMenu = (e) => {
      if (!e.target.closest('.folder-menu-container') && !e.target.closest('.folder-menu-btn')) {
        setActiveFolderMenuId(null);
      }
    };
    window.addEventListener("mousedown", handleClickOutsideFolderMenu);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("mousedown", handleClickOutsideFolderMenu);
      if (rAFRef.current) cancelAnimationFrame(rAFRef.current);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, []);

  const getUserEmail = useCallback(() => {
    return user?.emailId || user?.email || null;
  }, [user]);

  // Fetch uploaded textures
  const fetchUploadedTextures = useCallback(async () => {
    const email = getUserEmail();
    if (!email) return;

    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      const response = await axios.get(`${backendUrl}/api/textures/get?email=${email}`);
      if (response.data.textures) {
        const mapped = response.data.textures.map(t => {
          const firstAvailableMap = t.maps ? Object.values(t.maps).find(url => Boolean(url)) : null;
          const previewUrl = t.maps?.preview || t.maps?.base || firstAvailableMap;
          const catName = typeof t.materialCategory === 'object' && t.materialCategory?.name 
            ? t.materialCategory.name 
            : (t.materialCategory || "General");
          const catId = typeof t.materialCategory === 'object' && t.materialCategory?._id
            ? String(t.materialCategory._id)
            : (typeof t.materialCategory === 'string' ? t.materialCategory : null);

          return {
            id: t._id,
            name: t.materialName,
            category: catName,
            categoryId: catId,
            thumb: previewUrl,
            preview: previewUrl,
            maps: t.maps || {},
            isUploaded: true
          };
        });
        setUploadedTextures(mapped);
      }
    } catch (error) {
      console.error("Error fetching uploaded textures:", error);
    }
  }, [getUserEmail]);

  // Fetch user categories / folders
  const fetchCategories = useCallback(async () => {
    const email = getUserEmail();
    if (!email) return;

    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      const response = await axios.get(`${backendUrl}/api/textures/categories/get?email=${email}`);
      if (response.data.categories) {
        setFetchedCategories(response.data.categories);
        if (response.data.categories.length > 0 && activeTab === "uploaded") {
          setSelectedCategory(prev => {
            const exists = response.data.categories.some(c => c.name.toLowerCase() === prev.toLowerCase());
            return exists ? prev : response.data.categories[0].name;
          });
        }
      }
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  }, [activeTab, getUserEmail]);

  useEffect(() => {
    if (isOpen) {
      fetchUploadedTextures();
      fetchCategories();
    }
  }, [isOpen, fetchUploadedTextures, fetchCategories, refreshTrigger]);

  // Handle Add Folder creation
  const handleCreateFolder = async (e) => {
    e?.preventDefault();
    const folderName = newFolderName.trim();
    if (!folderName) {
      setIsAddingFolder(false);
      return;
    }

    const email = getUserEmail();
    if (!email) return;

    try {
      setIsCreatingFolder(true);
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      await axios.post(`${backendUrl}/api/textures/categories/add`, {
        name: folderName,
        userEmail: email
      });
      setNewFolderName("");
      setIsAddingFolder(false);
      await fetchCategories();
      setSelectedCategory(folderName);
    } catch (err) {
      console.error("Error creating folder:", err);
      setFetchedCategories(prev => [...prev, { name: folderName, _id: 'local_' + Date.now() }]);
      setSelectedCategory(folderName);
      setNewFolderName("");
      setIsAddingFolder(false);
    } finally {
      setIsCreatingFolder(false);
    }
  };

  // Handle Rename Folder
  const handleRenameFolder = async (folderId, newName) => {
    const cleanName = (newName || "").trim();
    if (!cleanName || !folderId) {
      setEditingFolderId(null);
      setEditingFolderName("");
      return;
    }

    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      await axios.put(`${backendUrl}/api/textures/categories/rename/${folderId}`, {
        name: cleanName
      });
      setEditingFolderId(null);
      setEditingFolderName("");
      await fetchCategories();
      await fetchUploadedTextures();
      setSelectedCategory(cleanName);
    } catch (err) {
      console.error("Error renaming folder:", err);
      setEditingFolderId(null);
    }
  };

  // Handle Delete Folder
  const handleDeleteFolder = async () => {
    if (!deletingFolder) return;
    setIsDeletingFolder(true);
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      await axios.delete(`${backendUrl}/api/textures/categories/delete/${deletingFolder._id}`);
      setDeletingFolder(null);
      await fetchCategories();
      await fetchUploadedTextures();
      setSelectedCategory(prev => {
        const remaining = fetchedCategories.filter(c => c._id !== deletingFolder._id);
        return remaining.length > 0 ? remaining[0].name : "";
      });
    } catch (err) {
      console.error("Error deleting folder:", err);
    } finally {
      setIsDeletingFolder(false);
    }
  };

  // Uploaded category folder list (only real backend categories)
  const uploadedCategoryList = useMemo(() => {
    return fetchedCategories.map(c => c.name);
  }, [fetchedCategories]);

  // Map category aliases to textureData categories
  const categoryAliasMap = useMemo(() => ({
    "metal": ["metal", "metallic", "iron", "copper", "bronze", "silver", "gold", "steel"],
    "rock": ["rock", "stone", "concrete", "marble", "granite"],
    "floor": ["floor", "tiles", "brick", "paving", "ground"],
    "wall": ["wall", "plaster", "concrete", "paint"],
    "glass": ["glass", "transparent", "crystal"],
    "plastic": ["plastic", "synthetic", "pvc", "acrylic"],
    "wood": ["wood", "bark", "plank", "timber"],
    "cloth": ["cloth", "fabric", "textile", "cotton", "linen", "leather"],
    "rubber": ["rubber", "tire", "latex", "silicone"],
    "paper": ["paper", "cardboard"],
    "fiber": ["fiber", "carbon", "cloth", "fabric"],
    "skin": ["skin", "organic", "flesh", "leather"],
    "x-ray": ["xray", "x-ray", "transparent", "glass"]
  }), []);

  // Dedicated X-Ray Material Preset Definition
  const xrayMaterialPreset = useMemo(() => ({
    id: "mat_xray_preset",
    name: "X-Ray",
    category: "X-Ray",
    isXray: true,
    isPredefinedPreset: true,
    presetType: "xray",
    color: "#5ec4e0",
    emissiveColor: "#3a8fb0",
    emissiveIntensity: 100,
    roughness: 42,
    metallic: 0,
    alpha: 42,
    transparent: true,
    preview: null,
    maps: {}
  }), []);

  // Material list builder
  const activeMaterialsList = useMemo(() => {
    if (activeTab === "predefined") {
      const lowerCat = selectedCategory.toLowerCase();

      // Dedicated X-Ray Category -> Return ONLY the single X-Ray material
      if (lowerCat === "x-ray" || lowerCat === "xray") {
        return [xrayMaterialPreset];
      }

      // "All" Category -> Return all preset materials + X-Ray preset
      if (lowerCat === "all") {
        const nonNoneTextures = presetMaterialsList.filter(t => t.id !== "none");
        return [...nonNoneTextures, xrayMaterialPreset];
      }

      const matchingAliases = categoryAliasMap[lowerCat] || [lowerCat];
      
      let found = presetMaterialsList.filter(t => {
        if (t.id === "none") return false;
        const itemCat = (t.category || "").toLowerCase();
        const itemName = (t.name || "").toLowerCase();
        return itemCat === lowerCat || matchingAliases.some(alias => itemCat.includes(alias) || itemName.includes(alias));
      });

      return found;
    } else {
      const selectedCatObj = fetchedCategories.find(c => (c.name || "").toLowerCase() === selectedCategory.toLowerCase());
      const selectedCatId = selectedCatObj ? String(selectedCatObj._id) : null;

      const userList = uploadedTextures.filter(t => {
        const tCat = (t.category || "").toLowerCase();
        const matchesName = tCat === selectedCategory.toLowerCase();
        const matchesId = selectedCatId && (t.categoryId === selectedCatId || t.category === selectedCatId);
        // Also check if t.category matches any category ID in fetchedCategories whose name is selectedCategory
        const matchedByNameFromId = fetchedCategories.some(c => 
          (c.name || "").toLowerCase() === selectedCategory.toLowerCase() && 
          (String(c._id) === String(t.category) || String(c._id) === String(t.categoryId))
        );
        return matchesName || matchesId || matchedByNameFromId;
      });
      return userList;
    }
  }, [activeTab, selectedCategory, uploadedTextures, categoryAliasMap, xrayMaterialPreset, presetMaterialsList, fetchedCategories]);

  // Filtered by Search Query
  const displayedMaterials = useMemo(() => {
    if (!searchQuery.trim()) return activeMaterialsList;
    const q = searchQuery.toLowerCase();
    return activeMaterialsList.filter(m => (m.name || "").toLowerCase().includes(q));
  }, [activeMaterialsList, searchQuery]);

  // Sphere preview styling generator
  const getSphereGradient = (name = "", presetType = "") => {
    const n = (name + " " + presetType).toLowerCase();
    if (n.includes("x-ray") || n.includes("xray")) {
      return "radial-gradient(circle at 35% 30%, #e0f7fa 0%, #00e5ff 40%, #0052cc 80%, #001033 100%)";
    }
    if (n.includes("sliver") || n.includes("silver") || n.includes("chrome") || n.includes("platinum")) {
      return "radial-gradient(circle at 30% 28%, #ffffff 0%, #d4d4d8 25%, #71717a 65%, #18181b 100%)";
    }
    if (n.includes("iron") || n.includes("steel") || n.includes("titanium") || n.includes("black")) {
      return "radial-gradient(circle at 32% 30%, #71717a 0%, #3f3f46 35%, #18181b 75%, #09090b 100%)";
    }
    if (n.includes("copper") || n.includes("amber") || n.includes("orange")) {
      return "radial-gradient(circle at 30% 28%, #fca5a5 0%, #991b1b 30%, #450a0a 75%, #1c0505 100%)";
    }
    if (n.includes("bronze") || n.includes("brass") || n.includes("gold")) {
      return "radial-gradient(circle at 30% 28%, #d97706 0%, #78350f 35%, #451a03 75%, #1e0b02 100%)";
    }
    return "radial-gradient(circle at 30% 28%, #e4e4e7 0%, #71717a 40%, #27272a 80%, #09090b 100%)";
  };

  const handleDragStart = (e, item) => {
    if (plan3d.isLoaded && !plan3d.canCustomizeMaterial) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData("application/json", JSON.stringify(item));
    e.dataTransfer.effectAllowed = "copy";
  };

  if (!isOpen) return null;

  return (
    <>
      <div 
        ref={modalRef}
        className="absolute w-[28.5vw] min-w-[420px] h-[62vh] max-h-[600px] bg-white rounded-[0.75vw] shadow-[0_12px_45px_rgba(0,0,0,0.14)] border border-gray-300 z-50 flex flex-col overflow-hidden font-sans select-none will-change-transform animate-in fade-in zoom-in-95 duration-150"
        style={{ 
          right: "max(23vw, 310px)",
          top: "5.5vw",
          transform: `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`
        }}
      >
        {/* 3vh Full-Width Sleek Gray Drag Bar (matches AddElementsModal) */}
        <div
          onMouseDown={handleMouseDownHeader}
          className="w-full h-[3vh] min-h-[22px] bg-gradient-to-r from-[#E5E7EB] via-[#F3F4F6] to-[#E5E7EB] border-b border-gray-200/80 rounded-t-[0.75vw] flex items-center justify-center cursor-grab active:cursor-grabbing select-none shadow-xs transition-colors hover:brightness-95 flex-shrink-0"
          title="Drag to move panel"
        >
          <div className="w-[3.5vw] min-w-[36px] h-[0.45vh] min-h-[3px] rounded-full bg-gray-400/80 shadow-xs pointer-events-none" />
        </div>

        {/* Top Header Area (Draggable) */}
        <div 
          onMouseDown={handleMouseDownHeader}
          className="px-[1.2vw] pt-[0.8vh] pb-[0.55vh] cursor-grab active:cursor-grabbing select-none bg-white shrink-0"
        >
          <div className="flex items-start justify-between">
            <div className="pointer-events-none">
              <div className="flex items-center gap-[0.45vw]">
                <Layers className="w-[1.15vw] h-[1.15vw] text-gray-900" strokeWidth={2} />
                <h2 className="text-[1.12vw] font-bold text-gray-900 leading-tight">
                  Materials
                </h2>
              </div>
              <p className="text-[0.7vw] text-gray-400 mt-[0.2vh]">
                Drag and Drop Material to your Model
              </p>
            </div>
            <button
              onClick={onClose}
              onMouseDown={(e) => e.stopPropagation()}
              className="w-[1.7vw] h-[1.7vw] rounded-[0.45vw] flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer mt-[-0.15vh] pointer-events-auto"
              aria-label="Close"
              title="Close"
            >
              <X size="1.1vw" />
            </button>
          </div>
        </div>

        {/* Tabs: Predefined Materials | Uploaded Materials */}
        <div className="px-[1.2vw] border-b border-gray-100 shrink-0">
          <div className="flex items-center">
            <button
              onClick={() => setActiveTab("predefined")}
              className={`relative flex-1 py-[0.5vw] text-center text-[0.82vw] font-medium transition-colors cursor-pointer inline-flex items-center justify-center gap-[0.3vw] ${
                activeTab === "predefined"
                  ? "text-[#ea543a] font-semibold"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              <span>Predefined Materials</span>
              {plan3d.isLoaded && !plan3d.canCustomizeMaterial && (
                <Icon icon="solar:crown-bold" className="w-[0.85vw] h-[0.85vw] text-[#F59E0B] shrink-0" />
              )}
              {activeTab === "predefined" && (
                <span className="absolute bottom-0 left-0 right-0 h-[0.14vw] bg-[#ea543a] rounded-t-full" />
              )}
            </button>

            <button
              onClick={() => {
                if (!plan3d.canUploadCustomTexture) {
                  window.dispatchEvent(new CustomEvent('entitlement-upgrade-prompt', {
                    detail: {
                      featureLabel: 'Custom Texture Upload',
                      requiredPlan: 'Gold',
                      message: `Custom texture uploads are included on Gold and Diamond plans (current plan: ${plan3d.planName}).`
                    }
                  }));
                  return;
                }
                setActiveTab("uploaded");
              }}
              className={`relative flex-1 py-[0.5vw] text-center text-[0.82vw] font-medium transition-colors cursor-pointer inline-flex items-center justify-center gap-[0.3vw] ${
                activeTab === "uploaded"
                  ? "text-[#ea543a] font-semibold"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              <span>Uploaded Materials</span>
              {!plan3d.canUploadCustomTexture && (
                <Icon icon="solar:crown-bold" className="w-[0.85vw] h-[0.85vw] text-[#F59E0B] shrink-0" />
              )}
              {activeTab === "uploaded" && (
                <span className="absolute bottom-0 left-0 right-0 h-[0.14vw] bg-[#ea543a] rounded-t-full" />
              )}
            </button>
          </div>
        </div>

        {/* Search Bar (matches AddElementsModal) */}
        <div className="px-[1.2vw] pt-[0.75vh] pb-[0.7vh] shrink-0">
          <div className="relative flex items-center">
            <Search size="1vw" className="absolute left-[0.75vw] text-gray-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search Material..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-[2.4vw] pr-[0.8vw] py-[0.72vh] text-[0.82vw] bg-[#F4F5F6] rounded-[0.45vw] border border-transparent hover:border-gray-200 focus:border-gray-400 focus:bg-white outline-none transition-all text-gray-800 placeholder-gray-400 cursor-text"
            />
          </div>
        </div>

        {/* Main Content Area: Left Sidebar (Categories) + Right Grid (Materials) */}
        <div 
          className="flex-1 min-h-0 flex overflow-hidden border-t border-gray-100"
          onWheel={(e) => e.stopPropagation()}
        >
          {/* Left Vertical Categories Column */}
          <div 
            className="w-[8.8vw] min-w-[120px] max-w-[145px] h-full overflow-y-auto overflow-x-hidden overscroll-contain border-r border-gray-200/80 py-[0.5vh] flex flex-col shrink-0 bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden hover:[scrollbar-width:thin] hover:[&::-webkit-scrollbar]:block custom-scrollbar"
            onWheel={(e) => e.stopPropagation()}
          >
            {activeTab === "uploaded" && (
              <div className="flex items-center justify-between px-[0.65vw] pt-[0.2vw] pb-[0.45vw] shrink-0">
                <span className="text-[0.76vw] font-bold text-gray-800 tracking-tight">
                  Folders
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingFolder(true)}
                  className="flex items-center gap-[0.18vw] px-[0.45vw] py-[0.16vw] rounded-[0.38vw] bg-gray-100 hover:bg-[#fff1ed] text-gray-700 hover:text-[#ea543a] text-[0.68vw] font-semibold border border-gray-200 hover:border-[#ea543a]/40 transition-colors cursor-pointer"
                  title="Add Folder"
                >
                  <Icon icon="ic:round-plus" className="w-[0.78vw] h-[0.78vw]" />
                  <span>Add</span>
                </button>
              </div>
            )}

            <div className="flex flex-col gap-[0.25vh] flex-1">
              {activeTab === "predefined" ? (
                predefinedCategoryList.map((catName) => {
                  const isSelected = selectedCategory.toLowerCase() === catName.toLowerCase();
                  return (
                    <div key={catName} className="relative px-[0.3vw]">
                      <button
                        onClick={() => setSelectedCategory(catName)}
                        className={`relative w-full text-left px-[0.65vw] py-[0.45vw] rounded-[0.45vw] text-[0.78vw] transition-colors cursor-pointer truncate ${
                          isSelected
                            ? "bg-red-50/70 text-[#ea543a] font-semibold"
                            : "text-gray-600 hover:text-gray-900 hover:bg-gray-50 font-medium"
                        }`}
                      >
                        {isSelected && (
                          <div className="absolute left-0 top-[18%] bottom-[18%] w-[3px] bg-[#ea543a] rounded-r-full" />
                        )}
                        {catName}
                      </button>
                    </div>
                  );
                })
              ) : (
                fetchedCategories.map((cat) => {
                  const isSelected = selectedCategory.toLowerCase() === cat.name.toLowerCase();
                  const isEditing = editingFolderId === cat._id;
                  const isMenuOpen = activeFolderMenuId === cat._id;

                  return (
                    <div key={cat._id || cat.name} className="relative px-[0.45vw] group/folder">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenameFolder(cat._id, editingFolderName);
                          }}
                          className="flex items-center gap-[0.15vw] py-[0.2vw]"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingFolderName}
                            onChange={(e) => setEditingFolderName(e.target.value)}
                            className="w-full px-[0.3vw] py-[0.2vw] text-[0.65vw] border border-[#ea543a] rounded-[0.2vw] outline-none"
                          />
                          <button
                            type="submit"
                            className="p-[0.15vw] text-emerald-600 hover:text-emerald-700 cursor-pointer"
                            title="Save"
                          >
                            <Icon icon="solar:check-read-linear" className="w-[0.75vw] h-[0.75vw]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFolderId(null);
                              setEditingFolderName("");
                            }}
                            className="p-[0.15vw] text-gray-400 hover:text-gray-600 cursor-pointer"
                            title="Cancel"
                          >
                            ✕
                          </button>
                        </form>
                      ) : (
                        <div className="relative flex items-center">
                          <button
                            onClick={() => setSelectedCategory(cat.name)}
                            className={`relative w-full text-left pl-[0.65vw] pr-[1.4vw] py-[0.45vw] rounded-[0.45vw] text-[0.78vw] transition-colors cursor-pointer truncate ${
                              isSelected
                                ? "bg-red-50/70 text-[#ea543a] font-semibold"
                                : "text-gray-600 hover:text-gray-900 hover:bg-gray-50 font-medium"
                            }`}
                            title={cat.name}
                          >
                            {isSelected && (
                              <div className="absolute left-0 top-[18%] bottom-[18%] w-[3px] bg-[#ea543a] rounded-r-full" />
                            )}
                            {cat.name}
                          </button>

                          {/* 3-dots folder options menu button */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveFolderMenuId(isMenuOpen ? null : cat._id);
                            }}
                            className={`folder-menu-btn absolute right-[0.2vw] p-[0.15vw] rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 cursor-pointer transition-opacity ${
                              isMenuOpen ? "opacity-100" : "opacity-0 group-hover/folder:opacity-100"
                            }`}
                            title="Folder options"
                          >
                            <Icon icon="solar:menu-dots-bold" className="w-[0.65vw] h-[0.65vw]" />
                          </button>

                          {/* Options dropdown - positioned inside sidebar bounds */}
                          {isMenuOpen && (
                            <div className="folder-menu-container absolute right-[0.2vw] top-full mt-[0.15vw] z-50 bg-white border border-gray-200/90 rounded-[0.4vw] shadow-[0_4px_16px_rgba(0,0,0,0.15)] py-[0.2vw] w-[5.2vw] min-w-[70px] animate-in fade-in zoom-in-95 duration-100">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveFolderMenuId(null);
                                  setEditingFolderId(cat._id);
                                  setEditingFolderName(cat.name);
                                }}
                                className="w-full text-left px-[0.45vw] py-[0.28vw] text-[0.6vw] text-gray-700 hover:bg-gray-50 flex items-center gap-[0.3vw] cursor-pointer"
                              >
                                <Icon icon="solar:pen-linear" className="w-[0.68vw] h-[0.68vw] text-gray-500" />
                                <span>Rename</span>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveFolderMenuId(null);
                                  setDeletingFolder(cat);
                                }}
                                className="w-full text-left px-[0.45vw] py-[0.28vw] text-[0.6vw] text-red-600 hover:bg-red-50 flex items-center gap-[0.3vw] cursor-pointer"
                              >
                                <Icon icon="solar:trash-bin-trash-linear" className="w-[0.68vw] h-[0.68vw] text-red-500" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              {activeTab === "uploaded" && isAddingFolder && (
                <form
                  onSubmit={handleCreateFolder}
                  className="mx-[0.3vw] px-[0.55vw] py-[0.38vw] rounded-[0.45vw] bg-white border-[1.5px] border-[#ea543a] shadow-2xs flex items-center animate-in fade-in slide-in-from-top-1 duration-150"
                >
                  <input
                    type="text"
                    autoFocus
                    placeholder="Folder Name..."
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onBlur={handleCreateFolder}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setIsAddingFolder(false);
                        setNewFolderName("");
                      }
                    }}
                    className="w-full text-[0.74vw] font-medium text-gray-800 placeholder-gray-400 bg-transparent outline-none min-w-0"
                    disabled={isCreatingFolder}
                  />
                </form>
              )}
              {activeTab === "uploaded" && fetchedCategories.length === 0 && !isAddingFolder && (
                <div className="px-[0.55vw] py-[1.2vw] text-center text-[0.7vw] text-gray-400 leading-relaxed">
                  No folders yet. Click + Add above.
                </div>
              )}
            </div>
          </div>

          {/* Right Materials Grid (4 Columns) */}
          <div 
            className="flex-1 h-full min-w-0 overflow-y-auto overscroll-contain p-[0.75vw] flex flex-col [scrollbar-width:none] [&::-webkit-scrollbar]:hidden hover:[scrollbar-width:thin] hover:[&::-webkit-scrollbar]:block custom-scrollbar"
            onWheel={(e) => e.stopPropagation()}
          >
            {/* Category Header Strip (matches AddElementsModal) */}
            <div className="flex items-center justify-between mb-[0.9vh] shrink-0">
              <span className="text-[0.84vw] font-bold text-gray-800 tracking-tight truncate">
                {selectedCategory || "Materials"}
              </span>
              <span className="text-[0.68vw] text-gray-400 font-semibold bg-gray-100 px-[0.4vw] py-[0.12vh] rounded-[0.25vw]">
                {displayedMaterials.length}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-x-[0.55vw] gap-y-[0.9vh] shrink-0">
              {/* First Item: Upload Button Box in Uploaded Materials */}
              {activeTab === "uploaded" && (
                <div
                  onClick={() => {
                    if (onOpenAddMaterial) onOpenAddMaterial(selectedCategory);
                    else setShowInternalAddMaterial(true);
                  }}
                  className="flex flex-col items-center gap-[0.3vw] group cursor-pointer"
                >
                  <div className="w-[4vw] h-[4vw] min-w-[50px] min-h-[50px] rounded-[0.65vw] border-[0.1vw] border-dashed border-gray-300 hover:border-[#ea543a] bg-gray-50 hover:bg-[#fff1ed]/40 flex items-center justify-center transition-all group-hover:scale-105 shadow-2xs">
                    <Icon 
                      icon="solar:upload-linear" 
                      className="w-[1.25vw] h-[1.25vw] min-w-[18px] min-h-[18px] text-gray-400 group-hover:text-[#ea543a] transition-colors" 
                    />
                  </div>
                  <span className="text-[0.7vw] font-medium text-gray-600 group-hover:text-[#ea543a] text-center truncate w-full px-[0.1vw]">
                    Upload
                  </span>
                </div>
              )}

              {/* Material Cards */}
              {displayedMaterials.map((item) => {
                const isSelected = selectedTextureId === item.id;
                const imageSrc = item.preview ? resolveUploadsPath(item.preview) : (item.thumb ? resolveUploadsPath(item.thumb) : null);
                const sphereGradient = getSphereGradient(item.name, item.presetType);

                return (
                  <div
                    key={item.id}
                    draggable={plan3d.canCustomizeMaterial}
                    onDragStart={(e) => handleDragStart(e, item)}
                    onClick={() => {
                      if (plan3d.isLoaded && !plan3d.canCustomizeMaterial) {
                        window.dispatchEvent(new CustomEvent('entitlement-upgrade-prompt', {
                          detail: {
                            featureLabel: '3D Material Customization',
                            requiredPlan: 'Silver',
                            message: `Applying materials is included on Silver, Gold, and Diamond plans (current plan: ${plan3d.planName}).`
                          }
                        }));
                        return;
                      }
                      onSelectTexture && onSelectTexture(item);
                    }}
                    className="flex flex-col items-center gap-[0.3vw] group cursor-pointer"
                  >
                    <div 
                      className={`w-[4vw] h-[4vw] min-w-[50px] min-h-[50px] rounded-[0.65vw] overflow-hidden bg-gray-100 border border-gray-200/60 flex items-center justify-center transition-all group-hover:scale-105 relative ${
                        isSelected 
                          ? "ring-[0.14vw] ring-[#ea543a] ring-offset-1 border-[#ea543a]" 
                          : "hover:border-gray-300 hover:shadow-xs"
                      }`}
                    >
                      {plan3d.isLoaded && !plan3d.canCustomizeMaterial && (
                        <span className="absolute top-[0.22vw] right-[0.22vw] z-10 w-[1.1vw] h-[1.1vw] rounded-full bg-white/90 shadow-xs flex items-center justify-center">
                          <Icon icon="solar:crown-bold" className="w-[0.75vw] h-[0.75vw] text-[#F59E0B]" />
                        </span>
                      )}
                      {imageSrc ? (
                        <img
                          src={imageSrc}
                          alt={item.name}
                          className="w-full h-full object-cover p-[0.1vw]"
                          loading="lazy"
                        />
                      ) : (
                        <div 
                          className="w-full h-full rounded-[0.5vw]" 
                          style={{ background: sphereGradient }}
                        />
                      )}
                    </div>
                    <span 
                      title={item.name}
                      className={`text-[0.7vw] font-medium text-center w-full truncate px-[0.1vw] transition-colors ${
                        isSelected ? "text-[#ea543a] font-semibold" : "text-gray-700 group-hover:text-gray-900"
                      }`}
                    >
                      {item.name}
                    </span>
                  </div>
                );
              })}
            </div>

            {displayedMaterials.length === 0 && (
              <div className="flex flex-col items-center justify-center flex-1 py-[2vh] text-gray-400 gap-[0.4vw]">
                <Icon icon="solar:box-minimalistic-linear" className="w-[2.2vw] h-[2.2vw] opacity-40" />
                <span className="text-[0.76vw] font-medium">No materials in this category</span>
              </div>
            )}
          </div>
        </div>

        <style>{`
          .custom-scrollbar {
            scrollbar-width: thin;
            scrollbar-color: #cbd5e1 transparent;
          }
          .custom-scrollbar::-webkit-scrollbar {
            width: 4px;
            height: 4px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb {
            background: #cbd5e1;
            border-radius: 9999px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover {
            background: #94a3b8;
          }
          .custom-scrollbar::-webkit-scrollbar-track {
            background: transparent;
          }
        `}</style>
      </div>

      {showInternalAddMaterial && (
        <AddMaterial
          isOpen={showInternalAddMaterial}
          initialCategory={selectedCategory}
          onClose={() => setShowInternalAddMaterial(false)}
          onUpdateSuccess={() => {
            fetchUploadedTextures();
            fetchCategories();
          }}
        />
      )}

      {/* Delete Folder Confirmation Alert */}
      {deletingFolder && (
        <AlertModal
          isOpen={!!deletingFolder}
          type="error"
          title="Delete Folder?"
          message={`Are you sure you want to delete the folder "${deletingFolder.name}" and all materials inside it? This action cannot be undone.`}
          confirmText="Delete Folder"
          cancelText="Cancel"
          showCancel={true}
          onConfirm={handleDeleteFolder}
          onClose={() => setDeletingFolder(null)}
          isLoading={isDeletingFolder}
        />
      )}
    </>
  );
}