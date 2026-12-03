// Frontend/src/pages/Forum/Forum.jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { 
  Plus, 
  Inbox, 
  AlertCircle, 
  X, 
  Loader2,
  Users,
  MessageSquare,
  MessageCircle,
  TrendingUp,
  Search,
  HelpCircle,
  ShieldCheck,
  Check
} from 'lucide-react';
import { Icon } from '@iconify/react';
import ForumSidebar from './ForumSidebar';
import PostCard from './PostCard';
import CreatePostModal from './CreatePostModal';
import PostDetailView from './PostDetailView';
import CustomDropdown from '../../components/CustomDropdown';
import CustomScrollbar from '../../components/CustomScrollbar';
import Footer from '../Footer';
import { useForum } from './hooks';
import { FORUM_MODULES } from './data/forumData';
import forumImg from '../../assets/forum/forum-img.webp';

export default function Forum() {
  const {
    posts,
    isLoading,
    loadError,
    activeArea,
    setActiveArea,
    selectedModuleId,
    setSelectedModuleId,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isMobileDrawerOpen,
    setIsMobileDrawerOpen,
    sortOrder,
    setSortOrder,
    searchQuery,
    setSearchQuery,
    isCreateModalOpen,
    setIsCreateModalOpen,
    selectedPostId,
    activePost,
    currentUser,
    currentUserId,
    moduleCounts,
    forumStats,
    loadPosts,
    handleSelectPost,
    handleBackToList,
    handleCreatePost,
    handleToggleVote,
    handleToggleSave,
    handleAddComment,
    handleDeletePost
  } = useForum();

  const sidebarRef = useRef(null);
  const [sidebarHeight, setSidebarHeight] = useState(null);

  useEffect(() => {
    const el = sidebarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateHeight = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setSidebarHeight(Math.round(h));
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Sub-filter tabs inside feed (All | Suggestions | Questions)
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'suggestions' | 'questions'
  const [filterDropdown, setFilterDropdown] = useState('All'); // 'All' | 'Answered' | 'Unanswered'
  const [sortDropdown, setSortDropdown] = useState('Newest First'); // 'Newest First' | 'Most Popular' | 'Recently Updated'
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  const activeModule = useMemo(() => {
    return FORUM_MODULES.find(m => m.id === selectedModuleId) || FORUM_MODULES[0];
  }, [selectedModuleId]);

  const onSelectModuleFromSidebar = (modId) => {
    setSelectedModuleId(modId);
    setActiveArea('modules');
    setSearchQuery('');
    setCurrentPage(1);
    handleBackToList();
  };

  const onSelectAreaFromSidebar = (area) => {
    setActiveArea(area);
    setSearchQuery('');
    setCurrentPage(1);
    handleBackToList();
  };

  // Filter posts according to type filter, status filter, and sort
  const filteredPosts = useMemo(() => {
    let result = [...posts];

    // Filter by type: 'suggestions' or 'questions'
    if (typeFilter === 'suggestions') {
      result = result.filter(p => p.postType === 'suggestion');
    } else if (typeFilter === 'questions') {
      result = result.filter(p => p.postType !== 'suggestion');
    }

    // Filter by dropdown status (Answered / Unanswered)
    if (filterDropdown === 'Answered') {
      result = result.filter(p => p.adminReply || p.status === 'answered' || (Array.isArray(p.comments) && p.comments.length > 0));
    } else if (filterDropdown === 'Unanswered') {
      result = result.filter(p => !p.adminReply && p.status !== 'answered');
    }

    // Sort order
    if (sortDropdown === 'Most Popular') {
      result.sort((a, b) => (b.viewsCount || b.sameQuestionCount || 0) - (a.viewsCount || a.sameQuestionCount || 0));
    } else if (sortDropdown === 'Newest First' || sortDropdown === 'Newest') {
      result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sortDropdown === 'Recently Updated') {
      result.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
    }

    return result;
  }, [posts, typeFilter, filterDropdown, sortDropdown]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / itemsPerPage));
  const paginatedPosts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredPosts.slice(start, start + itemsPerPage);
  }, [filteredPosts, currentPage, itemsPerPage]);

  return (
    <div className="flex flex-col min-h-[93vh] w-full bg-[#fcfcfc] overflow-x-hidden select-none font-sans">
      {/* 1. Header Banner with #F3F3F3 background */}
      <section className="w-full bg-[#F3F3F3] border-b border-stone-200/60 px-4 sm:px-6 md:px-[5vw] overflow-hidden">
        <div className="max-w-[85vw] mx-auto flex flex-col md:flex-row items-center justify-between gap-6 md:gap-[3vw]">
          {/* Left Text */}
          <div className="w-full md:max-w-[44vw] space-y-3 md:space-y-[1.3vh] py-4 md:py-[2.5vh] text-center md:text-left">
            <h1 className="text-3xl sm:text-4xl md:text-[2.9vw] font-semibold md:font-normal text-stone-900 tracking-tight leading-tight">
              Forum Highlights
            </h1>
            <p className="text-xs sm:text-sm md:text-[0.85vw] text-stone-500 leading-relaxed max-w-lg md:max-w-[36vw]">
              Ask questions, share suggestions, and get official responses from the FlipiBook team. Explore answered questions, discover helpful solutions, and learn more about FlipiBook's features and tools—all in one place.
            </p>
            <div className="w-14 md:w-[6vw] h-1 md:h-[0.3vh] min-h-[2px] bg-stone-800 rounded-full mt-3 md:mt-[1.3vh] mx-auto md:mx-0" />
          </div>

          {/* Right Hero Image from src-assets-forum-inside forum-img */}
          <div className="relative flex justify-center md:justify-end self-center md:self-end">
            <img 
              src={forumImg} 
              alt="Forum Highlights Illustration" 
              className="h-[180px] sm:h-[220px] md:h-[27vh] max-h-[290px] w-auto object-contain object-bottom shrink-0 block drop-shadow-sm select-none pointer-events-none"
            />
          </div>
        </div>
      </section>

      {/* 2. Four Stats Metrics Box - placed cleanly below header banner */}
      <section className="w-full px-4 md:px-[2.2vw] mt-6 md:mt-[1.5vw] relative z-10">
        <div className="w-full md:max-w-[84vw] mx-auto bg-white rounded-xl md:rounded-[0.75vw] border border-stone-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.05)] px-6 md:px-[2.6vw] py-4 md:py-[1.1vw] grid grid-cols-2 lg:flex lg:items-center lg:justify-between gap-y-5 md:gap-y-[1.2vw] gap-x-4 md:gap-x-[1vw]">
          {/* Members */}
          <div className="flex items-center gap-3.5 md:gap-[0.9vw]">
            <div className="w-10 h-10 md:w-[2.5vw] md:h-[2.5vw] rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <Users className="w-4.5 h-4.5 md:w-[1.1vw] md:h-[1.1vw]" />
            </div>
            <div>
              <div className="text-lg md:text-[1.25vw] font-bold text-stone-900 leading-tight">
                {Number(forumStats?.membersCount || 0).toLocaleString()}
              </div>
              <div className="text-[11px] md:text-[0.75vw] text-stone-400 font-normal mt-0.5 md:mt-[0.15vw]">Members</div>
            </div>
          </div>

          <div className="hidden lg:block w-[1px] h-9 lg:h-[2.2vw] bg-[#ec5137]/55 shrink-0" />

          {/* Discussions */}
          <div className="flex items-center gap-3.5 md:gap-[0.9vw]">
            <div className="w-10 h-10 md:w-[2.5vw] md:h-[2.5vw] rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <MessageSquare className="w-4.5 h-4.5 md:w-[1.1vw] md:h-[1.1vw]" />
            </div>
            <div>
              <div className="text-lg md:text-[1.25vw] font-bold text-stone-900 leading-tight">
                {Number(forumStats?.discussionsCount || 0).toLocaleString()}
              </div>
              <div className="text-[11px] md:text-[0.75vw] text-stone-400 font-normal mt-0.5 md:mt-[0.15vw]">Discussions</div>
            </div>
          </div>

          <div className="hidden lg:block w-[1px] h-9 lg:h-[2.2vw] bg-[#ec5137]/55 shrink-0" />

          {/* Replies */}
          <div className="flex items-center gap-3.5 md:gap-[0.9vw]">
            <div className="w-10 h-10 md:w-[2.5vw] md:h-[2.5vw] rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <MessageCircle className="w-4.5 h-4.5 md:w-[1.1vw] md:h-[1.1vw]" />
            </div>
            <div>
              <div className="text-lg md:text-[1.25vw] font-bold text-stone-900 leading-tight">
                {Number(forumStats?.repliesCount || 0).toLocaleString()}
              </div>
              <div className="text-[11px] md:text-[0.75vw] text-stone-400 font-normal mt-0.5 md:mt-[0.15vw]">Replies</div>
            </div>
          </div>

          <div className="hidden lg:block w-[1px] h-9 lg:h-[2.2vw] bg-[#ec5137]/55 shrink-0" />

          {/* Contributors */}
          <div className="flex items-center gap-3.5 md:gap-[0.9vw]">
            <div className="w-10 h-10 md:w-[2.5vw] md:h-[2.5vw] rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <TrendingUp className="w-4.5 h-4.5 md:w-[1.1vw] md:h-[1.1vw]" />
            </div>
            <div>
              <div className="text-lg md:text-[1.25vw] font-bold text-stone-900 leading-tight">
                {Number(forumStats?.contributorsCount || 0).toLocaleString()}
              </div>
              <div className="text-[11px] md:text-[0.75vw] text-stone-400 font-normal mt-0.5 md:mt-[0.15vw]">Contributors</div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Section Title: Explore Questions & Answers */}
      <section className="w-full px-4 md:px-[4.5vw] pt-8 md:pt-[1.8vw] pb-3 md:pb-[0.7vw]">
        <h2 className="text-base md:text-[1.15vw] font-bold text-stone-900">
          Explore Questions & Answers
        </h2>
        <p className="text-xs md:text-[0.78vw] text-stone-400 mt-0.5 md:mt-[0.2vw]">
          Search existing questions, explore helpful answers, or share your queries and suggestions with the FlipiBook team.
        </p>
      </section>

      {/* 4. Search Bar & + Create New Post Button */}
      <section className="w-full px-4 md:px-[4.5vw] pb-5 md:pb-[1.2vw]">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 md:gap-[0.8vw]">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 md:w-[1vw] md:h-[1vw] absolute left-3.5 md:left-[0.9vw] top-1/2 -translate-y-1/2 text-[#ec5137]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search Discussions, topics or Questions...."
              className="w-full pl-10 md:pl-[2.5vw] pr-9 md:pr-[2vw] py-2.5 md:py-[0.65vw] bg-white border border-stone-200/90 rounded-lg md:rounded-[0.55vw] text-xs md:text-[0.82vw] text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#ec5137] shadow-2xs transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 md:right-[0.8vw] top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs md:text-[0.78vw] p-0.5 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* + Create New Post Button */}
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="px-5 md:px-[1.3vw] py-2.5 md:py-[0.65vw] rounded-lg md:rounded-[0.55vw] text-xs md:text-[0.82vw] font-semibold text-white bg-[#ec5137] hover:bg-[#d9442b] transition-all flex items-center justify-center gap-1.5 md:gap-[0.4vw] cursor-pointer shadow-xs shrink-0"
          >
            <Plus className="w-4 h-4 md:w-[1vw] md:h-[1vw]" />
            <span>Create New Post</span>
          </button>
        </div>
      </section>

      {/* 5. Main Body: Sidebar + Posts Feed Area */}
      <main
        className="w-full px-4 md:px-[4.5vw] pb-8 md:pb-[2vw] flex-1 flex flex-col md:flex-row gap-6 md:gap-[1.5vw] items-start"
        style={sidebarHeight ? { '--forum-sidebar-h': `${sidebarHeight}px` } : undefined}
      >
        {/* Left Sidebar */}
        <div ref={sidebarRef} className="hidden md:block flex-shrink-0">
          <ForumSidebar
            selectedModuleId={selectedModuleId}
            onSelectModule={onSelectModuleFromSidebar}
            activeArea={activeArea}
            onSelectArea={onSelectAreaFromSidebar}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            moduleCounts={moduleCounts}
          />
        </div>

        {/* Mobile Sidebar Drawer */}
        {isMobileDrawerOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div 
              className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs transition-opacity"
              onClick={() => setIsMobileDrawerOpen(false)}
            />
            <div className="relative w-[clamp(260px,75vw,320px)] bg-[#fcfcfc] h-full shadow-2xl flex flex-col z-10 text-stone-800 p-4">
              <div className="pb-3 border-b border-stone-200 flex items-center justify-between mb-3">
                <span className="font-bold text-stone-900 text-sm">Categories</span>
                <button
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="p-1 rounded-lg text-stone-500 hover:text-stone-800 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <ForumSidebar
                  selectedModuleId={selectedModuleId}
                  onSelectModule={(modId) => {
                    onSelectModuleFromSidebar(modId);
                    setIsMobileDrawerOpen(false);
                  }}
                  activeArea={activeArea}
                  onSelectArea={(area) => {
                    onSelectAreaFromSidebar(area);
                    setIsMobileDrawerOpen(false);
                  }}
                  isCollapsed={false}
                  moduleCounts={moduleCounts}
                />
              </div>
            </div>
          </div>
        )}

        {/* Post Detail View Modal / In-place Display */}
        {activePost ? (
          <div className="flex-1 w-full min-w-0 flex flex-col md:h-[var(--forum-sidebar-h)]">
            <PostDetailView
              post={activePost}
              allPosts={posts}
              onBack={handleBackToList}
              onAddUserComment={handleAddComment}
              onToggleSameQuestion={handleToggleVote}
              onToggleSave={handleToggleSave}
              onDeletePost={handleDeletePost}
              currentUserId={currentUserId}
              currentUser={currentUser}
            />
          </div>
        ) : (
          <div className="flex-1 w-full min-w-0 bg-[#F3F3F3] rounded-xl md:rounded-[0.85vw] p-4 md:p-[1.25vw] flex flex-col gap-4 md:gap-[1vw] md:h-[var(--forum-sidebar-h)]">
            {/* Filter Pills & Sort Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 md:gap-[0.8vw] pb-1 md:pb-[0.2vw] shrink-0">
              {/* Category Pills: All Discussions | Suggestions | Questions */}
              <div className="inline-flex items-center gap-1 md:gap-[0.25vw] bg-white rounded-lg md:rounded-[0.65vw] p-1 md:p-[0.25vw] shadow-[0_2px_8px_rgba(0,0,0,0.05)] border border-stone-100 overflow-x-auto no-scrollbar self-start">
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('all');
                    setCurrentPage(1);
                  }}
                  className={`px-3.5 md:px-[0.9vw] py-1.5 md:py-[0.4vw] rounded-md md:rounded-[0.45vw] text-xs md:text-[0.78vw] font-medium cursor-pointer transition-all ${
                    typeFilter === 'all'
                      ? 'bg-[#ec5137] text-white shadow-2xs font-semibold'
                      : 'bg-transparent text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  All Discussions
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('suggestions');
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 md:gap-[0.35vw] px-3.5 md:px-[0.9vw] py-1.5 md:py-[0.4vw] rounded-md md:rounded-[0.45vw] text-xs md:text-[0.78vw] font-medium cursor-pointer transition-all ${
                    typeFilter === 'suggestions'
                      ? 'bg-[#ec5137] text-white shadow-2xs font-semibold'
                      : 'bg-transparent text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Icon icon="humbleicons:bulb" className="w-3.5 h-3.5 md:w-[0.95vw] md:h-[0.95vw]" />
                  Suggestions
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('questions');
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 md:gap-[0.35vw] px-3.5 md:px-[0.9vw] py-1.5 md:py-[0.4vw] rounded-md md:rounded-[0.45vw] text-xs md:text-[0.78vw] font-medium cursor-pointer transition-all ${
                    typeFilter === 'questions'
                      ? 'bg-[#ec5137] text-white shadow-2xs font-semibold'
                      : 'bg-transparent text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5 md:w-[0.95vw] md:h-[0.95vw]" />
                  Questions
                </button>
              </div>

              {/* Sort by Dropdown Pill */}
              <div className="inline-flex items-center gap-2.5 md:gap-[0.65vw] bg-white rounded-lg md:rounded-[0.65vw] px-3.5 md:px-[0.9vw] py-1.5 md:py-[0.35vw] shadow-[0_2px_8px_rgba(0,0,0,0.05)] border border-stone-100 shrink-0 self-end sm:self-auto">
                <div className="flex items-center gap-1.5 md:gap-[0.35vw] text-xs md:text-[0.78vw] text-stone-700 font-medium whitespace-nowrap">
                  <svg
                    className="w-4 h-4 md:w-[1vw] md:h-[1vw] text-[#ec5137] shrink-0"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M7 4v12M7 16l-3-3" />
                    <path d="M13 16V4M13 4l3 3" />
                  </svg>
                  <span>Sort by</span>
                </div>
                <CustomDropdown
                  options={[
                    { value: 'Newest First', label: 'Newest First' },
                    { value: 'Most Popular', label: 'Most Popular' },
                    { value: 'Recently Updated', label: 'Recently Updated' }
                  ]}
                  value={sortDropdown}
                  onChange={(val) => {
                    setSortDropdown(val);
                    setCurrentPage(1);
                  }}
                  align="right"
                  width="w-[128px] md:w-[8.5vw]"
                  buttonClassName="!py-1 md:!py-[0.25vw] !px-3 md:!px-[0.75vw] !bg-white !border-stone-200/80 !rounded-md md:!rounded-[0.45vw] text-xs md:!text-[0.78vw] text-stone-600 !shadow-none font-normal"
                  itemClassName="hover:!bg-stone-100 !text-stone-700 font-normal"
                />
              </div>
            </div>

            {/* Discussions List */}
            <CustomScrollbar width="5px" className="flex-1 min-h-0 md:pr-1 space-y-3.5 md:space-y-[0.85vw]">
              {isLoading ? (
                <div className="py-20 md:py-[5vw] md:h-full flex flex-col items-center justify-center text-center text-stone-500 bg-white rounded-xl md:rounded-[0.75vw] border border-stone-200/80">
                  <Loader2 className="w-6 h-6 md:w-[1.6vw] md:h-[1.6vw] animate-spin text-[#ec5137] mx-auto mb-3 md:mb-[0.7vw]" />
                  <p className="text-xs md:text-[0.8vw] font-semibold text-stone-700">Loading discussions...</p>
                </div>
              ) : loadError ? (
                <div className="py-12 md:py-[3vw] md:h-full flex flex-col items-center justify-center text-center bg-white rounded-xl md:rounded-[0.75vw] border border-red-100 p-6 md:p-[1.5vw]">
                  <div className="w-10 h-10 md:w-[2.5vw] md:h-[2.5vw] rounded-xl md:rounded-[0.65vw] bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-2 md:mb-[0.5vw]">
                    <AlertCircle className="w-5 h-5 md:w-[1.25vw] md:h-[1.25vw]" />
                  </div>
                  <h3 className="text-xs md:text-[0.82vw] font-semibold text-stone-900">Failed to connect to forum server</h3>
                  <p className="text-xs md:text-[0.78vw] text-stone-500 mt-1 md:mt-[0.25vw]">{loadError}</p>
                  <button
                    onClick={loadPosts}
                    className="mt-3 md:mt-[0.75vw] px-4 md:px-[1vw] py-1.5 md:py-[0.4vw] text-xs md:text-[0.78vw] font-semibold text-white bg-[#ec5137] hover:bg-[#d9442b] rounded-lg md:rounded-[0.45vw] cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : paginatedPosts.length > 0 ? (
                paginatedPosts.map((postItem, pIdx) => (
                  <PostCard
                    key={postItem.id || pIdx}
                    post={postItem}
                    onSelectPost={handleSelectPost}
                    onToggleSave={handleToggleSave}
                    currentUserId={currentUserId}
                    currentUser={currentUser}
                  />
                ))
              ) : (
                <div className="py-16 md:py-[4vw] md:h-full flex flex-col items-center justify-center text-center text-stone-500 bg-white rounded-xl md:rounded-[0.75vw] border border-stone-200/80 p-8 md:p-[2vw]">
                  <div className="w-12 h-12 md:w-[3vw] md:h-[3vw] rounded-xl md:rounded-[0.7vw] bg-orange-50 text-[#ec5137] flex items-center justify-center mx-auto mb-3 md:mb-[0.75vw] border border-orange-100">
                    <Inbox className="w-5 h-5 md:w-[1.35vw] md:h-[1.35vw]" />
                  </div>
                  <h3 className="text-sm md:text-[0.95vw] font-semibold text-stone-900">
                    {activeArea === 'favourites' ? 'No saved discussions yet' : 'No discussions found'}
                  </h3>
                  <p className="text-xs md:text-[0.78vw] text-stone-500 mt-1 md:mt-[0.25vw] max-w-sm md:max-w-[24vw] mx-auto">
                    {searchQuery 
                      ? `No results matching "${searchQuery}".` 
                      : activeArea === 'favourites'
                        ? 'Bookmark discussions to save them here for quick access.'
                        : `No posts available under this filter.`}
                  </p>
                  <button
                    onClick={() => setIsCreateModalOpen(true)}
                    className="mt-4 md:mt-[1vw] px-4 md:px-[1.1vw] py-2 md:py-[0.5vw] rounded-xl md:rounded-[0.65vw] text-xs md:text-[0.78vw] font-semibold text-white bg-[#ec5137] hover:bg-[#d9442b] transition-all cursor-pointer shadow-xs"
                  >
                    Create the first post
                  </button>
                </div>
              )}
            </CustomScrollbar>

            {/* Pagination Controls */}
            {!isLoading && !loadError && totalPages > 1 && (
              <div className="flex items-center justify-end pt-3 md:pt-[0.6vw] pb-1 shrink-0">
                <div className="inline-flex items-center gap-1.5 md:gap-[0.4vw] bg-transparent">
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const pageNum = idx + 1;
                    const isActive = currentPage === pageNum;
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        className={`w-7 h-7 md:w-[1.8vw] md:h-[1.8vw] rounded-md md:rounded-[0.35vw] flex items-center justify-center text-xs md:text-[0.78vw] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#ec5137] text-white font-semibold'
                            : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}

                  {currentPage < totalPages && (
                    <button
                      type="button"
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      className="px-2.5 md:px-[0.7vw] h-7 md:h-[1.8vw] rounded-md md:rounded-[0.35vw] border border-stone-200 bg-white flex items-center justify-center text-xs md:text-[0.78vw] font-normal text-stone-600 hover:bg-stone-50 transition-colors cursor-pointer"
                    >
                      Next
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* 6. Community Guidelines Section */}
      <section className="w-full px-4 md:px-[4.5vw] pb-12 md:pb-[2.6vw]">
        <div className="bg-[#FFF8F7] border border-[#FEECEB] rounded-2xl md:rounded-[1vw] p-6 md:p-[1.8vw] flex flex-col lg:flex-row lg:items-center justify-between gap-6 md:gap-[2vw]">
          {/* Left Title & Description */}
          <div className="max-w-md md:max-w-[26vw]">
            <ShieldCheck className="w-8 h-8 md:w-[2.1vw] md:h-[2.1vw] text-[#ec5137] mb-3 md:mb-[0.75vw]" strokeWidth={1.6} />
            <h3 className="text-xl md:text-[1.45vw] font-bold text-stone-900 tracking-tight">
              Community Guidelines
            </h3>
            <p className="mt-2 md:mt-[0.5vw] text-xs md:text-[0.82vw] text-stone-500 leading-relaxed">
              Help us keep the forum friendly, useful, and productive for everyone.
            </p>
          </div>

          {/* Vertical divider on desktop */}
          <div className="hidden lg:block w-[1px] h-28 lg:h-[7vw] bg-[#FDD9D7]" />

          {/* Right Rules 2-column checklist */}
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-x-8 md:gap-x-[2vw] gap-y-3.5 md:gap-y-[0.85vw] text-xs md:text-[0.82vw] text-stone-700">
            {/* Rule 1 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Be respectful and welcoming.</span>
            </div>

            {/* Rule 2 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Provide clear details when asking questions.</span>
            </div>

            {/* Rule 3 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Keep discussions relevant to FlipiBook.</span>
            </div>

            {/* Rule 4 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Avoid posting duplicate questions or suggestions.</span>
            </div>

            {/* Rule 5 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Search before creating a new topic.</span>
            </div>

            {/* Rule 6 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Use appropriate categories for your posts.</span>
            </div>

            {/* Rule 7 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Avoid sharing sensitive or private data.</span>
            </div>

            {/* Rule 8 */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw]">
              <div className="w-4 h-4 md:w-[1.1vw] md:h-[1.1vw] rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 md:w-[0.65vw] md:h-[0.65vw] stroke-[2.5]" />
              </div>
              <span>Follow the FlipiBook team's official guidance.</span>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Footer Component */}
      <Footer />

      {/* Ask Question / Suggestion Modal */}
      <CreatePostModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreatePost}
        targetModuleId={selectedModuleId}
        existingPosts={posts}
      />
    </div>
  );
}
