import { useState, useEffect, useMemo, useCallback } from 'react';
import { FORUM_MODULES } from '../data/forumData';
import { 
  fetchForumPosts, 
  fetchPostById, 
  createPostApi, 
  toggleVoteApi, 
  toggleSaveApi,
  addCommentApi, 
  deletePostApi 
} from '../../../api/forumApi';
import { useToast } from '../../../components/CustomToast';
import { useAuth } from '../../../context/AuthContext';
import { getUserAvatarColor } from '../../../utils/profile/profileMedia';

export function useForum() {
  const [posts, setPosts] = useState([]);
  const [serverCounts, setServerCounts] = useState(null);
  const [forumStats, setForumStats] = useState({
    membersCount: 0,
    discussionsCount: 0,
    repliesCount: 0,
    contributorsCount: 0
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  
  // Primary Forum Navigation Areas: 'all' | 'modules' | 'my_posts'
  const [activeArea, setActiveArea] = useState('all'); 
  const [selectedModuleId, setSelectedModuleId] = useState('my-flipbooks');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  
  // Sorting: 'newest' | 'updated'
  const [sortOrder, setSortOrder] = useState('newest');
  
  // Search
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Navigation
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [activePost, setActivePost] = useState(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const toast = useToast();
  const { user: currentUser } = useAuth();
  const currentUserId = currentUser?.email || currentUser?.emailId || 'current_user';

  // Central function to load posts from Backend
  const loadPosts = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const queryParams = {
        area: activeArea,
        moduleId: activeArea === 'modules' ? selectedModuleId : undefined,
        sort: sortOrder,
        search: searchQuery.trim() || undefined,
        userEmail: currentUserId
      };
      const res = await fetchForumPosts(queryParams);
      setPosts(res.posts || []);
      if (res.counts) {
        setServerCounts(res.counts);
      }
      if (res.stats) {
        setForumStats({
          membersCount: Number(res.stats.membersCount ?? 0),
          discussionsCount: Number(res.stats.discussionsCount ?? res.stats.total ?? 0),
          repliesCount: Number(res.stats.repliesCount ?? 0),
          contributorsCount: Number(res.stats.contributorsCount ?? 0)
        });
      }
    } catch (err) {
      console.error('[Forum loadPosts error]:', err);
      setLoadError(err.message || 'Failed to load forum discussions from server');
    } finally {
      setIsLoading(false);
    }
  }, [activeArea, selectedModuleId, sortOrder, searchQuery, currentUserId]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  // Load individual post when selected
  useEffect(() => {
    if (!selectedPostId) {
      setActivePost(null);
      return;
    }

    const localMatch = posts.find(p => p.id === selectedPostId);
    if (localMatch) {
      setActivePost(localMatch);
    }

    let isMounted = true;
    setIsLoadingDetail(true);
    fetchPostById(selectedPostId, currentUserId)
      .then(fetchedPost => {
        if (isMounted && fetchedPost) {
          setActivePost(fetchedPost);
          setPosts(prev => prev.map(p => p.id === fetchedPost.id ? fetchedPost : p));
        }
      })
      .catch(err => {
        console.warn('Error fetching post by ID:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoadingDetail(false);
      });

    const refreshPost = () => {
      if (document.visibilityState !== 'visible') return;
      fetchPostById(selectedPostId, currentUserId, { poll: true })
        .then(fetchedPost => {
          if (isMounted && fetchedPost) {
            setActivePost(fetchedPost);
            setPosts(prev => prev.map(p => p.id === fetchedPost.id ? fetchedPost : p));
          }
        })
        .catch(() => {});
    };

    const pollInterval = setInterval(refreshPost, 3000);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [selectedPostId, currentUserId]);

  // Check URL query on initial mount (for direct link sharing)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlPostId = params.get('post');
      if (urlPostId) {
        setSelectedPostId(urlPostId);
      }
    } catch (e) {}
  }, []);

  // Counts of posts per module for sidebar badge
  const moduleCounts = useMemo(() => {
    if (serverCounts) {
      return serverCounts;
    }
    const counts = {};
    FORUM_MODULES.forEach(m => {
      counts[m.id] = posts.filter(p => p.moduleId === m.id).length;
    });
    return counts;
  }, [posts, serverCounts]);

  // Handlers
  const handleSelectPost = (postId) => {
    setSelectedPostId(postId);
    try {
      const url = new URL(window.location);
      url.searchParams.set('post', postId);
      window.history.pushState({}, '', url);
    } catch (e) {}
  };

  const handleBackToList = () => {
    setSelectedPostId(null);
    setActivePost(null);
    try {
      const url = new URL(window.location);
      url.searchParams.delete('post');
      window.history.pushState({}, '', url);
    } catch (e) {}
  };

  const handleCreatePost = async (postData) => {
    try {
      const created = await createPostApi({
        ...postData,
        author: {
          name: currentUser?.name || 'User',
          email: currentUserId,
          avatarColor: getUserAvatarColor(currentUser)
        }
      });
      if (created) {
        setPosts(prev => [created, ...prev]);
        if (toast?.showToast) {
          toast.showToast('Discussion published successfully!', 'success');
        }
        handleSelectPost(created.id);
      }
    } catch (err) {
      if (toast?.showToast) {
        toast.showToast(err.message || 'Failed to create discussion', 'error');
      }
    }
  };

  const handleToggleVote = async (postId) => {
    try {
      const res = await toggleVoteApi(postId, currentUser);
      if (res && res.post) {
        setPosts(prev => prev.map(p => p.id === postId ? res.post : p));
        if (activePost && activePost.id === postId) {
          setActivePost(res.post);
        }
      }
    } catch (err) {
      console.warn('Vote failed:', err);
    }
  };

  const handleToggleSave = async (postId) => {
    try {
      const res = await toggleSaveApi(postId, currentUser || currentUserId);
      if (res && res.success) {
        const updatedSavedBy = res.savedBy || res.post?.savedBy || [];
        if (activeArea === 'favourites' && !res.saved) {
          setPosts(prev => prev.filter(p => p.id !== postId));
        } else {
          setPosts(prev =>
            prev.map(p =>
              p.id === postId
                ? (res.post ? { ...p, ...res.post, savedBy: updatedSavedBy } : { ...p, savedBy: updatedSavedBy })
                : p
            )
          );
        }
        if (activePost && activePost.id === postId) {
          setActivePost(prev =>
            prev
              ? (res.post ? { ...prev, ...res.post, savedBy: updatedSavedBy } : { ...prev, savedBy: updatedSavedBy })
              : prev
          );
        }
        setServerCounts(prev => {
          if (!prev) return prev;
          const delta = res.saved ? 1 : -1;
          return {
            ...prev,
            savedCount: Math.max(0, (prev.savedCount || 0) + delta)
          };
        });
        if (toast?.showToast) {
          toast.showToast(
            res.saved ? 'Discussion saved!' : 'Removed from saved discussions',
            res.saved ? 'success' : 'info'
          );
        }
      }
    } catch (err) {
      console.warn('Save failed:', err);
      if (toast?.showToast) {
        toast.showToast(err.message || 'Failed to save discussion', 'error');
      }
    }
  };

  const handleAddComment = async (postId, commentPayload) => {
    try {
      const normalizedContent =
        typeof commentPayload === 'string'
          ? commentPayload
          : commentPayload?.content || '';
      const normalizedAuthor =
        (typeof commentPayload === 'object' && commentPayload?.author) || {
          name: currentUser?.name || currentUser?.email?.split('@')[0] || 'User',
          email: currentUserId,
          avatarColor: getUserAvatarColor(currentUser)
        };

      const res = await addCommentApi(postId, {
        content: normalizedContent,
        author: normalizedAuthor
      });

      if (res) {
        const updatePost = (p) => {
          if (p.id !== postId) return p;
          if (res.post) return res.post;
          if (Array.isArray(res.comments)) return { ...p, comments: res.comments };
          if (res.comment) return { ...p, comments: [...(p.comments || []), res.comment] };
          return p;
        };
        setPosts(prev => prev.map(updatePost));
        if (activePost && activePost.id === postId) {
          setActivePost(prev => (prev ? updatePost(prev) : prev));
        }
      }
      return res;
    } catch (err) {
      if (toast?.showToast) {
        toast.showToast(err.message || 'Failed to add comment', 'error');
      }
      throw err;
    }
  };

  const handleDeletePost = async (postId) => {
    try {
      await deletePostApi(postId, currentUserId);
      setPosts(prev => prev.filter(p => p.id !== postId));
      if (activePost?.id === postId) {
        handleBackToList();
      }
      if (toast?.showToast) {
        toast.showToast('Post removed', 'info');
      }
    } catch (err) {
      if (toast?.showToast) {
        toast.showToast(err.message || 'Failed to delete post', 'error');
      }
    }
  };

  return {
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
    isLoadingDetail,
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
  };
}
