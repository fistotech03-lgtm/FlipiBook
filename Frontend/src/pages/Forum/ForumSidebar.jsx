// Frontend/src/pages/Forum/ForumSidebar.jsx
import React from 'react';
import { 
  PanelLeftClose, 
  PanelLeftOpen,
  MessageSquare,
  FileText,
  Layout,
  Box,
  User,
  History,
  Bookmark
} from 'lucide-react';
import { Icon } from '@iconify/react';
import { FORUM_MODULES } from './data/forumData';

// Map icons and colors matching screenshot
const getCategoryStyle = (id) => {
  switch (id) {
    case 'all':
      return { 
        icon: MessageSquare, 
        iconColor: 'text-[#ea543f]', 
        iconBg: 'bg-rose-50/80'
      };
    case 'my-flipbooks':
      return { 
        iconify: 'basil:book-open-outline',
        iconColor: 'text-blue-500', 
        iconBg: 'bg-blue-50'
      };
    case 'page-editor':
      return { 
        iconify: 'iconoir:page-edit',
        iconColor: 'text-[#003EBC]', 
        iconBg: 'bg-sky-50'
      };
    case 'customised-editor':
    case 'layout-editor':
      return { 
        icon: Layout, 
        iconColor: 'text-purple-500', 
        iconBg: 'bg-purple-50'
      };
    case '3d-editor':
      return { 
        icon: Box, 
        iconColor: 'text-teal-500', 
        iconBg: 'bg-teal-50'
      };
    case 'converter':
      return { 
        iconify: 'streamline-plump:convert-pdf-1',
        iconColor: 'text-amber-500', 
        iconBg: 'bg-amber-50'
      };
    case 'account-workspace':
      return { 
        icon: User, 
        iconColor: 'text-fuchsia-500', 
        iconBg: 'bg-fuchsia-50'
      };
    default:
      return { 
        icon: FileText, 
        iconColor: 'text-blue-500', 
        iconBg: 'bg-blue-50'
      };
  }
};

