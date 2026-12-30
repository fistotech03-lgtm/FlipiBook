import React, { useState } from "react";
import { Icon } from "@iconify/react";
import { Settings, ChevronsLeft, ChevronsRight } from "lucide-react";
import MaterialList from "./MaterialList";
import { ModelPanel } from "./panels/ModelTab/ModelPanel";
import { MaterialsPanel } from "./panels/MaterialsTab/MaterialsPanel";
import { TexturesPanel } from "./panels/MaterialsTab/TexturesPanel";
import { LightingPanel } from "./panels/LightingTab/LightingPanel";
import { CameraPanel } from "./panels/CameraTab/CameraPanel";
import { HotspotsPanel } from "./panels/HotspotsTab/HotspotsPanel";
import { AnimationPanel } from "./panels/AnimationTab/AnimationPanel";

export default function RightPanel({
  onFileProcess,
  hasModel,
  onExport,
  onCaptureSnapshot,
  autoRotate,
  setAutoRotate,
  autoRotateSpeed = 1.0,
  setAutoRotateSpeed,
  autoRotateAxis = "X",
  setAutoRotateAxis,
  autoRotateRange = 360,
  setAutoRotateRange,
  showGridLines = true,
  setShowGridLines,
  showAxis = true,
  setShowAxis,
  xrayMode,
  setXrayMode,
  xrayMaterials,
  onToggleXray,
  isLoading,
  materialSettings,
  onUpdateMaterialSetting,
  onCommitHistory,
  activeAccordion,
  setActiveAccordion,
  transformValues,
  onManualTransformChange,
  onResetTransform,
  onResetFactorSettings,
  onUvUnwrap,
  onMapUpload,
  selectedTextureId,
  onSelectTexture,
  savedHdrs = [],
  onDeleteHdr,
  hasAnimations,
  hasRigging,
  isAnimationPlaying,
  onToggleAnimation,
  hotspots = [],
  activeHotspotId = null,
  onHotspotClick,
  onAddHotspot,
  onEditHotspot,
  onDeleteHotspot,
  selectedMaterial,
  onSelectMaterial,
  materialList = [],
  hiddenMaterials = new Set(),
  onToggleVisibility,
  onDeleteMaterial,
  onDeleteModel,
  onRenameMaterial,
  modelName = "Model",
  activeLeftTab = "textures",
  onAddClick,
  onGalleryClick,
  onClearModel,
  modelStats,
  onOpenMaterialDrawer,
  cameraPosition,
  onChangeCameraPosition,
  cameraBgType,
  onChangeCameraBgType,
  cameraBgColor,
  onChangeCameraBgColor,
  cameraBgOpacity,
  onChangeCameraBgOpacity,
  selectedFrameId,
  onSelectFrameId,
  isMinimized = false,
  onToggleMinimize,
  onSelectLeftTab
}) {
  return (
    <div className="w-full h-full bg-white relative overflow-hidden select-none font-sans">
      {/* Minimized Compact Rail View */}
      <div
        aria-hidden={!isMinimized}
        className={`w-[3.2vw] min-w-[48px] h-full bg-white flex flex-col items-center py-[0.75vw] px-[0.4vw] absolute inset-y-0 right-0 z-20 transition-opacity duration-200 ${
          isMinimized ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      >
        {/* Expand / Maximize Button */}
        <button
          type="button"
          onClick={onToggleMinimize}
          className="w-[2.2vw] h-[2.2vw] min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[0.5vw] bg-gray-100 hover:bg-[#ea543a] text-gray-600 hover:text-white transition-all cursor-pointer shadow-2xs mb-[0.8vw]"
          title="Expand Properties panel"
        >
          <ChevronsLeft className="w-[1.2vw] h-[1.2vw]" strokeWidth={2.2} />
        </button>

        {/* Minimized Icon */}
        <div className="flex flex-col items-center gap-[0.6vw] w-full">
          <button
            type="button"
            onClick={onToggleMinimize}
            className="w-[2.2vw] h-[2.2vw] min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[0.5vw] bg-[#ea543a]/10 text-[#ea543a] hover:bg-[#ea543a] hover:text-white transition-colors cursor-pointer"
            title="Properties"
          >
            <Settings className="w-[1.15vw] h-[1.15vw]" strokeWidth={1.9} />
          </button>
        </div>
      </div>

      {/* Expanded Right Panel */}
      <div
        aria-hidden={isMinimized}
        className={`w-[21vw] h-full flex flex-col overflow-hidden transition-opacity duration-200 ${
          isMinimized ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-auto"
        }`}
      >
      {/* ─── RIGHT PANEL HEADER ─── */}
      <div className="flex items-center justify-between border-b border-gray-200/80 bg-white shrink-0 px-[1.1vw] py-[0.7vw]">
        <div className="flex items-center gap-[0.5vw]">
          <Settings
            className="w-[1.15vw] h-[1.15vw] text-[#ea543a] shrink-0"
            strokeWidth={1.9}
          />
          <span className="text-[0.92vw] font-semibold text-gray-900 tracking-tight">
            Properties
          </span>
        </div>

        {onToggleMinimize && (
          <button
            type="button"
            onClick={onToggleMinimize}
            className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 hover:scale-110 active:scale-95 transition-all cursor-pointer p-[0.3vw] rounded-[0.35vw]"
            title="Minimize Properties panel"
          >
            <ChevronsRight className="w-[1.2vw] h-[1.2vw] min-w-[18px] min-h-[18px]" strokeWidth={2.2} />
          </button>
        )}
      </div>

      {/* â”€â”€â”€ PANEL CONTENT â”€â”€â”€ */}
      <div className="flex-1 overflow-y-auto p-[1vw] custom-scrollbar">
        <div className="flex flex-col gap-[1vw]">


            {/* â”€â”€â”€â”€â”€ VIEW: TEXTURES â”€â”€â”€â”€â”€ */}
            {activeLeftTab === "textures" && (
              <TexturesPanel
                selectedMaterial={selectedMaterial}
                onMapUpload={onMapUpload}
                onSelectMaterial={onSelectMaterial}
                materialList={materialList}
                materialSettings={materialSettings}
                onUpdateMaterialSetting={onUpdateMaterialSetting}
              />
            )}

            {/* â”€â”€â”€â”€â”€ VIEW: 3D MODEL (Properties) â”€â”€â”€â”€â”€ */}
            {activeLeftTab === "model" && (
              <ModelPanel
                onToggleXray={onToggleXray}
                onSelectTexture={onSelectTexture}
                autoRotate={autoRotate}
                setAutoRotate={setAutoRotate}
                autoRotateSpeed={autoRotateSpeed}
                setAutoRotateSpeed={setAutoRotateSpeed}
                autoRotateAxis={autoRotateAxis}
                setAutoRotateAxis={setAutoRotateAxis}
                autoRotateRange={autoRotateRange}
                setAutoRotateRange={setAutoRotateRange}
                showGridLines={showGridLines}
                setShowGridLines={setShowGridLines}
                showAxis={showAxis}
                setShowAxis={setShowAxis}
                transformValues={transformValues}
                onManualTransformChange={onManualTransformChange}
                onResetTransform={onResetTransform}
                materialSettings={materialSettings}
                onUpdateMaterialSetting={onUpdateMaterialSetting}
                selectedTextureId={selectedTextureId}
                onOpenMaterialDrawer={onOpenMaterialDrawer}
                selectedMaterial={selectedMaterial}
                onMapUpload={onMapUpload}
                onCommitHistory={onCommitHistory}
                hasAnimations={hasAnimations}
                hasRigging={hasRigging}
                isAnimationPlaying={isAnimationPlaying}
                onToggleAnimation={onToggleAnimation}
              />
            )}

            {/* â”€â”€â”€â”€â”€ VIEW: MATERIALS â”€â”€â”€â”€â”€ */}
            {activeLeftTab === "materials" && (
              <MaterialsPanel
                selectedMaterial={selectedMaterial}
                onSelectMaterial={onSelectMaterial}
                materialList={materialList}
                materialSettings={materialSettings}
                onUpdateMaterialSetting={onUpdateMaterialSetting}
                onCommitHistory={onCommitHistory}
                selectedTextureId={selectedTextureId}
                onOpenMaterialDrawer={onOpenMaterialDrawer}
              />
            )}

            {/* â”€â”€â”€â”€â”€ VIEW: LIGHTING â”€â”€â”€â”€â”€ */}
            {activeLeftTab === "lighting" && (
              <LightingPanel
                materialSettings={materialSettings}
                onUpdateMaterialSetting={onUpdateMaterialSetting}
                savedHdrs={savedHdrs}
                onDeleteHdr={onDeleteHdr}
                onMapUpload={onMapUpload}
              />
            )}

            {/* â”€â”€â”€â”€â”€ VIEW: CAMERA â”€â”€â”€â”€â”€ */}
            {activeLeftTab === "camera" && (
              <CameraPanel
                materialSettings={materialSettings}
                onUpdateMaterialSetting={onUpdateMaterialSetting}
                onCaptureSnapshot={onCaptureSnapshot}
                modelName={modelName}
                hasModel={hasModel}
                cameraPosition={cameraPosition}
                onChangeCameraPosition={onChangeCameraPosition}
                cameraBgType={cameraBgType}
                onChangeCameraBgType={onChangeCameraBgType}
                cameraBgColor={cameraBgColor}
                onChangeCameraBgColor={onChangeCameraBgColor}
                cameraBgOpacity={cameraBgOpacity}
                onChangeCameraBgOpacity={onChangeCameraBgOpacity}
                selectedFrameId={selectedFrameId}
                onSelectFrameId={onSelectFrameId}
              />
            )}

            {/* â”€â”€â”€â”€â”€ VIEW: ANIMATION â”€â”€â”€â”€â”€ */}
            {activeLeftTab === "animation" && (
              <AnimationPanel
                hasAnimations={hasAnimations}
                hasRigging={hasRigging}
                isAnimationPlaying={isAnimationPlaying}
                onToggleAnimation={onToggleAnimation}
              />
            )}

            {/* â”€â”€â”€â”€â”€ VIEW: HOTSPOTS â”€â”€â”€â”€â”€ */}
            {activeLeftTab === "hotspots" && (
              <HotspotsPanel
                hotspots={hotspots}
                activeHotspotId={activeHotspotId}
                onHotspotClick={onHotspotClick}
                onAddHotspot={onAddHotspot}
                onEditHotspot={onEditHotspot}
                onDeleteHotspot={onDeleteHotspot}
              />
            )}
          </div>
      </div>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 0.3vw;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #e2e8f0;
          border-radius: 9999px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
      `}</style>
    </div>
  );
}
