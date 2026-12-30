import React, { useState, useRef, useEffect } from "react";
import { Icon } from "@iconify/react";
import {
  Undo2,
  Redo2,
  MousePointer2,
  Move,
  RotateCw,
  Scaling,
  Hand,
  ZoomIn,
  ZoomOut,
  Maximize,
  Mouse,
} from "lucide-react";

export default function CanvasFloatingToolbar({
  activeLeftTab = "model",
  cameraMode = "Perspective",
  onSelectCameraView,
  isWireframe = false,
  onToggleWireframe,
  isShades = true,
  onToggleShades,
  transformMode = "select",
  onSelectTransformMode,
  canTransform = true,
  navMode = "orbit",
  onSelectNavMode,
  onZoomIn,
  onZoomOut,
  onResetView,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  showTransformDock = true,
}) {
  const [isViewMenuOpen, setIsViewMenuOpen] = useState(false);
  const [isControlsOpen, setIsControlsOpen] = useState(false);
  const viewMenuRef = useRef(null);
  const controlsMenuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target)) {
        setIsViewMenuOpen(false);
      }
      if (controlsMenuRef.current && !controlsMenuRef.current.contains(e.target)) {
        setIsControlsOpen(false);
      }
    };
    if (isViewMenuOpen || isControlsOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isViewMenuOpen, isControlsOpen]);

  const isModelTab = activeLeftTab === "model";

  const cameraOptions = [
    { label: "Perspective", id: "perspective" },
    { label: "Orthographic", id: "orthographic" },
    { label: "Front View", id: "front" },
    { label: "Top View", id: "top" },
    { label: "Right Side View", id: "right" },
    { label: "Reset View", id: "reset" }
  ];

  const transformTools = [
    {
      id: "select",
      label: "Select",
      IconComp: MousePointer2,
      shortcut: "Q",
      description: "Click to select 3D objects & meshes in scene"
    },
    {
      id: "translate",
      label: "Move",
      IconComp: Move,
      shortcut: "W",
      description: "Translate object position along X, Y, or Z axis"
    },
    {
      id: "rotate",
      label: "Rotate",
      IconComp: RotateCw,
      shortcut: "R",
      description: "Rotate object orientation in 3D space"
    },
    {
      id: "scale",
      label: "Scale",
      IconComp: Scaling,
      shortcut: "S",
      description: "Resize object dimensions uniformly or by axis"
    }
  ];

  return (
    <>
      {/* ─── TOP LEFT: UNDO / REDO ─── */}
      <div className="absolute top-[1.2vw] left-[1.2vw] z-30 pointer-events-auto select-none flex items-center gap-[0.6vw]">
        {/* Undo / Redo controls */}
        {(onUndo || onRedo) && (
          <div className="flex items-center gap-[0.2vw] bg-white/95 backdrop-blur-md p-[0.25vw] rounded-[0.55vw] border border-gray-200 shadow-sm">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className={`w-[1.6vw] h-[1.6vw] rounded-[0.4vw] flex items-center justify-center transition-colors ${canUndo
                ? "text-gray-700 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
                : "text-gray-300 cursor-not-allowed opacity-60"
                }`}
            >
              <Undo2 className="w-[0.95vw] h-[0.95vw]" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className={`w-[1.6vw] h-[1.6vw] rounded-[0.4vw] flex items-center justify-center transition-colors ${canRedo
                ? "text-gray-700 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
                : "text-gray-300 cursor-not-allowed opacity-60"
                }`}
            >
              <Redo2 className="w-[0.95vw] h-[0.95vw]" />
            </button>
          </div>
        )}
      </div>

      {/* ─── TOP RIGHT: WIREFRAME & SHADING MUTUAL TOGGLE ─── */}
      <div className="absolute top-[1.2vw] right-[1.2vw] z-30 pointer-events-auto select-none">
        <div className="flex items-center gap-[0.25vw] bg-white/95 backdrop-blur-md p-[0.25vw] rounded-[0.55vw] border border-gray-200 shadow-sm">
          {/* Wireframe Button (Mutually exclusive with Shades) */}
          <button
            type="button"
            onClick={() => {
              if (!isWireframe) {
                onToggleWireframe && onToggleWireframe();
              }
            }}
            className={`flex items-center gap-[0.4vw] px-[0.75vw] py-[0.35vw] rounded-[0.45vw] text-[0.72vw] transition-all cursor-pointer ${isWireframe
              ? "bg-[#ea543a]/10 text-[#ea543a] font-semibold"
              : "text-gray-600 hover:text-gray-900 hover:bg-gray-100 font-medium"
              }`}
          >
            <Icon icon="ph:polygon-light" className="w-[0.95vw] h-[0.95vw]" />
            <span>Wireframe</span>
          </button>

          {/* Shades Button (Mutually exclusive with Wireframe) */}
          <button
            type="button"
            onClick={() => {
              if (isWireframe) {
                onToggleWireframe && onToggleWireframe();
              } else if (!isShades) {
                onToggleShades && onToggleShades();
              }
            }}
            className={`flex items-center gap-[0.4vw] px-[0.75vw] py-[0.35vw] rounded-[0.45vw] text-[0.72vw] transition-all cursor-pointer ${!isWireframe && isShades
              ? "bg-[#ea543a]/10 text-[#ea543a] font-semibold"
              : "text-gray-600 hover:text-gray-900 hover:bg-gray-100 font-medium"
              }`}
          >
            <Icon icon="carbon:circle-solid" className="w-[0.85vw] h-[0.85vw]" />
            <span>Shades</span>
          </button>
        </div>
      </div>

      {/* ─── RIGHT FLOATING TRANSFORM DOCK ─── */}
      {showTransformDock && (
        <div className="absolute right-[0.8vw] top-1/2 -translate-y-1/2 z-30 pointer-events-auto select-none">
          <div className="bg-white/95 backdrop-blur-md p-[0.3vw] rounded-[0.65vw] border border-gray-200 shadow-md flex flex-col items-center gap-[0.3vw]">
            {transformTools.map((tool) => {
              const isActive = transformMode === tool.id;
              return (
                <div key={tool.id} className="relative group/transform">
                  <button
                    type="button"
                    onClick={() => onSelectTransformMode && onSelectTransformMode(tool.id)}
                    className={`w-[2.4vw] h-[2.4vw] rounded-[0.45vw] flex flex-col items-center justify-center transition-all cursor-pointer ${isActive
                      ? "bg-[#ea543a]/10 text-[#ea543a] font-semibold"
                      : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                      }`}
                  >
                    <tool.IconComp className="w-[1.05vw] h-[1.05vw]" strokeWidth={1.9} />
                    <span className="text-[0.48vw] font-medium leading-none mt-[0.18vw]">{tool.label}</span>
                  </button>

                  {/* Custom Tooltip (Appears to the left of the dock) */}
                  <div className="absolute right-[calc(100%+0.6vw)] top-1/2 -translate-y-1/2 pointer-events-none opacity-0 group-hover/transform:opacity-100 group-hover/transform:translate-x-0 translate-x-[0.3vw] transition-all duration-200 z-50 flex items-center">
                    <div className="bg-white border border-gray-200 text-gray-800 px-[0.8vw] py-[0.55vw] rounded-[0.55vw] shadow-lg min-w-[12vw] max-w-[16vw] flex flex-col gap-[0.25vw]">
                      <div className="flex items-center justify-between gap-[0.6vw]">
                        <span className="text-[0.8vw] font-semibold text-gray-900 tracking-tight">{tool.label}</span>
                        {tool.shortcut && (
                          <span className="text-[0.65vw] font-mono bg-gray-100 px-[0.4vw] py-[0.12vw] rounded-[0.25vw] text-gray-600 font-semibold shrink-0">
                            {tool.shortcut}
                          </span>
                        )}
                      </div>
                      <p className="text-[0.7vw] text-gray-500 leading-relaxed font-normal">
                        {tool.description}
                      </p>
                    </div>
                    {/* Tooltip Arrow */}
                    <div className="w-0 h-0 border-y-[0.35vw] border-y-transparent border-l-[0.45vw] border-l-white"></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── BOTTOM FLOATING NAVIGATION BAR ─── */}
      <div className="absolute bottom-[1.2vw] left-1/2 -translate-x-1/2 z-30 pointer-events-auto select-none">
        <div className="bg-white/95 backdrop-blur-md px-[1.2vw] py-[0.5vw] rounded-[0.8vw] border border-gray-200 shadow-md flex items-center gap-[1.5vw] text-gray-700">
          {/* Hand / Pan Button */}
          <div className="relative group/nav">
            <button
              type="button"
              onClick={() =>
                onSelectNavMode &&
                onSelectNavMode(navMode === "pan" ? "orbit" : "pan")
              }
              className={`flex flex-col items-center justify-center transition-colors cursor-pointer group ${navMode === "pan" ? "text-[#ea543a]" : "text-gray-600 hover:text-gray-900"
                }`}
            >
              <Hand
                strokeWidth={1.9}
                className={`w-[1.1vw] h-[1.1vw] transition-transform group-hover:scale-110 ${navMode === "pan" ? "text-[#ea543a]" : "text-gray-700"
                  }`}
              />
              <span className="text-[0.62vw] font-medium mt-[0.2vw]">Hand</span>
            </button>
            {/* Tooltip */}
            <div className="absolute bottom-[calc(100%+0.7vw)] left-1/2 -translate-x-1/2 pointer-events-none opacity-0 group-hover/nav:opacity-100 group-hover/nav:translate-y-0 translate-y-[0.3vw] transition-all duration-200 z-50 flex flex-col items-center">
              <div className="bg-white border border-gray-200 text-gray-800 px-[0.8vw] py-[0.55vw] rounded-[0.55vw] shadow-lg min-w-[13vw] max-w-[17vw] flex flex-col gap-[0.25vw]">
                <div className="flex items-center justify-between gap-[0.6vw]">
                  <span className="text-[0.8vw] font-semibold text-gray-900 tracking-tight whitespace-nowrap">Pan Camera</span>
                  <span className="text-[0.65vw] font-mono bg-gray-100 px-[0.4vw] py-[0.12vw] rounded-[0.25vw] text-gray-600 font-semibold shrink-0 whitespace-nowrap">
                    H / Right-drag
                  </span>
                </div>
                <p className="text-[0.7vw] text-gray-500 leading-relaxed font-normal text-left">
                  {navMode === "pan" ? "Click to switch back to Orbit rotate mode" : "Slide and pan the viewpoint without rotating"}
                </p>
              </div>
              <div className="w-0 h-0 border-x-[0.4vw] border-x-transparent border-t-[0.45vw] border-t-white"></div>
            </div>
          </div>

          {/* Zoom In Button */}
          <div className="relative group/nav">
            <button
              type="button"
              onClick={onZoomIn}
              className="flex flex-col items-center justify-center text-gray-600 hover:text-gray-900 transition-colors cursor-pointer group"
            >
              <ZoomIn strokeWidth={1.9} className="w-[1.1vw] h-[1.1vw] text-gray-700 transition-transform group-hover:scale-110" />
              <span className="text-[0.62vw] font-medium mt-[0.2vw]">Zoom in</span>
            </button>
            {/* Tooltip */}
            <div className="absolute bottom-[calc(100%+0.7vw)] left-1/2 -translate-x-1/2 pointer-events-none opacity-0 group-hover/nav:opacity-100 group-hover/nav:translate-y-0 translate-y-[0.3vw] transition-all duration-200 z-50 flex flex-col items-center">
              <div className="bg-white border border-gray-200 text-gray-800 px-[0.8vw] py-[0.55vw] rounded-[0.55vw] shadow-lg min-w-[13vw] max-w-[17vw] flex flex-col gap-[0.25vw]">
                <div className="flex items-center justify-between gap-[0.6vw]">
                  <span className="text-[0.8vw] font-semibold text-gray-900 tracking-tight whitespace-nowrap">Zoom In</span>
                  <span className="text-[0.65vw] font-mono bg-gray-100 px-[0.4vw] py-[0.12vw] rounded-[0.25vw] text-gray-600 font-semibold shrink-0 whitespace-nowrap">
                    Scroll Up
                  </span>
                </div>
                <p className="text-[0.7vw] text-gray-500 leading-relaxed font-normal text-left">
                  Move camera closer to inspect model details and surfaces
                </p>
              </div>
              <div className="w-0 h-0 border-x-[0.4vw] border-x-transparent border-t-[0.45vw] border-t-white"></div>
            </div>
          </div>

          {/* Zoom Out Button */}
          <div className="relative group/nav">
            <button
              type="button"
              onClick={onZoomOut}
              className="flex flex-col items-center justify-center text-gray-600 hover:text-gray-900 transition-colors cursor-pointer group"
            >
              <ZoomOut strokeWidth={1.9} className="w-[1.1vw] h-[1.1vw] text-gray-700 transition-transform group-hover:scale-110" />
              <span className="text-[0.62vw] font-medium mt-[0.2vw]">Zoom out</span>
            </button>
            {/* Tooltip */}
            <div className="absolute bottom-[calc(100%+0.7vw)] left-1/2 -translate-x-1/2 pointer-events-none opacity-0 group-hover/nav:opacity-100 group-hover/nav:translate-y-0 translate-y-[0.3vw] transition-all duration-200 z-50 flex flex-col items-center">
              <div className="bg-white border border-gray-200 text-gray-800 px-[0.8vw] py-[0.55vw] rounded-[0.55vw] shadow-lg min-w-[13vw] max-w-[17vw] flex flex-col gap-[0.25vw]">
                <div className="flex items-center justify-between gap-[0.6vw]">
                  <span className="text-[0.8vw] font-semibold text-gray-900 tracking-tight whitespace-nowrap">Zoom Out</span>
                  <span className="text-[0.65vw] font-mono bg-gray-100 px-[0.4vw] py-[0.12vw] rounded-[0.25vw] text-gray-600 font-semibold shrink-0 whitespace-nowrap">
                    Scroll Down
                  </span>
                </div>
                <p className="text-[0.7vw] text-gray-500 leading-relaxed font-normal text-left">
                  Step camera back for a wider view of the full 3D scene
                </p>
              </div>
              <div className="w-0 h-0 border-x-[0.4vw] border-x-transparent border-t-[0.45vw] border-t-white"></div>
            </div>
          </div>

          {/* Reset Button */}
          <div className="relative group/nav">
            <button
              type="button"
              onClick={onResetView}
              className="flex flex-col items-center justify-center text-gray-600 hover:text-gray-900 transition-colors cursor-pointer group"
            >
              <Maximize strokeWidth={1.9} className="w-[1.1vw] h-[1.1vw] text-gray-700 transition-transform group-hover:scale-110" />
              <span className="text-[0.62vw] font-medium mt-[0.2vw]">Reset</span>
            </button>
            {/* Tooltip */}
            <div className="absolute bottom-[calc(100%+0.7vw)] left-1/2 -translate-x-1/2 pointer-events-none opacity-0 group-hover/nav:opacity-100 group-hover/nav:translate-y-0 translate-y-[0.3vw] transition-all duration-200 z-50 flex flex-col items-center">
              <div className="bg-white border border-gray-200 text-gray-800 px-[0.8vw] py-[0.55vw] rounded-[0.55vw] shadow-lg min-w-[13vw] max-w-[17vw] flex flex-col gap-[0.25vw]">
                <div className="flex items-center justify-between gap-[0.6vw]">
                  <span className="text-[0.8vw] font-semibold text-gray-900 tracking-tight whitespace-nowrap">Reset View</span>
                  <span className="text-[0.65vw] font-mono bg-gray-100 px-[0.4vw] py-[0.12vw] rounded-[0.25vw] text-gray-600 font-semibold shrink-0 whitespace-nowrap">
                    Home
                  </span>
                </div>
                <p className="text-[0.7vw] text-gray-500 leading-relaxed font-normal text-left">
                  Recenter camera angle and framing to fit the active model
                </p>
              </div>
              <div className="w-0 h-0 border-x-[0.4vw] border-x-transparent border-t-[0.45vw] border-t-white"></div>
            </div>
          </div>
          {/* Controls Button (Hover Tooltip) */}
          <div className="relative group/nav">
            <button
              type="button"
              className="flex flex-col items-center justify-center text-gray-600 hover:text-gray-900 transition-colors cursor-pointer group focus:outline-none"
            >
              <Mouse
                strokeWidth={1.9}
                className="w-[1.1vw] h-[1.1vw] text-gray-700 transition-transform group-hover:scale-110"
              />
              <span className="text-[0.62vw] font-medium mt-[0.2vw]">Controls</span>
            </button>

            <div className="absolute bottom-[calc(100%+0.7vw)] left-1/2 -translate-x-1/2 pointer-events-none opacity-0 group-hover/nav:opacity-100 group-hover/nav:translate-y-0 translate-y-[0.3vw] transition-all duration-200 z-50 flex flex-col items-center">
              <div className="bg-white border border-gray-200 text-gray-800 px-[0.9vw] py-[0.7vw] rounded-[0.65vw] shadow-xl w-[20vw] min-w-[265px] flex flex-col gap-[0.55vw]">
                <div className="flex items-center justify-between border-b border-gray-100 pb-[0.35vw]">
                  <span className="text-[0.78vw] font-semibold text-gray-900">Viewport Controls</span>
                  <span className="text-[0.6vw] font-medium px-[0.4vw] py-[0.1vw] rounded-full bg-[#ea543a]/10 text-[#ea543a]">
                    {isModelTab ? "3D Model" : activeLeftTab === "camera" ? "Camera" : "Lighting"}
                  </span>
                </div>

                {/* 3D Model Controls */}
                <div className={`rounded-[0.45vw] p-[0.5vw] border ${isModelTab ? "bg-[#ea543a]/5 border-[#ea543a]/30" : "bg-gray-50/70 border-gray-100"}`}>
                  <div className="text-[0.66vw] font-semibold text-gray-800 mb-[0.3vw]">3D Model Tab</div>
                  <div className="flex flex-col gap-[0.25vw] text-[0.64vw] text-gray-600">
                    <div className="flex items-center justify-between gap-[0.5vw]">
                      <span className="flex items-center gap-[0.3vw] font-medium text-gray-800">
                        <Icon icon="lucide:mouse-pointer-click" className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                        Left Drag
                      </span>
                      <span>Select / Move model</span>
                    </div>
                    <div className="flex items-center justify-between gap-[0.5vw]">
                      <span className="flex items-center gap-[0.3vw] font-medium text-gray-800">
                        <Icon icon="lucide:rotate-3d" className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                        Middle Drag
                      </span>
                      <span>Rotate view</span>
                    </div>
                    <div className="flex items-center justify-between gap-[0.5vw]">
                      <span className="flex items-center gap-[0.3vw] font-medium text-gray-800">
                        <Icon icon="lucide:hand" className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                        Right Drag
                      </span>
                      <span>{navMode === "pan" ? "Rotate view" : "Pan view"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-[0.5vw]">
                      <span className="flex items-center gap-[0.3vw] font-medium text-gray-800">
                        <Icon icon="lucide:zoom-in" className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                        Scroll
                      </span>
                      <span>Zoom in / out</span>
                    </div>
                  </div>
                </div>

                {/* Lighting & Camera Controls */}
                <div className={`rounded-[0.45vw] p-[0.5vw] border ${!isModelTab ? "bg-[#ea543a]/5 border-[#ea543a]/30" : "bg-gray-50/70 border-gray-100"}`}>
                  <div className="text-[0.66vw] font-semibold text-gray-800 mb-[0.3vw]">Lighting & Camera Tabs</div>
                  <div className="flex flex-col gap-[0.25vw] text-[0.64vw] text-gray-600">
                    <div className="flex items-center justify-between gap-[0.5vw]">
                      <span className="flex items-center gap-[0.3vw] font-medium text-gray-800">
                        <Icon icon="lucide:rotate-3d" className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                        Left Drag
                      </span>
                      <span>{navMode === "pan" ? "Pan view" : "Rotate view"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-[0.5vw]">
                      <span className="flex items-center gap-[0.3vw] font-medium text-gray-800">
                        <Icon icon="lucide:hand" className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                        Right Drag
                      </span>
                      <span>{navMode === "pan" ? "Rotate view" : "Pan view"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-[0.5vw]">
                      <span className="flex items-center gap-[0.3vw] font-medium text-gray-800">
                        <Icon icon="lucide:zoom-in" className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                        Scroll / Middle
                      </span>
                      <span>Zoom in / out</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="w-0 h-0 border-x-[0.45vw] border-x-transparent border-t-[0.5vw] border-t-white"></div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

