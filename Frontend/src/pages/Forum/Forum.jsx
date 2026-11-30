// Frontend/src/pages/Forum/Forum.jsx
import React, { useMemo, useState } from 'react';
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
  Lightbulb,
  HelpCircle,
  ShieldCheck,
  Check
} from 'lucide-react';
import ForumSidebar from './ForumSidebar';
import PostCard from './PostCard';
import CreatePostModal from './CreatePostModal';
import PostDetailView from './PostDetailView';
import CustomDropdown from '../../components/CustomDropdown';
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
    loadPosts,
    handleSelectPost,
    handleBackToList,
    handleCreatePost,
    handleToggleVote,
    handleAddComment,
    handleDeletePost
  } = useForum();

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
    <div className="flex flex-col min-h-screen w-full bg-[#fcfcfc] overflow-y-auto select-none font-sans">
      {/* 1. Header Banner with #F3F3F3 background */}
      <section className="w-full bg-[#F3F3F3] border-b border-stone-200/60 pt-8 sm:pt-10 pb-12 sm:pb-14 px-4 sm:px-8 lg:px-14">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          {/* Left Text */}
          <div className="max-w-xl text-center md:text-left">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-stone-900 tracking-tight leading-tight">
              Forum Highlights
            </h1>
            <p className="mt-3 text-xs sm:text-sm text-stone-500 leading-relaxed max-w-lg">
              Ask questions, share suggestions, and get official responses from the FlipiBook team. Explore answered questions, discover helpful solutions, and learn more about FlipiBook's features and tools—all in one place.
            </p>
          </div>

          {/* Right Hero Image from src-assets-forum-inside forum-img */}
          <div className="w-full max-w-[280px] sm:max-w-[340px] md:max-w-[380px] lg:max-w-[420px] flex justify-center md:justify-end">
            <img 
              src={forumImg} 
              alt="Forum Highlights Illustration" 
              className="w-full h-auto object-contain drop-shadow-sm select-none pointer-events-none"
            />
          </div>
        </div>
      </section>

      {/* 2. Four Stats Metrics Floating Bar - directly below header banner */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-14 -mt-7 sm:-mt-8 relative z-20">
        <div className="bg-white rounded-2xl border border-stone-200/90 shadow-sm px-4 sm:px-6 py-4 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-stone-200 gap-y-4 lg:gap-y-0">
          {/* Members */}
          <div className="flex items-center gap-3.5 px-3 sm:px-5">
            <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <Users className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-bold text-stone-900 leading-tight">2,348</div>
              <div className="text-[11px] sm:text-xs text-stone-400 font-normal mt-0.5">Members</div>
            </div>
          </div>

          {/* Discussions */}
          <div className="flex items-center gap-3.5 px-3 sm:px-5 pt-3 lg:pt-0">
            <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <MessageSquare className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-bold text-stone-900 leading-tight">731</div>
              <div className="text-[11px] sm:text-xs text-stone-400 font-normal mt-0.5">Discussions</div>
            </div>
          </div>

          {/* Replies */}
          <div className="flex items-center gap-3.5 px-3 sm:px-5 pt-3 lg:pt-0">
            <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <MessageCircle className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-bold text-stone-900 leading-tight">4,562</div>
              <div className="text-[11px] sm:text-xs text-stone-400 font-normal mt-0.5">Replies</div>
            </div>
          </div>

          {/* Contributors */}
          <div className="flex items-center gap-3.5 px-3 sm:px-5 pt-3 lg:pt-0">
            <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center text-[#ec5137] shrink-0">
              <TrendingUp className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-bold text-stone-900 leading-tight">98</div>
              <div className="text-[11px] sm:text-xs text-stone-400 font-normal mt-0.5">Contributors</div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Section Title: Explore Questions & Answers */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-14 pt-8 pb-3">
        <h2 className="text-base sm:text-lg font-bold text-stone-900">
          Explore Questions & Answers
        </h2>
        <p className="text-xs text-stone-400 mt-0.5">
          Search existing questions, explore helpful answers, or share your queries and suggestions with the FlipiBook team.
        </p>
      </section>

      {/* 4. Search Bar & + Create New Post Button */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-14 pb-5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search Discussions, topics or Questions...."
              className="w-full pl-10 pr-9 py-2.5 bg-white border border-stone-200/90 rounded-xl text-xs sm:text-sm text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#ec5137] shadow-2xs transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs p-0.5 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* + Create New Post Button */}
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-[#ec5137] hover:bg-[#d9442b] transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs shrink-0"
          >
            <Plus size={16} />
            <span>Create New Post</span>
          </button>
        </div>
      </section>

      {/* 5. Main Body: Sidebar + Posts Feed Area */}
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-14 pb-8 flex-1 flex flex-col md:flex-row gap-6 items-start">
        {/* Left Sidebar */}
        <div className="hidden md:block flex-shrink-0">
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
          <div className="flex-1 w-full bg-white rounded-2xl border border-stone-200 p-4 sm:p-6 shadow-2xs">
            <PostDetailView
              post={activePost}
              allPosts={posts}
              onBack={handleBackToList}
              onAddUserComment={handleAddComment}
              onToggleSameQuestion={handleToggleVote}
              onDeletePost={handleDeletePost}
              currentUserId={currentUserId}
              currentUser={currentUser}
            />
          </div>
        ) : (
          <div className="flex-1 w-full min-w-0 space-y-4">
            {/* Filter Pills & Sort Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
              {/* Category Pills: All Discussions | Suggestions | Questions */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('all');
                    setCurrentPage(1);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-all ${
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
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-all ${
                    typeFilter === 'suggestions'
                      ? 'bg-[#ec5137] text-white shadow-2xs font-semibold'
                      : 'bg-transparent text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  Suggestions
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('questions');
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-all ${
                    typeFilter === 'questions'
                      ? 'bg-[#ec5137] text-white shadow-2xs font-semibold'
                      : 'bg-transparent text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  Questions
                </button>
              </div>

              {/* Sort by Dropdown */}
              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                <span className="text-xs text-stone-500 font-medium">Sort by</span>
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
                  width="w-[130px]"
                  buttonClassName="!py-1 !px-2.5 !bg-transparent !border-stone-200 text-xs rounded-lg text-stone-700 !shadow-none font-medium"
                  itemClassName="hover:!bg-stone-100 !text-stone-700 font-normal"
                />
              </div>
            </div>

            {/* Discussions List */}
            <div className="space-y-3.5">
              {isLoading ? (
                <div className="py-20 text-center text-stone-500 bg-white rounded-2xl border border-stone-200/80">
                  <Loader2 size={26} className="animate-spin text-[#ec5137] mx-auto mb-3" />
                  <p className="text-xs font-semibold text-stone-700">Loading discussions...</p>
                </div>
              ) : loadError ? (
                <div className="py-12 text-center bg-white rounded-2xl border border-red-100 p-6">
                  <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-2">
                    <AlertCircle size={20} />
                  </div>
                  <h3 className="text-xs font-semibold text-stone-900">Failed to connect to forum server</h3>
                  <p className="text-xs text-stone-500 mt-1">{loadError}</p>
                  <button
                    onClick={loadPosts}
                    className="mt-3 px-4 py-1.5 text-xs font-semibold text-white bg-[#ec5137] hover:bg-[#d9442b] rounded-lg cursor-pointer"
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
                  />
                ))
              ) : (
                <div className="py-16 text-center text-stone-500 bg-white rounded-2xl border border-stone-200/80 p-8">
                  <div className="w-12 h-12 rounded-xl bg-orange-50 text-[#ec5137] flex items-center justify-center mx-auto mb-3 border border-orange-100">
                    <Inbox size={22} />
                  </div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    No discussions found
                  </h3>
                  <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
                    {searchQuery 
                      ? `No results matching "${searchQuery}".` 
                      : `No posts available under this filter.`}
                  </p>
                  <button
                    onClick={() => setIsCreateModalOpen(true)}
                    className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#ec5137] hover:bg-[#d9442b] transition-all cursor-pointer shadow-xs"
                  >
                    Create the first post
                  </button>
                </div>
              )}
            </div>

            {/* Pagination Controls */}
            {!isLoading && !loadError && totalPages > 1 && (
              <div className="flex items-center justify-end pt-5 pb-2">
                <div className="inline-flex items-center gap-1.5 bg-transparent">
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const pageNum = idx + 1;
                    const isActive = currentPage === pageNum;
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-medium transition-colors cursor-pointer ${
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
                      className="px-2.5 h-7 rounded-md border border-stone-200 bg-white flex items-center justify-center text-xs font-normal text-stone-600 hover:bg-stone-50 transition-colors cursor-pointer"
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
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-14 pb-12">
        <div className="bg-[#FFF8F7] border border-[#FEECEB] rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 sm:gap-8">
          {/* Left Title & Description */}
          <div className="max-w-md">
            <div className="w-10 h-10 rounded-xl bg-white border border-rose-100 flex items-center justify-center text-[#ec5137] mb-3 shadow-2xs">
              <ShieldCheck className="w-5 h-5 text-[#ec5137]" />
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
              Community Guidelines
            </h3>
            <p className="mt-2 text-xs sm:text-sm text-stone-500 leading-relaxed">
              Help us keep the forum friendly, useful, and productive for everyone.
            </p>
          </div>

          {/* Vertical divider on desktop */}
          <div className="hidden lg:block w-[1px] h-28 bg-[#FDD9D7]" />

          {/* Right Rules 2-column checklist */}
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5 text-xs sm:text-[13px] text-stone-700">
            {/* Rule 1 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span>Be respectful and welcoming.</span>
            </div>

            {/* Rule 2 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span>Provide clear details when asking questions.</span>
            </div>

            {/* Rule 3 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span>Keep discussions relevant to FlipiBook.</span>
            </div>

            {/* Rule 4 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span>Avoid posting duplicate questions or suggestions.</span>
            </div>

            {/* Rule 5 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span>Search before creating a new topic.</span>
            </div>

            {/* Rule 6 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span>Use appropriate categories for your posts.</span>
            </div>

            {/* Rule 7 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span>Avoid sharing sensitive or private data.</span>
            </div>

            {/* Rule 8 */}
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-full bg-[#ec5137]/10 flex items-center justify-center text-[#ec5137] shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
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