export default function ForumSidebar({ 
  selectedModuleId, 
  onSelectModule, 
  isCollapsed, 
  onToggleCollapse, 
  moduleCounts = {},
  activeArea = 'all',
  onSelectArea
}) {
  const allStyle = getCategoryStyle('all');

  return (
    <aside 
      className={`bg-transparent flex flex-col transition-[width,padding] duration-300 ease-in-out flex-shrink-0 select-none text-stone-700 ${
        isCollapsed 
          ? 'w-14 md:w-[3.8vw] p-1 md:p-[0.25vw]' 
          : 'w-full sm:w-56 md:w-[16.5vw]'
      }`}
    >
      {/* Categories Heading */}
      <div className="flex items-center justify-between mb-3 md:mb-[0.75vw] px-1 md:px-[0.25vw]">
        {!isCollapsed && (
          <span className="text-xs md:text-[0.8vw] font-semibold text-stone-800 tracking-tight">
            Categories
          </span>
        )}
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="p-1 md:p-[0.25vw] text-stone-400 hover:text-stone-700 rounded-md transition-colors cursor-pointer ml-auto"
            title={isCollapsed ? "Expand sidebar" : "Minimize sidebar"}
          >
            {isCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5 md:w-[0.95vw] md:h-[0.95vw]" /> : <PanelLeftClose className="w-3.5 h-3.5 md:w-[0.95vw] md:h-[0.95vw]" />}
          </button>
        )}
      </div>

      {/* Categories Cards List */}
      <div className="space-y-3 md:space-y-[0.75vw]">
        {/* All Discussions Card Box */}
        {isCollapsed ? (
          <div
            onClick={() => onSelectArea && onSelectArea('all')}
            className={`w-11 h-11 md:w-[2.8vw] md:h-[2.8vw] mx-auto rounded-lg md:rounded-[0.75vw] flex items-center justify-center transition-all cursor-pointer bg-white ${
              activeArea === 'all'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
            title="All Discussions"
          >
            <div className={`w-7 h-7 md:w-[1.8vw] md:h-[1.8vw] rounded-lg md:rounded-[0.45vw] flex items-center justify-center ${allStyle.iconBg} ${allStyle.iconColor}`}>
              <allStyle.icon className="w-4 h-4 md:w-[1vw] md:h-[1vw]" />
            </div>
          </div>
        ) : (
          <div
            onClick={() => onSelectArea && onSelectArea('all')}
            className={`w-full flex items-center justify-between px-3.5 md:px-[0.9vw] py-3 md:py-[0.72vw] rounded-lg md:rounded-[0.75vw] transition-all text-xs md:text-[0.8vw] cursor-pointer bg-white ${
              activeArea === 'all'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
          >
            <div className="flex items-center gap-3 md:gap-[0.75vw] min-w-0">
              <div className={`w-7 h-7 md:w-[1.8vw] md:h-[1.8vw] rounded-lg md:rounded-[0.45vw] flex items-center justify-center shrink-0 ${allStyle.iconBg} ${allStyle.iconColor}`}>
                <allStyle.icon className="w-4 h-4 md:w-[1vw] md:h-[1vw]" />
              </div>
              <span className={`truncate font-medium ${activeArea === 'all' ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                All Discussions
              </span>
            </div>
            {moduleCounts?.all > 0 && (
              <span className="text-[11px] md:text-[0.72vw] text-stone-400 font-normal">
                {moduleCounts.all}
              </span>
            )}
          </div>
        )}

        {/* Modules List Cards */}
        {FORUM_MODULES.map((module) => {
          const isSelected = activeArea === 'modules' && module.id === selectedModuleId;
          const { icon: ModIcon, iconify, iconColor, iconBg } = getCategoryStyle(module.id);
          const count = moduleCounts[module.id] || 0;
          const displayName = module.id === 'customised-editor' ? 'Layout Editor' : module.name;
          const renderedIcon = iconify
            ? <Icon icon={iconify} className="w-4 h-4 md:w-[1vw] md:h-[1vw]" />
            : <ModIcon className="w-4 h-4 md:w-[1vw] md:h-[1vw]" />;

          if (isCollapsed) {
            return (
              <div
                key={module.id}
                onClick={() => onSelectModule(module.id)}
                className={`w-11 h-11 md:w-[2.8vw] md:h-[2.8vw] mx-auto rounded-lg md:rounded-[0.75vw] flex items-center justify-center transition-all cursor-pointer bg-white ${
                  isSelected 
                    ? 'border-2 border-[#ec5137] shadow-xs' 
                    : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
                }`}
                title={displayName}
              >
                <div className={`w-7 h-7 md:w-[1.8vw] md:h-[1.8vw] rounded-lg md:rounded-[0.45vw] flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}>
                  {renderedIcon}
                </div>
              </div>
            );
          }

          return (
            <div
              key={module.id}
              onClick={() => onSelectModule(module.id)}
              className={`w-full flex items-center justify-between px-3.5 md:px-[0.9vw] py-3 md:py-[0.72vw] rounded-lg md:rounded-[0.75vw] transition-all text-xs md:text-[0.8vw] cursor-pointer bg-white ${
                isSelected 
                  ? 'border-2 border-[#ec5137] shadow-xs' 
                  : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
              }`}
            >
              <div className="flex items-center gap-3 md:gap-[0.75vw] min-w-0">
                <div className={`w-7 h-7 md:w-[1.8vw] md:h-[1.8vw] rounded-lg md:rounded-[0.45vw] flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}>
                  {renderedIcon}
                </div>
                <span className={`truncate font-medium ${isSelected ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                  {displayName}
                </span>
              </div>

              {count > 0 && (
                <span className="text-[11px] md:text-[0.72vw] text-stone-400 font-normal flex-shrink-0">
                  {count}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* My Space Section */}
      <div className="mt-6 md:mt-[1.4vw] mb-3 md:mb-[0.75vw] px-1 md:px-[0.25vw]">
        {!isCollapsed && (
          <span className="text-xs md:text-[0.8vw] font-semibold text-stone-800 tracking-tight">
            My Space
          </span>
        )}
      </div>

      <div className="space-y-3 md:space-y-[0.75vw]">
        {/* My Posts Card */}
        {isCollapsed ? (
          <div
            onClick={() => onSelectArea && onSelectArea('my_posts')}
            className={`w-11 h-11 md:w-[2.8vw] md:h-[2.8vw] mx-auto rounded-lg md:rounded-[0.75vw] flex items-center justify-center transition-all cursor-pointer bg-white ${
              activeArea === 'my_posts'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
            title="My Posts"
          >
            <History className="w-4 h-4 md:w-[1vw] md:h-[1vw] text-stone-500" />
          </div>
        ) : (
          <div
            onClick={() => onSelectArea && onSelectArea('my_posts')}
            className={`w-full flex items-center justify-between px-3.5 md:px-[0.9vw] py-3 md:py-[0.72vw] rounded-lg md:rounded-[0.75vw] transition-all text-xs md:text-[0.8vw] cursor-pointer bg-white ${
              activeArea === 'my_posts'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
          >
            <div className="flex items-center gap-3 md:gap-[0.75vw] min-w-0">
              <div className="w-7 h-7 md:w-[1.8vw] md:h-[1.8vw] rounded-lg md:rounded-[0.45vw] flex items-center justify-center shrink-0 bg-stone-50 text-stone-500">
                <History className="w-4 h-4 md:w-[1vw] md:h-[1vw]" />
              </div>
              <span className={`truncate font-medium ${activeArea === 'my_posts' ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                My Posts
              </span>
            </div>
            {moduleCounts?.myPostsCount > 0 && (
              <span className="text-[11px] md:text-[0.72vw] text-stone-400 font-normal">
                {moduleCounts.myPostsCount}
              </span>
            )}
          </div>
        )}

        {/* Saved Discussion Card */}
        {isCollapsed ? (
          <div
            onClick={() => onSelectArea && onSelectArea('favourites')}
            className={`w-11 h-11 md:w-[2.8vw] md:h-[2.8vw] mx-auto rounded-lg md:rounded-[0.75vw] flex items-center justify-center transition-all cursor-pointer bg-white ${
              activeArea === 'favourites'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
            title="Saved Discussion"
          >
            <Bookmark className="w-4 h-4 md:w-[1vw] md:h-[1vw] text-[#ec5137] fill-[#ec5137]" />
          </div>
        ) : (
          <div
            onClick={() => onSelectArea && onSelectArea('favourites')}
            className={`w-full flex items-center justify-between px-3.5 md:px-[0.9vw] py-3 md:py-[0.72vw] rounded-lg md:rounded-[0.75vw] transition-all text-xs md:text-[0.8vw] cursor-pointer bg-white ${
              activeArea === 'favourites'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
          >
            <div className="flex items-center gap-3 md:gap-[0.75vw] min-w-0">
              <div className="w-7 h-7 md:w-[1.8vw] md:h-[1.8vw] rounded-lg md:rounded-[0.45vw] flex items-center justify-center shrink-0 bg-rose-50/80 text-[#ec5137]">
                <Bookmark className="w-4 h-4 md:w-[1vw] md:h-[1vw] fill-[#ec5137]" />
              </div>
              <span className={`truncate font-medium ${activeArea === 'favourites' ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                Saved Discussion
              </span>
            </div>
            {moduleCounts?.savedCount > 0 && (
              <span className="text-[11px] md:text-[0.72vw] text-stone-400 font-normal">
                {moduleCounts.savedCount}
              </span>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
