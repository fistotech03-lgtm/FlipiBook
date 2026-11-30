// Frontend/src/pages/Forum/ForumSidebar.jsx
import React from 'react';
import { 
  PanelLeftClose, 
  PanelLeftOpen,
  MessageSquare,
  BookOpen,
  FileText,
  Layout,
  Box,
  Repeat,
  User,
  History,
  Bookmark
} from 'lucide-react';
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
        icon: BookOpen, 
        iconColor: 'text-blue-500', 
        iconBg: 'bg-blue-50'
      };
    case 'page-editor':
      return { 
        icon: FileText, 
        iconColor: 'text-sky-500', 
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
        icon: Repeat, 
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

// Hardcoded counts matching the design screenshot
const fallbackCounts = {
  all: '1,248',
  'my-flipbooks': '312',
  'page-editor': '286',
  'customised-editor': '164',
  'layout-editor': '164',
  '3d-editor': '97',
  'converter': '154',
  'account-workspace': '154',
  my_posts: '21',
  favourites: '21'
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
          ? 'w-14 sm:w-16 p-1' 
          : 'w-full sm:w-56 md:w-60 lg:w-64'
      }`}
    >
      {/* Categories Heading */}
      <div className="flex items-center justify-between mb-3 px-1">
        {!isCollapsed && (
          <span className="text-xs font-semibold text-stone-800 tracking-tight">
            Categories
          </span>
        )}
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="p-1 text-stone-400 hover:text-stone-700 rounded-md transition-colors cursor-pointer ml-auto"
            title={isCollapsed ? "Expand sidebar" : "Minimize sidebar"}
          >
            {isCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Categories Cards List */}
      <div className="space-y-3">
        {/* All Discussions Card Box */}
        {isCollapsed ? (
          <div
            onClick={() => onSelectArea && onSelectArea('all')}
            className={`w-11 h-11 mx-auto rounded-xl flex items-center justify-center transition-all cursor-pointer bg-white ${
              activeArea === 'all'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
            title="All Discussions"
          >
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${allStyle.iconBg} ${allStyle.iconColor}`}>
              <allStyle.icon className="w-4 h-4" />
            </div>
          </div>
        ) : (
          <div
            onClick={() => onSelectArea && onSelectArea('all')}
            className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition-all text-xs cursor-pointer bg-white ${
              activeArea === 'all'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${allStyle.iconBg} ${allStyle.iconColor}`}>
                <allStyle.icon className="w-4 h-4" />
              </div>
              <span className={`truncate font-medium ${activeArea === 'all' ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                All Discussions
              </span>
            </div>
            <span className="text-[11px] text-stone-400 font-normal">
              {moduleCounts?.all || fallbackCounts.all}
            </span>
          </div>
        )}

        {/* Modules List Cards */}
        {FORUM_MODULES.map((module) => {
          const isSelected = activeArea === 'modules' && module.id === selectedModuleId;
          const { icon: ModIcon, iconColor, iconBg } = getCategoryStyle(module.id);
          const count = moduleCounts[module.id] || fallbackCounts[module.id] || '';
          const displayName = module.id === 'customised-editor' ? 'Layout Editor' : module.name;

          if (isCollapsed) {
            return (
              <div
                key={module.id}
                onClick={() => onSelectModule(module.id)}
                className={`w-11 h-11 mx-auto rounded-xl flex items-center justify-center transition-all cursor-pointer bg-white ${
                  isSelected 
                    ? 'border-2 border-[#ec5137] shadow-xs' 
                    : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
                }`}
                title={displayName}
              >
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}>
                  <ModIcon className="w-4 h-4" />
                </div>
              </div>
            );
          }

          return (
            <div
              key={module.id}
              onClick={() => onSelectModule(module.id)}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition-all text-xs cursor-pointer bg-white ${
                isSelected 
                  ? 'border-2 border-[#ec5137] shadow-xs' 
                  : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}>
                  <ModIcon className="w-4 h-4" />
                </div>
                <span className={`truncate font-medium ${isSelected ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                  {displayName}
                </span>
              </div>

              <span className="text-[11px] text-stone-400 font-normal flex-shrink-0">
                {count}
              </span>
            </div>
          );
        })}
      </div>

      {/* My Space Section */}
      <div className="mt-6 mb-3 px-1">
        {!isCollapsed && (
          <span className="text-xs font-semibold text-stone-800 tracking-tight">
            My Space
          </span>
        )}
      </div>

      <div className="space-y-3">
        {/* My Posts Card */}
        {isCollapsed ? (
          <div
            onClick={() => onSelectArea && onSelectArea('my_posts')}
            className={`w-11 h-11 mx-auto rounded-xl flex items-center justify-center transition-all cursor-pointer bg-white ${
              activeArea === 'my_posts'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
            title="My Posts"
          >
            <History className="w-4 h-4 text-stone-500" />
          </div>
        ) : (
          <div
            onClick={() => onSelectArea && onSelectArea('my_posts')}
            className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition-all text-xs cursor-pointer bg-white ${
              activeArea === 'my_posts'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-stone-50 text-stone-500">
                <History className="w-4 h-4" />
              </div>
              <span className={`truncate font-medium ${activeArea === 'my_posts' ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                My Posts
              </span>
            </div>
            <span className="text-[11px] text-stone-400 font-normal">
              {moduleCounts?.myPostsCount || fallbackCounts.my_posts}
            </span>
          </div>
        )}

        {/* Saved Discussion Card */}
        {isCollapsed ? (
          <div
            onClick={() => onSelectArea && onSelectArea('favourites')}
            className={`w-11 h-11 mx-auto rounded-xl flex items-center justify-center transition-all cursor-pointer bg-white ${
              activeArea === 'favourites'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
            title="Saved Discussion"
          >
            <Bookmark className="w-4 h-4 text-[#ec5137] fill-[#ec5137]" />
          </div>
        ) : (
          <div
            onClick={() => onSelectArea && onSelectArea('favourites')}
            className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition-all text-xs cursor-pointer bg-white ${
              activeArea === 'favourites'
                ? 'border-2 border-[#ec5137] shadow-xs'
                : 'shadow-[0_2px_8px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.09)]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-rose-50/80 text-[#ec5137]">
                <Bookmark className="w-4 h-4 fill-[#ec5137]" />
              </div>
              <span className={`truncate font-medium ${activeArea === 'favourites' ? 'text-stone-900 font-semibold' : 'text-stone-800'}`}>
                Saved Discussion
              </span>
            </div>
            <span className="text-[11px] text-stone-400 font-normal">
              {moduleCounts?.savedCount || fallbackCounts.favourites}
            </span>
          </div>
        )}
      </div>
    </aside>
  );
}
