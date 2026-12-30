import React, { useState, useEffect } from 'react';
import { ArrowRight, MoreVertical, Heart, Info, Edit2, Trash2 } from 'lucide-react';
import { Icon } from '@iconify/react';
import { useEntitlements } from '../../store/hooks';
import { get3dPlanAccess } from '../../utils/threedEntitlements';

export default function ThreeDRecentPresets({
  models = [],
  presets = [],
  isLoading = false,
  favorites = new Set(),
  toggleFavorite,
  onViewPreset,
  onAddToFlipbook,
  onLaunchEditor,
  onRename,
  onDelete,
  onViewAll,
  formatModelSize,
  ModelCardPreview,
  isMultipleSelection = false,
  selectedModelIds = [],
  onToggleMultipleSelection,
  onToggleSelectModel,
  onSelectAllModels,
  onBulkDelete
}) {
  const [activeMenuId, setActiveMenuId] = useState(null);
  const entitlements = useEntitlements();
  const plan3d = React.useMemo(() => get3dPlanAccess(entitlements), [entitlements]);
  const [activeTab, setActiveTab] = useState(() =>
    (!models || models.length === 0) && presets && presets.length > 0 ? 'presets' : 'recent'
  );

  // Auto-switch to Free Presets if user has 0 recent models and presets arrive async
  useEffect(() => {
    if ((!models || models.length === 0) && presets && presets.length > 0) {
      setActiveTab('presets');
    }
  }, [models?.length, presets?.length]);

  // Close menu on click outside
  useEffect(() => {
    const handleOutside = (e) => {
      if (!e.target.closest('.preset-more-menu')) {
        setActiveMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const currentList = activeTab === 'presets' ? presets : models;
  const hasItems = Array.isArray(currentList) && currentList.length > 0;
  const displayModels = hasItems ? currentList.slice(0, 5) : [];

  return (
    <div className="w-full min-w-0 flex-1 bg-white py-[1vw] px-[1.5vw] shadow-[0_2px_12px_rgba(15,23,42,0.04)] border-t border-slate-100 flex flex-col select-none overflow-hidden">
      {/* Header Row with Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-[0.8vw] mb-[0.9vw]">
        <div className="flex items-center gap-[0.45vw] bg-slate-100/90 p-[0.25vw] rounded-[0.55vw] border border-slate-200/70">
          <button
            type="button"
            onClick={() => setActiveTab('recent')}
            className={`px-[0.85vw] py-[0.35vw] rounded-[0.42vw] text-[0.78vw] font-semibold transition-all cursor-pointer flex items-center gap-[0.35vw] ${
              activeTab === 'recent'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Recent 3D Models</span>
            <span className={`px-[0.4vw] py-[0.04vw] rounded-full text-[0.65vw] tabular-nums ${
              activeTab === 'recent' ? 'bg-orange-50 text-[#ec5137]' : 'bg-slate-200/70 text-slate-600'
            }`}>
              {models.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('presets')}
            className={`px-[0.85vw] py-[0.35vw] rounded-[0.42vw] text-[0.78vw] font-semibold transition-all cursor-pointer flex items-center gap-[0.35vw] ${
              activeTab === 'presets'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Free Presets</span>
            <span className={`px-[0.4vw] py-[0.04vw] rounded-full text-[0.65vw] tabular-nums ${
              activeTab === 'presets' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200/70 text-slate-600'
            }`}>
              {presets.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-[0.6vw]">
          {activeTab === 'recent' && models.length > 0 && onToggleMultipleSelection && (
            isMultipleSelection ? (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAllModels?.(displayModels.map((m) => m.modelId || m.id))}
                  className="px-[0.7vw] py-[0.3vw] rounded-[0.45vw] text-[0.74vw] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  {displayModels.every((m) => selectedModelIds.includes(m.modelId || m.id)) ? 'Deselect All' : 'Select All'}
                </button>
                <button
                  type="button"
                  disabled={selectedModelIds.length === 0}
                  onClick={onBulkDelete}
                  className="px-[0.75vw] py-[0.3vw] rounded-[0.45vw] text-[0.74vw] font-semibold bg-[#ec5137] text-white hover:bg-[#d4432c] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center gap-[0.3vw]"
                >
                  <Trash2 size="0.8vw" />
                  <span>Delete ({selectedModelIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleMultipleSelection}
                  className="px-[0.7vw] py-[0.3vw] rounded-[0.45vw] text-[0.74vw] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onToggleMultipleSelection}
                className="px-[0.75vw] py-[0.3vw] rounded-[0.45vw] text-[0.74vw] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Select
              </button>
            )
          )}
          {(models.length > 0 || presets.length > 0) && (
            <button
              onClick={onViewAll}
              className="flex items-center gap-[0.35vw] text-[0.8vw] font-bold text-[#ec5137] hover:text-[#d4432c] cursor-pointer transition-colors group"
            >
              <span>View All</span>
              <ArrowRight size="0.9vw" className="group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}
        </div>
      </div>

      {isLoading && !hasItems ? (
        /* Loading State */
        <div className="w-full flex-1 min-h-[11vw] py-[2vw] flex flex-col items-center justify-center text-center rounded-[0.75vw] border border-dashed border-gray-200 bg-slate-50/60">
          <div className="w-[2vw] h-[2vw] border-2 border-gray-200 border-t-[#ec5137] rounded-full animate-spin mb-[0.6vw]" />
          <p className="text-[0.85vw] font-semibold text-slate-600">Loading 3D models...</p>
        </div>
      ) : !hasItems ? (
        /* Empty State */
        <div className="w-full flex-1 min-h-[11vw] py-[2vw] flex flex-col items-center justify-center text-center rounded-[0.75vw] border border-dashed border-gray-200 bg-slate-50/60">
          <div className="w-[2.6vw] h-[2.6vw] rounded-full bg-orange-50 border border-orange-100 flex items-center justify-center mb-[0.55vw] text-[#ea543a]">
            <Icon icon="ph:cube-light" className="w-[1.5vw] h-[1.5vw]" />
          </div>
          <p className="text-[0.88vw] font-bold text-slate-700">
            {activeTab === 'presets' ? 'No Free Presets Available' : 'No Recent 3D Models'}
          </p>
          <p className="text-[0.73vw] text-slate-400 mt-[0.2vw] max-w-[24vw]">
            {activeTab === 'presets'
              ? 'Admin-uploaded 3D preset models will appear here automatically.'
              : 'Your recent models will appear here once you upload a 3D asset, or switch to Free Presets.'}
          </p>
        </div>
      ) : (
        /* Cards Grid */
        <div className="grid grid-cols-5 gap-[0.8vw]">
          {displayModels.map((model) => {
            const id = model.modelId || model.id;
            const isPresetLocked =
              Boolean(model.isPreset) &&
              plan3d.maxFreePresets !== -1 &&
              models.length >= plan3d.maxFreePresets;
            const title = model.displayName || model.name || 'Untitled 3D Model';
            const fileType = (model.type || model.name?.split('.').pop() || 'glb').toUpperCase();
            const sizeMB = formatModelSize ? formatModelSize(model.size) : model.size;
            const createdDate = model.uploadedAt
              ? new Date(model.uploadedAt).toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric'
                })
              : '12 Nov 2026';
            const isFav = favorites?.has ? favorites.has(id) : false;
            const isMenuOpen = activeMenuId === id;
            const isSelected = isMultipleSelection && activeTab === 'recent' && selectedModelIds.includes(id);

            return (
              <div
                key={id || title}
                onClick={() => {
                  if (isMultipleSelection && activeTab === 'recent') {
                    onToggleSelectModel?.(id);
                  }
                }}
                className={`group bg-white rounded-[0.75vw] border transition-all duration-200 flex flex-col justify-between relative ${
                  isMultipleSelection && activeTab === 'recent' ? 'cursor-pointer' : ''
                } ${
                  isSelected
                    ? 'z-20 border-[#ec5137] ring-2 ring-[#ec5137]/20 shadow-md'
                    : isMenuOpen
                      ? 'z-30 ring-1 ring-gray-300 border-gray-200/80'
                      : 'z-10 border-gray-200/80 hover:border-gray-300 hover:shadow-md'
                }`}
              >
                {/* Top Thumbnail Container */}
                <div className="w-full h-[7.5vw] min-h-[110px] rounded-t-[0.75vw] bg-slate-50 border-b border-gray-100 relative flex items-center justify-center overflow-hidden">
                  {isMultipleSelection && activeTab === 'recent' && (
                    <div className="absolute top-[0.5vw] left-[0.5vw] z-20">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        className="w-[1vw] h-[1vw] min-w-[16px] min-h-[16px] accent-[#ec5137] cursor-pointer rounded"
                      />
                    </div>
                  )}
                  {ModelCardPreview && model.url ? (
                    <ModelCardPreview model={model} />
                  ) : model.image ? (
                    <img
                      src={model.image}
                      alt={title}
                      className="w-full h-full object-contain p-[0.4vw] transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-gray-400">
                      <Icon icon="ph:cube-duotone" className="w-[2vw] h-[2vw] text-slate-300 group-hover:text-[#ea543a] transition-colors" />
                    </div>
                  )}

                  {/* Format Badge Top Left (e.g. GLB) */}
                  <div className="absolute top-[0.38vw] left-[0.38vw] flex items-center gap-[0.25vw] pointer-events-none z-10">
                    <span className="bg-black/65 backdrop-blur-xs text-white text-[0.52vw] font-bold px-[0.32vw] py-[0.1vw] rounded-[0.22vw] uppercase">
                      {fileType}
                    </span>
                    {model.isPreset && (
                      <span className="bg-emerald-600/90 backdrop-blur-xs text-white text-[0.52vw] font-bold px-[0.35vw] py-[0.1vw] rounded-[0.22vw] uppercase">
                        Free
                      </span>
                    )}
                  </div>

                  {/* Favorite Heart Top Right */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite && toggleFavorite(id);
                    }}
                    className="absolute top-[0.38vw] right-[0.38vw] w-[1.4vw] h-[1.4vw] rounded-full bg-white/80 backdrop-blur-xs hover:bg-white text-gray-400 hover:text-rose-500 flex items-center justify-center transition-all cursor-pointer shadow-xs z-10"
                    title="Favorite"
                  >
                    <Heart className={`w-[0.75vw] h-[0.75vw] ${isFav ? 'text-rose-500 fill-rose-500' : ''}`} />
                  </button>
                </div>

                {/* Card Main Body */}
                <div className="p-[0.6vw] flex flex-col justify-between flex-1 space-y-[0.45vw]">
                  <div>
                    <div className="flex items-start justify-between gap-[0.35vw]">
                      <h3
                        className="text-[0.76vw] font-bold text-gray-800 line-clamp-1 hover:text-[#ea543a] cursor-pointer transition-colors"
                        onClick={() => {
                          if (isPresetLocked) {
                            window.dispatchEvent(new CustomEvent('entitlement-upgrade-prompt', {
                              detail: {
                                featureLabel: 'More 3D Models',
                                requiredPlan: 'Silver',
                                message: `Your ${plan3d.planName} plan allows 1 3D model, which you have already used. Upgrade to Silver or above to use more models.`
                              }
                            }));
                            return;
                          }
                          onLaunchEditor && onLaunchEditor(id);
                        }}
                        title={title}
                      >
                        {title}
                      </h3>

                      {/* Three Dots More Menu Dropdown */}
                      <div className="relative preset-more-menu shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(isMenuOpen ? null : id);
                          }}
                          className="p-[0.18vw] text-gray-400 hover:text-gray-700 rounded-full hover:bg-gray-100 cursor-pointer transition-colors"
                          title="More options"
                        >
                          <MoreVertical className="w-[0.78vw] h-[0.78vw]" />
                        </button>

                        {isMenuOpen && (
                          <div className="absolute right-[2vw] bottom-[1.6vw] translate-y-full w-[8.5vw] min-w-[8vw] bg-white border border-gray-200/90 rounded-[0.5vw] shadow-2xl py-[0.2vw] z-50">
                            {/* 1. File Info */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(null);
                                onViewPreset && onViewPreset(model);
                              }}
                              className="w-full text-left px-[0.7vw] py-[0.38vw] text-[0.74vw] font-medium text-gray-700 hover:bg-[#fff5f3] hover:text-[#ea543a] flex items-center gap-[0.4vw] cursor-pointer transition-colors"
                            >
                              <Info className="w-[0.8vw] h-[0.8vw]" />
                              <span>File info</span>
                            </button>

                            {/* 2. Rename (only for user's own models) */}
                            {onRename && !model.isPreset && (
                              <button
                                type="button"
                                onClick={(e) => {
                                 e.stopPropagation();
                                  setActiveMenuId(null);
                                  onRename(model);
                                }}
                                className="w-full text-left px-[0.7vw] py-[0.38vw] text-[0.74vw] font-medium text-gray-700 hover:bg-[#fff5f3] hover:text-[#ea543a] flex items-center gap-[0.4vw] cursor-pointer transition-colors"
                              >
                                <Edit2 className="w-[0.8vw] h-[0.8vw]" />
                                <span>Rename</span>
                              </button>
                            )}

                            {/* 3. Delete (only for user's own models) */}
                            {!model.isPreset && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(null);
                                onDelete && onDelete(model);
                              }}
                              className="w-full text-left px-[0.7vw] py-[0.38vw] text-[0.74vw] font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-[0.4vw] cursor-pointer transition-colors border-t border-gray-100"
                            >
                              <Trash2 className="w-[0.8vw] h-[0.8vw]" />
                              <span>Delete</span>
                            </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Metadata (e.g., 2.44 MB • 12 Nov 2026) */}
                    <p className="text-[0.68vw] text-gray-400 font-medium mt-[0.15vw]">
                      {[sizeMB, createdDate].filter(Boolean).join(' • ') || 'WebGL Model'}
                    </p>
                  </div>

                  {/* Bottom Action Button: Open 3D Editor */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isPresetLocked) {
                        window.dispatchEvent(new CustomEvent('entitlement-upgrade-prompt', {
                          detail: {
                            featureLabel: 'More 3D Models',
                            requiredPlan: 'Silver',
                            message: `Your ${plan3d.planName} plan allows 1 3D model, which you have already used. Upgrade to Silver or above to use more models.`
                          }
                        }));
                        return;
                      }
                      onLaunchEditor && onLaunchEditor(id);
                    }}
                    className="w-full py-[0.38vw] rounded-[0.45vw] bg-[#fff5f3] hover:bg-[#ea543a] text-[#ea543a] hover:text-white text-[0.74vw] font-semibold transition-all flex items-center justify-center gap-[0.3vw] cursor-pointer"
                  >
                    <Icon icon="ph:cube-bold" className="w-[0.8vw] h-[0.8vw]" />
                    <span>Open 3D Editor</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
