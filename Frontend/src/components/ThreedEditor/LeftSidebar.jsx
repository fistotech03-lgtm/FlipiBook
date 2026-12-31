import React, { useState, useRef, useEffect, useCallback } from "react";
import { Icon } from "@iconify/react";
import { ChevronsLeft, ChevronsRight, SquarePen } from "lucide-react";
import MaterialList from "./MaterialList";

export default function LeftSidebar({
  activeTab = "model",
  onSelectTab,
  modelName = "Electric motor",
  onRenameModel,
  fileSize = "18MB",
  models = [],
  activeModelId,
  onSelectModel,
  onAddModel,
  maxModels = 5,
  disableRename = false,
  onExport,
  hasModel = true,
  materialList = [],
  modelMaterialLists = {},
  selectedMaterial,
  onSelectMaterial,
  hiddenMaterials = new Set(),
  xrayMaterials = new Set(),
  onToggleVisibility,
  onToggleXray,
  onDeleteMaterial,
  onDeleteModel,
  onRenameMaterial,
  isMinimized: controlledIsMinimized,
  onMinimizedChange,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [tempName, setTempName] = useState(modelName);
  const [expandedModelIds, setExpandedModelIds] = useState({ default: true });
  
  const [internalIsMinimized, setInternalIsMinimized] = useState(true);
  const isMinimized = typeof controlledIsMinimized === "boolean" ? controlledIsMinimized : internalIsMinimized;
  const setIsMinimized = (val) => {
    const next = typeof val === "function" ? val(isMinimized) : val;
    if (onMinimizedChange) onMinimizedChange(next);
    else setInternalIsMinimized(next);
  };

  const startEdit = () => {
    if (disableRename) return;
    setTempName(modelName);
    setIsEditing(true);
  };

  const saveEdit = () => {
    if (tempName.trim() && tempName !== modelName && onRenameModel) {
      onRenameModel(tempName.trim());
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") saveEdit();
    if (e.key === "Escape") setIsEditing(false);
  };

  const toggleModelExpand = (id, e) => {
    e.stopPropagation();
    setExpandedModelIds((prev) => ({
      ...prev,
      [id]: prev[id] === undefined ? false : !prev[id],
    }));
  };

  // Determine model items to display (empty when no models are loaded)
  const modelItems = models && models.length > 0 ? models : [];

  // Helper to check if a specific model item is selected
  const isModelSelected = (item) => {
    if (!item) return false;
    if (activeTab !== "model") return false;

    // Check if selectedMaterial belongs to or matches this model
    if (selectedMaterial) {
      // If "Select All" is active, all models in scene are selected
      if (selectedMaterial.isAll) return true;

      if (typeof selectedMaterial === "string") {
        if (selectedMaterial === item.id || selectedMaterial === item.name) return true;
      } else if (typeof selectedMaterial === "object") {
        // Priority 1: Exact model instance ID match
        if (selectedMaterial.id && selectedMaterial.id === item.id) return true;
        if (selectedMaterial.modelId && selectedMaterial.modelId === item.id) return true;

        // Priority 2: parentGroup or modelName match
        if (selectedMaterial.modelName && selectedMaterial.modelName === item.name) return true;
        if (selectedMaterial.parentGroup) {
          if (selectedMaterial.parentGroup === item.id || selectedMaterial.parentGroup === item.name) {
            return true;
          }
        }

        // Priority 3: Fallback match ONLY if this model is the sole match
        if (selectedMaterial.name === item.name || selectedMaterial.group === item.name) {
          const sameNameCount = (models || []).filter(m => m.name === item.name).length;
          if (sameNameCount <= 1) return true;
        }
      }
    }

    return activeModelId === item.id;
  };

  // Helper to get materials for a specific model
  const getModelMaterials = (item) => {
    if (!item) return [];
    if (modelMaterialLists && modelMaterialLists[item.id]) {
      return modelMaterialLists[item.id];
    }
    if (Array.isArray(materialList) && materialList.length > 0) {
      const match = materialList.find(
        (m) => m.id === item.id || m.group === item.name || m.name === item.name
      );
      if (match) return [match];
    }
    return materialList;
  };

  return (
    <aside
      style={{
        width: isMinimized ? "3.2vw" : "17.5vw",
        minWidth: isMinimized ? "48px" : "0px",
      }}
      className="h-full bg-white border-r border-gray-200 relative shrink-0 overflow-clip select-none transition-[width,min-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-20 group/sidebar"
    >
      {/* Minimized Compact Rail View */}
      <div
        aria-hidden={!isMinimized}
        className={`w-[3.2vw] min-w-[48px] h-full bg-white flex flex-col items-center py-[0.75vw] px-[0.4vw] absolute inset-y-0 left-0 z-20 transition-opacity duration-200 ${
          isMinimized ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      >
        {/* Expand / Maximize Button */}
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="w-[2.2vw] h-[2.2vw] min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[0.5vw] bg-gray-100 hover:bg-[#ea543a] text-gray-600 hover:text-white transition-all cursor-pointer shadow-2xs mb-[0.8vw]"
          title="Expand sidebar"
        >
          <ChevronsRight className="w-[1.2vw] h-[1.2vw]" strokeWidth={2.2} />
        </button>

        {/* Minimized Quick Navigation Icons */}
        <div className="flex flex-col items-center gap-[0.6vw] w-full">
          <button
            type="button"
            onClick={() => {
              setIsMinimized(false);
              onSelectTab && onSelectTab("model");
            }}
            className={`w-[2.2vw] h-[2.2vw] min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[0.5vw] transition-colors cursor-pointer ${
              activeTab === "model"
                ? "bg-[#ea543a] text-white shadow-2xs"
                : "text-gray-600 hover:bg-gray-100"
            }`}
            title="3D Model & Layers"
          >
            <Icon icon="f7:cube" className="w-[1.2vw] h-[1.2vw]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMinimized(false);
              onSelectTab && onSelectTab("lighting");
            }}
            className={`w-[2.2vw] h-[2.2vw] min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[0.5vw] transition-colors cursor-pointer ${
              activeTab === "lighting"
                ? "bg-[#ea543a] text-white shadow-2xs"
                : "text-gray-600 hover:bg-gray-100"
            }`}
            title="Lighting"
          >
            <Icon icon="ant-design:sun-outlined" className="w-[1.2vw] h-[1.2vw]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMinimized(false);
              onSelectTab && onSelectTab("camera");
            }}
            className={`w-[2.2vw] h-[2.2vw] min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[0.5vw] transition-colors cursor-pointer ${
              activeTab === "camera"
                ? "bg-[#ea543a] text-white shadow-2xs"
                : "text-gray-600 hover:bg-gray-100"
            }`}
            title="Camera"
          >
            <Icon icon="ant-design:camera-outlined" className="w-[1.2vw] h-[1.2vw]" />
          </button>
        </div>
      </div>

      {/* Expanded Sidebar Content */}
      <div
        aria-hidden={isMinimized}
        className={`w-[17.5vw] h-full flex flex-col p-[0.75vw] transition-opacity duration-200 ${
          isMinimized ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-auto"
        }`}
      >
      {/* ── 1. TOP HEADER CARD (File Name + Size + Edit Pencil + Minimize Button) ── */}
      <div className="bg-white border border-slate-200/90 rounded-[0.65vw] p-[0.65vw] shadow-2xs hover:shadow-xs transition-shadow mb-[0.75vw] relative flex flex-col justify-center gap-[0.2vw] group shrink-0">
        {/* Top Row: Model Name (or inline edit input) + Edit Icon + Minimize Button */}
        <div className="flex items-center justify-between gap-[0.35vw] min-w-0 w-full h-[1.35vw]">
          <div className="min-w-0 flex-1 h-full flex items-center">
            {isEditing ? (
              <input
                autoFocus
                type="text"
                value={tempName}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setTempName(e.target.value)}
                onBlur={saveEdit}
                onKeyDown={handleKeyDown}
                className="w-full h-full text-[0.875vw] font-semibold leading-none text-gray-900 bg-transparent border-0 p-0 m-0 outline-none"
              />
            ) : (
              <h3
                onClick={models && models.length > 0 ? startEdit : undefined}
                title={models && models.length > 0 ? (modelName || "3D Model") : "No Model Loaded"}
                className={`w-full text-[0.875vw] font-semibold leading-none truncate ${models && models.length > 0 ? "text-gray-900 cursor-pointer hover:text-[#ea543a]" : "text-gray-400"}`}
              >
                {models && models.length > 0 ? (modelName || "3D Model") : "No Model Loaded"}
              </h3>
            )}
          </div>

          <div className="flex items-center gap-[0.15vw] shrink-0">
            <button
              type="button"
              onMouseDown={(e) => {
                if (isEditing) e.preventDefault();
              }}
              onClick={() => (isEditing ? saveEdit() : startEdit())}
              disabled={disableRename || !models || models.length === 0}
              className={`hover:text-[#ea543a] hover:bg-orange-50 hover:scale-110 active:scale-95 transition-all cursor-pointer p-[0.22vw] rounded-[0.35vw] flex items-center justify-center ${
                isEditing ? "text-[#ea543a] bg-orange-50" : "text-gray-400"
              }`}
              title={isEditing ? "Save Model Name" : "Rename Model"}
            >
              <SquarePen className="w-[1vw] h-[1vw] min-w-[15px] min-h-[15px]" strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 hover:scale-110 active:scale-95 transition-all cursor-pointer p-[0.22vw] rounded-[0.35vw] flex items-center justify-center"
              title="Minimize sidebar"
            >
              <ChevronsLeft className="w-[1.15vw] h-[1.15vw] min-w-[17px] min-h-[17px]" strokeWidth={2.2} />
            </button>
          </div>
        </div>

        {/* Second Row: Total Size (always visible even while editing) */}
        <span className="text-[0.72vw] text-gray-400 font-normal leading-tight block truncate">
          Total Size : {models && models.length > 0 ? (fileSize || "0 MB") : "0 MB"}
        </span>
      </div>

      <div className="h-[1px] bg-gray-100 mb-[0.7vw] w-full shrink-0"></div>

      {/* ── 2. SECTION: 3D MODELS + NESTED LAYERS ── */}
      <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
        {/* Main "3D Model" Tab Button */}
        <button
          type="button"
          onClick={() => onSelectTab && onSelectTab("model")}
          className={`w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] text-left transition-all duration-200 cursor-pointer shrink-0 border text-[0.875vw] ${
            activeTab === "model"
              ? "bg-[#ea543a] border-[#ea543a] text-white font-semibold shadow-xs"
              : "bg-[#F4F5F7] border-slate-200/90 text-slate-700 hover:bg-[#EAECEF] hover:text-slate-900 font-medium active:scale-[0.99]"
          }`}
        >
          <Icon 
            icon="f7:cube" 
            className={`w-[1.15vw] h-[1.15vw] min-w-[16px] min-h-[16px] shrink-0 transition-colors ${
              activeTab === "model" ? "text-white" : "text-slate-600"
            }`} 
          />
          <span>3D Model</span>
        </button>

        {/* Scrollable Model + Layers Container - Clean Figma-style Layer Tree */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden pr-[0.15vw] pt-[0.45vw] pb-[0.2vw] custom-left-scrollbar flex flex-col gap-[0.2vw] min-h-0">
          {modelItems.map((item, idx) => {
            const isModelActive = isModelSelected(item);
            const displayName = item.name || `3D Model ${idx > 0 ? idx + 1 : ""}`;
            const isExpanded = expandedModelIds[item.id] ?? true;
            const itemMaterials = getModelMaterials(item);

            return (
              <div key={item.id || idx} className="flex flex-col gap-[0.12vw]">
                {/* Model Row */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onSelectTab && onSelectTab("model");
                    onSelectModel && onSelectModel(item.id, item);
                    setExpandedModelIds((prev) => ({
                      ...prev,
                      [item.id]: prev[item.id] === undefined ? false : !prev[item.id],
                    }));
                  }}
                  className={`w-full group flex items-center justify-between px-[0.45vw] py-[0.42vw] rounded-[0.45vw] text-left transition-all duration-150 cursor-pointer text-[0.82vw] ${
                    isModelActive
                      ? "bg-[#ea543a]/10 text-[#ea543a] font-semibold"
                      : "text-gray-800 hover:bg-gray-100/80 hover:text-gray-900 font-medium"
                  }`}
                >
                  <div className="flex items-center gap-[0.4vw] min-w-0 flex-1">
                    <div
                      className={`w-[1.1vw] h-[1.1vw] flex items-center justify-center rounded-[0.25vw] transition-transform shrink-0 ${
                        isExpanded ? "rotate-0" : "-rotate-90"
                      }`}
                    >
                      <Icon
                        icon="heroicons:chevron-down-20-solid"
                        className={`w-[0.9vw] h-[0.9vw] ${
                          isModelActive ? "text-[#ea543a]" : "text-gray-400"
                        }`}
                      />
                    </div>
                    <Icon
                      icon="f7:cube"
                      className={`w-[1.05vw] h-[1.05vw] min-w-[15px] min-h-[15px] shrink-0 ${
                        isModelActive ? "text-[#ea543a]" : "text-gray-500"
                      }`}
                    />
                    <span className="truncate">{displayName}</span>
                  </div>

                  {/* Delete on hover */}
                  {onDeleteModel && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteModel(item.id);
                      }}
                      className="w-[1.2vw] h-[1.2vw] flex items-center justify-center rounded-[0.25vw] text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100 cursor-pointer shrink-0"
                      title="Delete model"
                    >
                      <Icon icon="heroicons:trash-20-solid" className="w-[0.8vw] h-[0.8vw]" />
                    </button>
                  )}
                </div>

                {/* Nested Layers (MaterialList) inside this Model */}
                {isExpanded && (
                  <div className="ml-[0.85vw] pl-[0.4vw] border-l border-gray-200/90 py-[0.05vw]">
                    <MaterialList
                      variant="panel"
                      materials={itemMaterials}
                      selectedMaterial={selectedMaterial}
                      hiddenMaterials={hiddenMaterials}
                      xrayMaterials={xrayMaterials}
                      onSelect={(sel) => {
                        if (typeof onSelectMaterial === "function") {
                          onSelectMaterial({
                            ...sel,
                            modelId: item.id,
                            modelName: item.name || displayName,
                            parentGroup: sel?.parentGroup || item.name || displayName
                          });
                        }
                      }}
                      onToggleVisibility={onToggleVisibility}
                      onToggleXray={onToggleXray}
                      onDeleteMaterial={onDeleteMaterial}
                      onDeleteModel={onDeleteModel}
                      onRenameMaterial={onRenameMaterial}
                      modelName={displayName}
                      modelId={item.id}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* "+ Add Model" Button */}
        {modelItems.length < maxModels ? (
          <button
            type="button"
            onClick={() => {
              if (onAddModel) {
                onAddModel();
              }
            }}
            className="w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] text-left text-gray-700 hover:bg-gray-100 hover:text-gray-900 font-medium text-[0.875vw] transition-colors cursor-pointer group mt-[0.35vw] shrink-0"
          >
            <Icon
              icon="solar:add-circle-linear"
              className="w-[1.15vw] h-[1.15vw] min-w-[16px] min-h-[16px] text-gray-500 group-hover:text-[#ea543a] transition-colors shrink-0"
            />
            <span>Add Model</span>
            <span className="ml-auto text-[0.78vw] text-gray-400 font-normal">
              ({modelItems.length}/{maxModels})
            </span>
          </button>
        ) : (
          <div className="text-[0.75vw] text-gray-400 px-[0.85vw] py-[0.3vw] italic">
            Max {maxModels} {maxModels === 1 ? 'model' : 'models'} reached
          </div>
        )}
      </div>

      <div className="h-[1px] bg-gray-100 my-[0.5vw] w-full shrink-0"></div>

      {/* ── 3. SECTION: LIGHTING & CAMERA ── */}
      <nav className="flex flex-col gap-[0.45vw] shrink-0">
        {/* Lighting Tab */}
        <button
          type="button"
          onClick={() => onSelectTab && onSelectTab("lighting")}
          className={`w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] text-left transition-all duration-200 cursor-pointer border text-[0.875vw] ${
            activeTab === "lighting"
              ? "bg-[#ea543a] border-[#ea543a] text-white font-semibold shadow-xs"
              : "bg-[#F4F5F7] border-slate-200/90 text-slate-700 hover:bg-[#EAECEF] hover:text-slate-900 font-medium active:scale-[0.99]"
          }`}
        >
          <Icon
            icon="ant-design:sun-outlined"
            className={`w-[1.15vw] h-[1.15vw] min-w-[16px] min-h-[16px] shrink-0 transition-colors ${
              activeTab === "lighting" ? "text-white" : "text-slate-600"
            }`}
          />
          <span>Lighting</span>
        </button>

        {/* Camera Tab */}
        <button
          type="button"
          onClick={() => onSelectTab && onSelectTab("camera")}
          className={`w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] text-left transition-all duration-200 cursor-pointer border text-[0.875vw] ${
            activeTab === "camera"
              ? "bg-[#ea543a] border-[#ea543a] text-white font-semibold shadow-xs"
              : "bg-[#F4F5F7] border-slate-200/90 text-slate-700 hover:bg-[#EAECEF] hover:text-slate-900 font-medium active:scale-[0.99]"
          }`}
        >
          <Icon
            icon="ant-design:camera-outlined"
            className={`w-[1.15vw] h-[1.15vw] min-w-[16px] min-h-[16px] shrink-0 transition-colors ${
              activeTab === "camera" ? "text-white" : "text-slate-600"
            }`}
          />
          <span>Camera</span>
        </button>
      </nav>
      </div>

      <style>{`
        .custom-left-scrollbar::-webkit-scrollbar {
          width: 0.25vw;
        }
        .custom-left-scrollbar::-webkit-scrollbar-thumb {
          background: #e2e8f0;
          border-radius: 9999px;
        }
        .custom-left-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
      `}</style>
    </aside>
  );
}
