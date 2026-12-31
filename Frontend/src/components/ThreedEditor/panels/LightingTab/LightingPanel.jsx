import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { Icon } from "@iconify/react";
import ColorPicker from "@shared/color";
import { AxisInput, ToggleSwitch, SCRUB_HOVER_CURSOR, FloatingColorPicker } from "../common/PanelInputs";
import { builtInHdris, fetchHdris } from "../../../../data/hdriData";
import HdriSelectorModal from "../../Components/HdriSelectorModal";
import { useEntitlements } from "../../../../store/hooks";
import { get3dPlanAccess } from "../../../../utils/threedEntitlements";
import PlanLockBanner from "../../Components/PlanLockBanner";
import FloorPresetSelector from "../../Components/FloorPresetSelector";
import { ElementSlider } from '@shared/ui';
import { handleScrubHelper } from '@shared/utils/scrubValue';

// Reusable Slider Component styled with editable Axis-like input pill
const LightingSlider = ({
  label,
  value,
  onChange,
  unit = "%",
  min = 0,
  max = 100,
  step = 1,
}) => {
  const numericValue = typeof value === "number" && !isNaN(value) ? value : min;
  const percentage = Math.max(0, Math.min(100, ((numericValue - min) / (max - min)) * 100));

  const [isFocused, setIsFocused] = useState(false);
  const [inputText, setInputText] = useState(() => String(Math.round(numericValue)));

  useEffect(() => {
    if (!isFocused) {
      setInputText(String(Math.round(numericValue)));
    }
  }, [numericValue, isFocused]);

  const handleInputChange = (e) => {
    const raw = e.target.value;
    setInputText(raw);
    if (raw === "" || raw === "-") return;
    const parsed = parseFloat(raw);
    if (!isNaN(parsed) && isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onChange && onChange(clamped);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    let parsed = parseFloat(inputText);
    if (isNaN(parsed) || !isFinite(parsed)) {
      parsed = numericValue;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setInputText(String(Math.round(clamped)));
    onChange && onChange(clamped);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.target.blur();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const current = parseFloat(inputText) || numericValue;
      const inc = e.shiftKey ? step * 5 : step;
      const next = Math.min(max, current + inc);
      setInputText(String(Math.round(next)));
      onChange && onChange(next);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const current = parseFloat(inputText) || numericValue;
      const dec = e.shiftKey ? step * 5 : step;
      const next = Math.max(min, current - dec);
      setInputText(String(Math.round(next)));
      onChange && onChange(next);
    }
  };

  // Drag scrub support using PageEditor's virtual scrub cursor
  const triggerScrub = (e) => {
    handleScrubHelper(
      e,
      numericValue,
      (rawNext) => {
        const next = Math.max(min, Math.min(max, Math.round(rawNext)));
        setInputText(String(next));
        onChange && onChange(next);
      },
      5,
      { step, precision: 0 }
    );
  };

  const handlePillPointerDown = (e) => {
    if (isFocused) return;
    triggerScrub(e);
  };

  return (
    <div className="flex items-center justify-between gap-[0.5vw] py-[0.15vw]">
      {/* Label */}
      <span
        onPointerDown={triggerScrub}
        style={{ cursor: SCRUB_HOVER_CURSOR }}
        className="text-[0.74vw] font-normal text-gray-800 w-[7.2vw] shrink-0 truncate select-none"
        title="Drag left or right to scrub"
      >
        {label} :
      </span>

      {/* Slider track & thumb */}
      <div className="relative flex-1 flex items-center mx-[0.2vw]">
        <ElementSlider
          min={min}
          max={max}
          step={step}
          value={numericValue}
          onChange={(v) => onChange && onChange(v)}
        />
      </div>

      {/* Editable Value Pill */}
      <div
        className={`w-[3.2vw] h-[1.75vw] bg-white rounded-[0.4vw] flex items-center justify-center shrink-0 border shadow-2xs transition-all px-[0.25vw] ${
          isFocused
            ? "border-[#ea543a] ring-1 ring-[#ea543a]/25"
            : "border-gray-200 hover:border-gray-300"
        }`}
      >
        <input
          type="text"
          value={isFocused ? inputText : `${inputText}${unit}`}
          onFocus={(e) => {
            setIsFocused(true);
            setInputText(String(Math.round(numericValue)));
            e.target.select();
          }}
          onChange={handleInputChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className="w-full bg-transparent text-center text-[0.76vw] font-semibold text-gray-700 outline-none tabular-nums p-0 leading-none cursor-text"
        />
      </div>
    </div>
  );
};

// Base standard studio / daylight / softbox
const BASE_ENVIRONMENT_PRESETS = [
  {
    id: "studio",
    name: "Studio",
    preview: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=300&auto=format&fit=crop&q=60&ixlib=rb-4.0.3",
    envValue: "studio",
  },
  {
    id: "daylight",
    name: "Daylight",
    preview: "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?w=300&auto=format&fit=crop&q=60&ixlib=rb-4.0.3",
    envValue: "builtin_day_outdoor",
  },
  {
    id: "softbox",
    name: "Soft Box",
    preview: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=300&auto=format&fit=crop&q=60&ixlib=rb-4.0.3",
    envValue: "warehouse",
  },
];

export function LightingPanel({
  materialSettings,
  controls,
  onUpdateMaterialSetting,
  updateControl,
}) {
  const currentControls = materialSettings || controls || {};
  const handleUpdate = onUpdateMaterialSetting || updateControl || (() => {});
  const entitlements = useEntitlements();
  const plan3d = useMemo(() => get3dPlanAccess(entitlements), [entitlements]);

  // State for See All environments dropdown / expansion
  const [showAllEnvironments, setShowAllEnvironments] = useState(false);
  const [envFilterCategory, setEnvFilterCategory] = useState("all");

  // State for Color Picker popover
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const envDropdownRef = useRef(null);

  // Close environment modal when clicking outside both trigger and portal modal
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (e.target.closest?.('[data-hdri-modal="true"]')) return;
      if (envDropdownRef.current && !envDropdownRef.current.contains(e.target)) {
        setShowAllEnvironments(false);
      }
    };
    if (showAllEnvironments) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showAllEnvironments]);

  // State for dynamic HDRI list loaded exclusively from backend database API
  const [dynamicHdris, setDynamicHdris] = useState([]);

  useEffect(() => {
    const loadHdris = () => {
      fetchHdris().then((loaded) => {
        if (Array.isArray(loaded)) {
          setDynamicHdris([...loaded]);
        }
      });
    };
    loadHdris();

    const handleLiveSync = (e) => {
      const r = e?.detail?.resource;
      if (r === 'assets3d' || r === 'focus') {
        loadHdris();
      }
    };
    window.addEventListener('flipibook:sync', handleLiveSync);
    return () => window.removeEventListener('flipibook:sync', handleLiveSync);
  }, []);

  const environmentOptions = useMemo(() => [
    ...BASE_ENVIRONMENT_PRESETS,
    ...(dynamicHdris || []).map((hdr) => ({
      id: `builtin_${hdr.id}`,
      name: hdr.name,
      category: hdr.category || "Other",
      preview: hdr.preview,
      file: hdr.file,
      envValue: `builtin_${hdr.id}`,
    })),
  ], [dynamicHdris]);

  const filteredEnvironments = useMemo(() => {
    if (envFilterCategory === "all") return environmentOptions;
    return environmentOptions.filter((opt) => {
      if (envFilterCategory === "Studio") {
        return opt.id === "studio" || opt.id === "softbox" || opt.category === "Indoor";
      }
      if (envFilterCategory === "Outdoor") {
        return opt.id === "daylight" || opt.category === "Day" || opt.category === "Evening";
      }
      if (envFilterCategory === "Night") {
        return opt.category === "Night";
      }
      return true;
    });
  }, [environmentOptions, envFilterCategory]);

  const colorPickerContainerRef = useRef(null);

  // Close color picker on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (e.target?.closest?.('[data-threed-color-picker="true"]')) return;
      if (colorPickerContainerRef.current && !colorPickerContainerRef.current.contains(e.target)) {
        setIsColorPickerOpen(false);
      }
    };
    if (isColorPickerOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isColorPickerOpen]);

  // Multi-light management
  const [activeLightIndex, setActiveLightIndex] = useState(0);
  const [showAdvancedLights, setShowAdvancedLights] = useState(false);

  const LIGHTING_PRESETS = [
    { id: "studio", label: "Studio", color: "#FFFFFF", intensity: 100, shadowDensity: 50, shadowSoftness: 50, position: { x: 10, y: 10, z: 12 } },
    { id: "soft", label: "Soft", color: "#FFFFFF", intensity: 85, shadowDensity: 28, shadowSoftness: 90, position: { x: 6, y: 12, z: 18 } },
    { id: "dramatic", label: "Dramatic", color: "#FFFFFF", intensity: 120, shadowDensity: 85, shadowSoftness: 25, position: { x: 18, y: -6, z: 9 } },
    { id: "warm", label: "Warm", color: "#FFE8C8", intensity: 105, shadowDensity: 55, shadowSoftness: 55, position: { x: 14, y: 6, z: 10 } },
    { id: "cool", label: "Cool", color: "#DCEBFF", intensity: 100, shadowDensity: 45, shadowSoftness: 65, position: { x: -12, y: 10, z: 14 } },
  ];

  const applyLightingPreset = (preset) => {
    const mainLight = {
      id: lightsArray[0]?.id || "light_1",
      enabled: true,
      position: preset.position,
      color: preset.color,
      intensity: preset.intensity,
      shadowDensity: preset.shadowDensity,
      shadowSoftness: preset.shadowSoftness,
      castShadow: true,
    };
    handleUpdate("lights", [mainLight]);
    handleUpdate("lightPosition", preset.position);
    handleUpdate("lightColor", preset.color);
    handleUpdate("lightIntensity", preset.intensity);
    handleUpdate("shadowDensity", preset.shadowDensity);
    handleUpdate("shadowSoftness", preset.shadowSoftness);
    handleUpdate("shadow", preset.shadowDensity);
    handleUpdate("softness", preset.shadowSoftness);
    setActiveLightIndex(0);
  };

  // Fallback / legacy compatibility
  const lightsArray = useMemo(() => {
    if (Array.isArray(currentControls.lights) && currentControls.lights.length > 0) {
      return currentControls.lights;
    }
    return [
      {
        id: "light_1",
        name: "Light 1",
        enabled: true,
        position: currentControls.lightPosition || { x: 0, y: 10, z: 10 },
        color: currentControls.lightColor || "#ffffff",
        intensity: currentControls.lightIntensity ?? 100,
        shadowDensity: currentControls.shadowDensity ?? currentControls.shadow ?? 100,
        shadowSoftness: currentControls.shadowSoftness ?? currentControls.softness ?? 100,
        castShadow: true,
      },
    ];
  }, [currentControls.lights, currentControls.lightPosition, currentControls.lightColor, currentControls.lightIntensity, currentControls.shadowDensity, currentControls.shadow, currentControls.shadowSoftness, currentControls.softness]);

  const activeLight = lightsArray[activeLightIndex] || lightsArray[0] || {};

  // Update a single light's property
  const updateActiveLight = useCallback((key, value) => {
    const updated = lightsArray.map((l, i) => {
      if (i === activeLightIndex) {
        return { ...l, [key]: value };
      }
      return l;
    });
    handleUpdate("lights", updated);

    // Sync legacy properties for Light 1 for backward compatibility
    if (activeLightIndex === 0) {
      if (key === "position") handleUpdate("lightPosition", value);
      if (key === "color") handleUpdate("lightColor", value);
      if (key === "opacity") handleUpdate("lightOpacity", value);
      if (key === "intensity") handleUpdate("lightIntensity", value);
      if (key === "shadowDensity") {
        handleUpdate("shadowDensity", value);
        handleUpdate("shadow", value);
      }
      if (key === "shadowSoftness") {
        handleUpdate("shadowSoftness", value);
        handleUpdate("softness", value);
      }
    }
  }, [lightsArray, activeLightIndex, handleUpdate]);

  // Add a new light (max 3)
  const handleAddLight = () => {
    if (lightsArray.length >= 3) return;
    const nextIdx = lightsArray.length + 1;
    const newLight = {
      id: `light_${Date.now()}`,
      name: `Light ${nextIdx}`,
      enabled: true,
      position: nextIdx === 2 ? { x: -8, y: 8, z: 8 } : { x: 0, y: -10, z: 12 },
      color: "#ffffff",
      intensity: 70,
      shadowDensity: 50,
      shadowSoftness: 80,
      castShadow: false,
    };
    const updated = [...lightsArray, newLight];
    handleUpdate("lights", updated);
    setActiveLightIndex(0);
  };

  // Remove a light (always keep at least 1)
  const handleRemoveLight = (indexToRemove, e) => {
    e.stopPropagation();
    if (lightsArray.length <= 1) return;
    const updated = lightsArray.filter((_, i) => i !== indexToRemove);
    handleUpdate("lights", updated);
    setActiveLightIndex((prev) => Math.min(prev, updated.length - 1));
  };

  // Toggle light enabled state
  const handleToggleLightEnabled = (indexToToggle, e) => {
    if (e && typeof e.stopPropagation === "function") {
      e.stopPropagation();
    }
    const currentList = Array.isArray(currentControls.lights) && currentControls.lights.length > 0
      ? currentControls.lights
      : lightsArray;
    const updated = currentList.map((l, i) => {
      if (i === indexToToggle) {
        const isCurrentEnabled = l.enabled !== false;
        return { ...l, enabled: !isCurrentEnabled };
      }
      return l;
    });
    handleUpdate("lights", updated);
  };

  // Active Light parameters
  const lightColor = activeLight.color || "#ffffff";
  const lightOpacity = activeLight.opacity ?? 100;
  const lightIntensity = activeLight.intensity ?? 100;
  const shadowDensity = activeLight.shadowDensity ?? 100;
  const shadowSoftness = activeLight.shadowSoftness ?? 100;
  const lightPos = activeLight.position || { x: 0, y: 10, z: 10 };
  const posX = lightPos.x ?? 0;
  const posY = lightPos.y ?? 10;
  const posZ = lightPos.z ?? 10;

  // Environment parameters
  const envRotation = currentControls.envRotation ?? 0;
  const envBrightness = currentControls.reflection ?? 18;
  const envBlur = currentControls.worldBlur ?? 0;
  const envOpacity = currentControls.worldOpacity ?? 100;
  const activeEnv = currentControls.environment || "studio";

  // Compass 2D dragging state
  const compassRef = useRef(null);
  const [isDraggingCompass, setIsDraggingCompass] = useState(false);

  // Height slider dragging state
  const heightTrackRef = useRef(null);
  const [isDraggingHeight, setIsDraggingHeight] = useState(false);

  // Compass geometry & calculations (Radius maps to 20 units)
  const MAX_RADIUS_UNITS = 20;
  const compassRadiusNorm = Math.min(1, Math.sqrt(posX * posX + posY * posY) / MAX_RADIUS_UNITS);

  // Percentage from center for the sun icon inside the compass (center is 50%, 50%)
  const sunCompassX = 50 + (posX / MAX_RADIUS_UNITS) * 40;
  const sunCompassY = 50 - (posY / MAX_RADIUS_UNITS) * 40; // inverted Y for screen coords

  // Sun height visual percentage in vertical pill (Z: 1 to 50)
  const MIN_Z = 1;
  const MAX_Z = 50;
  const heightPercent = Math.max(0, Math.min(100, ((posZ - MIN_Z) / (MAX_Z - MIN_Z)) * 100));

  // Compass interaction
  const handleCompassPointer = (e) => {
    if (!compassRef.current) return;
    const rect = compassRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const radius = rect.width / 2;

    const dx = e.clientX - centerX;
    const dy = e.clientY - centerY;

    const maxVisual = radius * 0.85;
    let normX = dx / maxVisual;
    let normY = dy / maxVisual;

    const normDist = Math.sqrt(normX * normX + normY * normY);
    if (normDist > 1 && normDist > 0) {
      normX /= normDist;
      normY /= normDist;
    }

    const newX = Math.round(normX * MAX_RADIUS_UNITS * 10) / 10;
    const newY = Math.round(-normY * MAX_RADIUS_UNITS * 10) / 10;

    updateActiveLight("position", { ...lightPos, x: newX, y: newY });
  };

  useEffect(() => {
    const handleMove = (e) => {
      if (isDraggingCompass) {
        handleCompassPointer(e);
      }
    };
    const handleUp = () => {
      setIsDraggingCompass(false);
    };

    if (isDraggingCompass) {
      window.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [isDraggingCompass, lightPos]);

  // Height slider interaction
  const handleHeightPointer = (e) => {
    if (!heightTrackRef.current) return;
    const rect = heightTrackRef.current.getBoundingClientRect();
    const clickY = e.clientY;
    const bottomY = rect.bottom;
    const height = rect.height;

    const distFromBottom = Math.max(0, Math.min(height, bottomY - clickY));
    const fraction = distFromBottom / height;

    const newZ = Math.round((MIN_Z + fraction * (MAX_Z - MIN_Z)) * 10) / 10;
    updateActiveLight("position", { ...lightPos, z: newZ });
  };

  useEffect(() => {
    const handleMove = (e) => {
      if (isDraggingHeight) {
        handleHeightPointer(e);
      }
    };
    const handleUp = () => {
      setIsDraggingHeight(false);
    };

    if (isDraggingHeight) {
      window.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [isDraggingHeight, lightPos]);

  if (!plan3d.canEditLighting) {
    return (
      <PlanLockBanner
        featureName="Lighting & Environment Settings"
        requiredPlan="Gold"
        currentPlan={plan3d.planName}
      />
    );
  }

  return (
    <div className="flex flex-col gap-[1.1vw] select-none">
      {/* ── 1. SECTION: ENVIRONMENT ── */}
      <div className="flex flex-col gap-[0.6vw] relative">
        {/* Section Header */}
        <div className="flex items-center gap-[0.5vw]">
          <span className="text-[0.85vw] font-semibold text-gray-900">Environment</span>
          <div className="h-[0.08vw] bg-gray-200 flex-1"></div>
        </div>

        {/* Clean Dropdown Selector Bar */}
        <div ref={envDropdownRef} className="relative w-full">
          {/* Main Dropdown Button displaying Active Environment */}
          <button
            type="button"
            onClick={() => setShowAllEnvironments((prev) => !prev)}
            className={`w-full h-[2.8vw] px-[0.6vw] bg-white rounded-[0.45vw] border flex items-center justify-between transition-all cursor-pointer shadow-2xs group ${
              showAllEnvironments
                ? "border-[#ea543a] ring-2 ring-[#ea543a]/20"
                : "border-gray-200 hover:border-gray-300"
            }`}
          >
            {/* Active Thumbnail + Name */}
            <div className="flex items-center gap-[0.6vw] min-w-0">
              <div className="w-[2.7vw] h-[1.8vw] rounded-[0.3vw] overflow-hidden border border-gray-200 shrink-0 bg-gray-100 shadow-2xs">
                <img
                  src={
                    environmentOptions.find(
                      (e) => e.envValue === activeEnv || (e.id === "studio" && activeEnv === "studio")
                    )?.preview || BASE_ENVIRONMENT_PRESETS[0].preview
                  }
                  alt="active env"
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="text-[0.75vw] font-medium text-gray-800 truncate">
                {environmentOptions.find(
                  (e) => e.envValue === activeEnv || (e.id === "studio" && activeEnv === "studio")
                )?.name || "Studio"}
              </span>
            </div>

            {/* Chevron Icon (Clearly visible with strong contrast) */}
            <div className="flex items-center shrink-0">
              <Icon
                icon="heroicons:chevron-up-down-20-solid"
                className={`w-[1.05vw] h-[1.05vw] transition-colors duration-200 ${
                  showAllEnvironments ? "text-[#ea543a]" : "text-gray-600 group-hover:text-gray-900"
                }`}
              />
            </div>
          </button>

          {/* Draggable HDRI Chooser Modal (styled like Materials Modal) */}
          <HdriSelectorModal
            isOpen={showAllEnvironments}
            onClose={() => setShowAllEnvironments(false)}
            environments={environmentOptions}
            activeEnv={activeEnv}
            onSelectEnv={(item) => {
              handleUpdate("environment", item.envValue);
              handleUpdate("customEnvMap", item.file || null);
              setShowAllEnvironments(false);
            }}
          />
        </div>

        {/* Environment Adjustment Sliders */}
        <div className="flex flex-col gap-[0.4vw] mt-[0.3vw]">
          <LightingSlider
            label="Env Rotation"
            value={envRotation}
            onChange={(val) => handleUpdate("envRotation", val)}
            min={0}
            max={360}
            unit="°"
          />
          <LightingSlider
            label="Env Brightness"
            value={envBrightness}
            onChange={(val) => handleUpdate("reflection", val)}
            unit="%"
          />
          <LightingSlider
            label="Environment Blur"
            value={envBlur}
            onChange={(val) => handleUpdate("worldBlur", val)}
            unit="%"
          />
          <LightingSlider
            label="Env Opacity"
            value={envOpacity}
            onChange={(val) => handleUpdate("worldOpacity", val)}
            unit="%"
          />
        </div>
      </div>

      {/* ── 2. SECTION: LIGHTS (STUDIO MULTI-LIGHT CONTROLS) ── */}
      <div className="flex flex-col gap-[0.6vw] mt-[0.2vw]">
        {/* Section Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[0.5vw] flex-1">
            <span className="text-[0.85vw] font-semibold text-gray-900">Lights & Shadows</span>
            <div className="h-[0.08vw] bg-gray-200 flex-1"></div>
          </div>
        </div>

        {/* One-Click Lighting Mood Presets */}
        <div className="grid grid-cols-5 gap-[0.25vw]">
          {LIGHTING_PRESETS.map((preset) => {
            const isMatch =
              (lightsArray.length === 1) &&
              String(lightColor || "").toUpperCase() === preset.color.toUpperCase() &&
              Math.round(lightIntensity) === preset.intensity;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyLightingPreset(preset)}
                className={`py-[0.38vw] px-[0.2vw] rounded-[0.42vw] text-[0.66vw] font-medium border transition-all cursor-pointer truncate ${
                  isMatch
                    ? "bg-[#ea543a]/10 border-[#ea543a] text-[#ea543a]"
                    : "bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-700"
                }`}
                title={`Apply ${preset.label} lighting preset`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Main Light Header (no confusing tab switching) */}
        <div className="flex flex-col gap-[0.45vw]">
          {/* Active Light Status & Actions Sub-bar */}
          <div className="flex items-center justify-between gap-[0.4vw] px-[0.2vw]">
            <div className="flex items-center gap-[0.35vw] min-w-0">
              <span className="text-[0.76vw] font-semibold text-gray-800 whitespace-nowrap">
                Main Light
              </span>
              <span className="text-[0.62vw] font-medium px-[0.38vw] py-[0.06vw] rounded-full bg-[#ea543a]/10 text-[#ea543a] whitespace-nowrap">
                Casts shadows
              </span>
            </div>

            <div className="flex items-center gap-[0.4vw]">
              {/* Toggle Current Light ON/OFF Switch */}
              <div
                className="flex items-center gap-[0.4vw] cursor-pointer select-none"
                onClick={(e) => handleToggleLightEnabled(activeLightIndex, e)}
              >
                <ToggleSwitch
                  checked={activeLight.enabled !== false}
                  onChange={() => handleToggleLightEnabled(activeLightIndex)}
                  title={activeLight.enabled !== false ? "Turn Off this light" : "Turn On this light"}
                />
                <span className={`text-[0.68vw] font-normal ${activeLight.enabled !== false ? "text-gray-700" : "text-gray-400"}`}>
                  {activeLight.enabled !== false ? "Enabled" : "Disabled"}
                </span>
              </div>

              {/* Delete Active Light (only if > 1 light) */}
              {lightsArray.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => handleRemoveLight(activeLightIndex, e)}
                  className="h-[1.55vw] px-[0.35vw] rounded-[0.35vw] bg-white hover:bg-red-50 text-gray-400 hover:text-red-500 border border-gray-200 hover:border-red-200 flex items-center gap-[0.15vw] text-[0.63vw] font-semibold transition-all cursor-pointer shadow-2xs ml-[0.2vw]"
                  title="Remove this light source"
                >
                  <Icon icon="heroicons:trash-20-solid" className="w-[0.75vw] h-[0.75vw]" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Compass & Sun Height Widget for Active Light */}
        <div className="bg-[#fafafa] border border-gray-200/90 rounded-[0.6vw] p-[0.7vw] flex items-center justify-around shadow-2xs relative">
          {/* Compass Disk (2D Plane Position) */}
          <div className="flex flex-col items-center gap-[0.45vw]">
            <div
              ref={compassRef}
              onMouseDown={(e) => {
                setIsDraggingCompass(true);
                handleCompassPointer(e);
              }}
              className="relative w-[8.2vw] h-[8.2vw] rounded-full bg-white border border-gray-200 shadow-inner flex items-center justify-center cursor-crosshair select-none overflow-hidden"
            >
              {/* Polar Compass Rings */}
              <div className="absolute inset-[10%] rounded-full border border-gray-100 pointer-events-none" />
              <div className="absolute inset-[25%] rounded-full border border-gray-100 pointer-events-none" />
              <div className="absolute inset-[40%] rounded-full border border-gray-100 pointer-events-none" />

              {/* Cardinal axis crosshairs */}
              <div className="absolute w-full h-[1px] bg-gray-100 pointer-events-none" />
              <div className="absolute h-full w-[1px] bg-gray-100 pointer-events-none" />

              {/* Cardinal direction labels */}
              <span className="absolute top-[0.25vw] text-[0.55vw] font-bold text-gray-400 select-none pointer-events-none">N</span>
              <span className="absolute bottom-[0.25vw] text-[0.55vw] font-bold text-gray-400 select-none pointer-events-none">S</span>
              <span className="absolute right-[0.35vw] text-[0.55vw] font-bold text-gray-400 select-none pointer-events-none">E</span>
              <span className="absolute left-[0.35vw] text-[0.55vw] font-bold text-gray-400 select-none pointer-events-none">W</span>

              {/* Central Ray line towards sun */}
              <div
                className="absolute left-1/2 top-1/2 h-[1px] bg-amber-400/80 pointer-events-none origin-left"
                style={{
                  width: `${Math.min(100, Math.sqrt((sunCompassX - 50) ** 2 + (sunCompassY - 50) ** 2))}%`,
                  transform: `rotate(${Math.atan2(sunCompassY - 50, sunCompassX - 50)}rad)`
                }}
              />

              {/* Center Model Node */}
              <div className="relative z-2 w-[2.2vw] h-[2.2vw] rounded-[0.35vw] bg-white border border-gray-200 shadow-2xs flex flex-col items-center justify-center pointer-events-none">
                <Icon icon="f7:cube" className="w-[0.9vw] h-[0.9vw] text-gray-600" />
                <span className="text-[0.44vw] font-bold text-gray-500 tracking-wider">MODEL</span>
              </div>

              {/* Sun Node */}
              <div
                className="absolute w-[1.3vw] h-[1.3vw] rounded-full bg-amber-400/25 border border-amber-400/50 flex items-center justify-center z-3 pointer-events-none shadow-sm -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${sunCompassX}%`, top: `${sunCompassY}%` }}
              >
                <Icon icon="solar:sun-2-bold" className="w-[0.9vw] h-[0.9vw] text-amber-500" />
              </div>
            </div>

            <span className="text-[0.72vw] font-medium text-gray-500">Placement</span>
          </div>

          {/* Sun Height Vertical Slider Track */}
          <div className="flex flex-col items-center gap-[0.45vw]">
            <div
              ref={heightTrackRef}
              onMouseDown={(e) => {
                setIsDraggingHeight(true);
                handleHeightPointer(e);
              }}
              className="relative w-[1.8vw] h-[8.2vw] bg-[#fffaf5] border border-amber-200/70 rounded-full flex flex-col items-center justify-end cursor-ns-resize select-none overflow-hidden"
            >
              {/* Sun icon along the vertical track */}
              <div
                className="absolute w-[1.4vw] h-[1.4vw] rounded-full bg-amber-400/25 border border-amber-400/50 flex items-center justify-center shadow-xs -translate-x-1/2 left-1/2 pointer-events-none"
                style={{ bottom: `calc(0.15vw + (100% - 1.7vw) * ${heightPercent / 100})` }}
              >
                <Icon icon="solar:sun-2-bold" className="w-[0.9vw] h-[0.9vw] text-amber-500" />
              </div>
            </div>

            <span className="text-[0.72vw] font-medium text-gray-500">Height</span>
          </div>
        </div>

        {/* Position X, Y, Z Controls */}
        <div className="flex items-center justify-between gap-[0.5vw] mt-[0.2vw]">
          <span className="text-[0.78vw] font-normal text-gray-900 w-[4.5vw] shrink-0">
            Position:
          </span>

          <div className="grid grid-cols-3 gap-[0.35vw] flex-1">
            <AxisInput
              axis="X"
              value={posX}
              onChange={(v) => updateActiveLight("position", { ...lightPos, x: v })}
              step={1}
            />
            <AxisInput
              axis="Y"
              value={posY}
              onChange={(v) => updateActiveLight("position", { ...lightPos, y: v })}
              step={1}
            />
            <AxisInput
              axis="Z"
              value={posZ}
              onChange={(v) => updateActiveLight("position", { ...lightPos, z: v })}
              step={1}
            />
          </div>
        </div>

        {/* Light Color Selector */}
        <div className="flex items-center justify-between gap-[0.5vw] mt-[0.3vw]">
          <span className="text-[0.74vw] font-normal text-gray-700 w-[7.2vw] shrink-0">
            Light Color :
          </span>

          <div className="flex items-center gap-[0.4vw] flex-1 min-w-0" ref={colorPickerContainerRef}>
            {/* Color Swatch */}
            <button
              type="button"
              onClick={() => setIsColorPickerOpen((prev) => !prev)}
              className="w-[2.2vw] h-[1.65vw] rounded-[0.35vw] border border-gray-200/80 shadow-2xs shrink-0 cursor-pointer hover:scale-105 transition-transform"
              style={{ backgroundColor: lightColor }}
              title="Click to change light color"
            />

            {/* Hex and percentage display pill */}
            <div className="flex-1 h-[1.65vw] bg-white border border-gray-200 rounded-[0.35vw] px-[0.55vw] flex items-center justify-between text-[0.72vw] text-gray-800 font-normal">
              <span className="uppercase">{lightColor}</span>
              <span className="text-gray-600 font-normal">{Math.round(lightOpacity)}%</span>
            </div>

            {/* Color Picker Popover */}
            {isColorPickerOpen && (
              <FloatingColorPicker>
                <ColorPicker
                  color={lightColor}
                  disableGradient={true}
                  onChange={(c) => updateActiveLight("color", c)}
                  opacity={lightOpacity}
                  onOpacityChange={(op) => updateActiveLight("opacity", op)}
                  onClose={() => setIsColorPickerOpen(false)}
                />
              </FloatingColorPicker>
            )}
          </div>
        </div>

        {/* Sliders for Active Light */}
        <div className="flex flex-col gap-[0.45vw] mt-[0.2vw]">
          <LightingSlider
            label="Light Intensity"
            value={lightIntensity}
            onChange={(val) => updateActiveLight("intensity", val)}
            unit="%"
          />
          {activeLightIndex === 0 && (plan3d.canUseRealisticShadows ? (
            <>
              <LightingSlider
                label="Shadow Density"
                value={shadowDensity}
                onChange={(val) => updateActiveLight("shadowDensity", val)}
                unit="%"
              />
              <LightingSlider
                label="Shadow Softness"
                value={shadowSoftness}
                onChange={(val) => updateActiveLight("shadowSoftness", val)}
                unit="%"
              />
            </>
          ) : (
            <PlanLockBanner
              compact
              featureName="Realistic Shadow Rendering"
              requiredPlan="Gold"
              currentPlan={plan3d.planName}
            />
          ))}
        </div>

        {/* Advanced Supporting Lights (Collapsed by default for simplicity) */}
        <div className="flex flex-col gap-[0.45vw] mt-[0.35vw] pt-[0.5vw] border-t border-gray-100">
          <button
            type="button"
            onClick={() => setShowAdvancedLights((prev) => !prev)}
            className="flex items-center justify-between w-full text-left py-[0.15vw] cursor-pointer group"
          >
            <span className="text-[0.74vw] font-medium text-gray-600 group-hover:text-gray-900 transition-colors">
              Advanced Lights {lightsArray.length > 1 ? `(${lightsArray.length - 1} active)` : ""}
            </span>
            <Icon
              icon="heroicons:chevron-down-20-solid"
              className={`w-[0.9vw] h-[0.9vw] text-gray-400 transition-transform ${showAdvancedLights ? "rotate-180" : ""}`}
            />
          </button>

          {showAdvancedLights && (
            <div className="flex flex-col gap-[0.45vw]">
              <div className="flex items-center justify-between gap-[0.4vw]">
                <span className="text-[0.63vw] text-gray-500 leading-snug">
                  Supporting lights add brightness only — shadows follow the Main Light.
                </span>
                {lightsArray.length < 3 && (
                  <button
                    type="button"
                    onClick={handleAddLight}
                    className="flex items-center gap-[0.15vw] px-[0.4vw] py-[0.15vw] rounded-[0.35vw] text-gray-600 hover:text-[#ea543a] bg-gray-50 hover:bg-orange-50/50 border border-gray-200 hover:border-orange-200 text-[0.64vw] font-medium transition-all cursor-pointer shrink-0"
                  >
                    <Icon icon="heroicons:plus-20-solid" className="w-[0.7vw] h-[0.7vw] text-[#ea543a]" />
                    <span>Add</span>
                  </button>
                )}
              </div>

              {lightsArray.slice(1).map((light, offsetIdx) => {
              const idx = offsetIdx + 1;
              const isEnabled = light.enabled !== false;
              const label = idx === 1 ? "Fill Light" : idx === 2 ? "Rim Light" : `Light ${idx + 1}`;
              return (
                <div
                  key={light.id || idx}
                  className={`flex flex-col gap-[0.35vw] p-[0.55vw] rounded-[0.5vw] border transition-colors ${
                    isEnabled
                      ? "bg-gray-50/70 border-gray-200/80"
                      : "bg-gray-50/40 border-gray-100 opacity-70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-[0.4vw]">
                    <div className="flex items-center gap-[0.35vw] min-w-0">
                      <span
                        className="w-[0.55vw] h-[0.55vw] rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: isEnabled ? (light.color || "#ffffff") : "#d1d5db" }}
                      />
                      <span className="text-[0.72vw] font-medium text-gray-800 truncate">
                        {label}
                      </span>
                    </div>
                    <div className="flex items-center gap-[0.35vw] shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleToggleLightEnabled(idx, e)}
                        className={`relative w-[2vw] h-[1.05vw] rounded-full transition-colors cursor-pointer ${
                          isEnabled ? "bg-[#ea543a]" : "bg-gray-300"
                        }`}
                        title={isEnabled ? `Disable ${label}` : `Enable ${label}`}
                      >
                        <span
                          className={`absolute top-[0.12vw] w-[0.8vw] h-[0.8vw] rounded-full bg-white shadow-xs transition-transform ${
                            isEnabled ? "left-[1.05vw]" : "left-[0.12vw]"
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleRemoveLight(idx, e)}
                        className="w-[1.35vw] h-[1.35vw] rounded-[0.3vw] text-gray-400 hover:text-red-500 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                        title={`Remove ${label}`}
                      >
                        <Icon icon="solar:trash-bin-trash-linear" className="w-[0.85vw] h-[0.85vw]" />
                      </button>
                    </div>
                  </div>

                  {isEnabled && (
                    <LightingSlider
                      label="Intensity"
                      value={light.intensity ?? 70}
                      onChange={(val) => {
                        const updated = lightsArray.map((item, i) =>
                          i === idx ? { ...item, intensity: val } : item
                        );
                        handleUpdate("lights", updated);
                      }}
                      unit="%"
                    />
                  )}
                </div>
              );
            })}
            </div>
          )}
        </div>
      </div>

      {/* ── 3. SECTION: FLOOR & REFLECTION ── */}
      <FloorPresetSelector materialSettings={currentControls} onUpdateMaterialSetting={handleUpdate} />
    </div>
  );
}

export default LightingPanel;
