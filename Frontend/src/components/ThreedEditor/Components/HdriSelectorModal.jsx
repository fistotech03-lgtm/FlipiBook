import React, { useRef, useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@iconify/react";
import { X, Search, Sun } from "lucide-react";
import { resolveUploadsPath } from "../../../utils/assets/assetUtils";

export default function HdriSelectorModal({
  isOpen = false,
  onClose,
  environments = [],
  activeEnv = "studio",
  onSelectEnv,
}) {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const modalRef = useRef(null);
  const isDraggingRef = useRef(false);
  const posRef = useRef({ x: 0, y: 0 });
  const startMouseRef = useRef({ x: 0, y: 0 });
  const startPosRef = useRef({ x: 0, y: 0 });
  const rAFRef = useRef(null);

  const categoryList = useMemo(() => {
    const cats = new Set();
    environments.forEach((env) => {
      const c = String(env?.category || "").trim();
      if (c && c.toLowerCase() !== "all") {
        cats.add(c);
      }
    });
    return ["All", ...Array.from(cats)];
  }, [environments]);

  useEffect(() => {
    if (isOpen) {
      setSearchQuery("");
      if (!categoryList.includes(selectedCategory)) {
        setSelectedCategory("All");
      }
    }
  }, [isOpen, categoryList, selectedCategory]);

  const handleMouseDownHeader = (e) => {
    if (e.target.closest("button") || e.target.closest("input")) return;
    isDraggingRef.current = true;
    startMouseRef.current = { x: e.clientX, y: e.clientY };
    startPosRef.current = { x: posRef.current.x, y: posRef.current.y };
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingRef.current || !modalRef.current) return;
      const dx = e.clientX - startMouseRef.current.x;
      const dy = e.clientY - startMouseRef.current.y;
      posRef.current = {
        x: startPosRef.current.x + dx,
        y: startPosRef.current.y + dy,
      };
      if (rAFRef.current) cancelAnimationFrame(rAFRef.current);
      rAFRef.current = requestAnimationFrame(() => {
        if (modalRef.current) {
          modalRef.current.style.transform = `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`;
        }
      });
    };

    const handleMouseUp = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      if (rAFRef.current) cancelAnimationFrame(rAFRef.current);
    };
  }, []);

  const filteredEnvironments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return environments.filter((item) => {
      const catMatch =
        selectedCategory === "All" ||
        String(item?.category || "").toLowerCase() === selectedCategory.toLowerCase();
      const searchMatch =
        !q ||
        String(item?.name || "").toLowerCase().includes(q) ||
        String(item?.category || "").toLowerCase().includes(q);
      return catMatch && searchMatch;
    });
  }, [environments, selectedCategory, searchQuery]);

  if (!isOpen) return null;

  return createPortal(
    <div
      ref={modalRef}
      data-hdri-modal="true"
      className="fixed w-[28.5vw] min-w-[420px] h-[60vh] max-h-[580px] bg-white rounded-[0.75vw] shadow-[0_12px_45px_rgba(0,0,0,0.16)] border border-gray-300 z-[9999] flex flex-col overflow-hidden font-sans select-none will-change-transform animate-in fade-in zoom-in-95 duration-150"
      style={{
        right: "max(23vw, 310px)",
        top: "5.5vw",
        transform: `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`,
      }}
    >
      {/* Top Drag Bar */}
      <div
        onMouseDown={handleMouseDownHeader}
        className="w-full h-[3vh] min-h-[22px] bg-gradient-to-r from-[#E5E7EB] via-[#F3F4F6] to-[#E5E7EB] border-b border-gray-200/80 rounded-t-[0.75vw] flex items-center justify-center cursor-grab active:cursor-grabbing select-none shadow-xs transition-colors hover:brightness-95 flex-shrink-0"
        title="Drag to move panel"
      >
        <div className="w-[3.5vw] min-w-[36px] h-[0.45vh] min-h-[3px] rounded-full bg-gray-400/80 shadow-xs pointer-events-none" />
      </div>

      {/* Header */}
      <div
        onMouseDown={handleMouseDownHeader}
        className="px-[1.2vw] pt-[0.8vh] pb-[0.55vh] cursor-grab active:cursor-grabbing select-none bg-white shrink-0"
      >
        <div className="flex items-start justify-between">
          <div className="pointer-events-none">
            <div className="flex items-center gap-[0.45vw]">
              <Sun className="w-[1.15vw] h-[1.15vw] text-gray-900" strokeWidth={2} />
              <h2 className="text-[1.12vw] font-bold text-gray-900 leading-tight">
                Environments &amp; HDRI
              </h2>
            </div>
            <p className="text-[0.7vw] text-gray-400 mt-[0.2vh]">
              Choose an HDRI lighting environment for your 3D scene
            </p>
          </div>
          <button
            type="button"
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

      {/* Search Bar */}
      <div className="px-[1.2vw] pt-[0.5vh] pb-[0.7vh] shrink-0">
        <div className="relative flex items-center">
          <Search size="1vw" className="absolute left-[0.75vw] text-gray-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search HDRI..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-[2.4vw] pr-[0.8vw] py-[0.72vh] text-[0.82vw] bg-[#F4F5F6] rounded-[0.45vw] border border-transparent hover:border-gray-200 focus:border-gray-400 focus:bg-white outline-none transition-all text-gray-800 placeholder-gray-400 cursor-text"
          />
        </div>
      </div>

      {/* Main Content: Left Categories + Right HDRI Grid */}
      <div
        className="flex-1 min-h-0 flex overflow-hidden border-t border-gray-100"
        onWheel={(e) => e.stopPropagation()}
      >
        {/* Left Categories Sidebar */}
        <div
          className="w-[8.8vw] min-w-[120px] max-w-[145px] h-full overflow-y-auto overflow-x-hidden overscroll-contain border-r border-gray-200/80 py-[0.5vh] flex flex-col shrink-0 bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden hover:[scrollbar-width:thin] hover:[&::-webkit-scrollbar]:block"
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="flex flex-col gap-[0.25vh] flex-1">
            {categoryList.map((catName) => {
              const isSelected = selectedCategory.toLowerCase() === catName.toLowerCase();
              return (
                <div key={catName} className="relative px-[0.3vw]">
                  <button
                    type="button"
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
            })}
          </div>
        </div>

        {/* Right Scrollable Grid */}
        <div
          className="flex-1 h-full overflow-y-auto overscroll-contain p-[0.8vw] bg-white [scrollbar-width:thin] [scrollbar-color:#d1d5db_transparent]"
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-[0.6vw]">
            <span className="text-[0.82vw] font-bold text-gray-800">{selectedCategory}</span>
            <span className="px-[0.45vw] py-[0.06vw] rounded-full bg-gray-100 text-gray-500 text-[0.68vw] font-semibold tabular-nums">
              {filteredEnvironments.length}
            </span>
          </div>

          {filteredEnvironments.length === 0 ? (
            <div className="h-[75%] flex flex-col items-center justify-center text-center text-gray-400">
              <Sun className="w-[2vw] h-[2vw] mb-[0.4vw] text-gray-300" />
              <p className="text-[0.78vw] font-medium">No HDRI environments found</p>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-x-[0.55vw] gap-y-[0.9vh] shrink-0">
              {filteredEnvironments.map((item) => {
                const isSelected =
                  activeEnv === item.envValue ||
                  (item.id === "studio" && activeEnv === "studio");
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectEnv?.(item);
                    }}
                    className="flex flex-col items-center gap-[0.3vw] group cursor-pointer transition-all"
                  >
                    <div
                      className={`relative w-[4vw] h-[4vw] min-w-[50px] min-h-[50px] rounded-[0.65vw] overflow-hidden border transition-all duration-200 shadow-2xs bg-gray-100 ${
                        isSelected
                          ? "border-[#ea543a] ring-2 ring-[#ea543a]/30"
                          : "border-gray-200 group-hover:border-gray-300 group-hover:scale-105"
                      }`}
                    >
                      {item.preview ? (
                        <img
                          src={resolveUploadsPath(item.preview)}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-400">
                          <Sun className="w-[1.2vw] h-[1.2vw]" />
                        </div>
                      )}
                      {isSelected && (
                        <div className="absolute top-[0.22vw] right-[0.22vw] w-[0.85vw] h-[0.85vw] bg-[#ea543a] rounded-full flex items-center justify-center shadow-xs">
                          <Icon icon="heroicons:check-20-solid" className="w-[0.55vw] h-[0.55vw] text-white" />
                        </div>
                      )}
                    </div>
                    <span
                      className={`text-[0.7vw] font-medium tracking-tight truncate w-full text-center px-[0.1vw] transition-colors ${
                        isSelected
                          ? "text-[#ea543a] font-bold"
                          : "text-gray-600 group-hover:text-gray-900"
                      }`}
                      title={item.name}
                    >
                      {item.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
