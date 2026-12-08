import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  HardDrive,
  Images,
  BookOpen,
  Image as ImageIcon,
  Video,
  Music,
  Film,
  Box,
  Trash2,
  Search,
  RefreshCw,
  Loader2,
  ArrowUpRight,
  ArrowLeft,
  FileText,
  FolderOpen,
  ChevronRight
} from 'lucide-react';
import { useToast } from '../../CustomToast';
import CustomScrollbar from '../../CustomScrollbar';
import AlertModal from '../../AlertModal';
import { formatStorageSize } from '../../../utils/storage/storageValidation';

const CATEGORY_META = [
  {
    id: 'image',
    label: 'Images',
    desc: 'PNG, JPG, WebP, SVG & textures',
    icon: ImageIcon,
    color: 'text-blue-600',
    iconBg: 'bg-blue-50',
    barColor: 'bg-blue-500'
  },
  {
    id: 'video',
    label: 'Videos',
    desc: 'MP4, WebM & MOV clips',
    icon: Video,
    color: 'text-purple-600',
    iconBg: 'bg-purple-50',
    barColor: 'bg-purple-500'
  },
  {
    id: 'audio',
    label: 'Audio',
    desc: 'MP3, WAV & OGG tracks',
    icon: Music,
    color: 'text-amber-600',
    iconBg: 'bg-amber-50',
    barColor: 'bg-amber-500'
  },
  {
    id: 'gif',
    label: 'GIFs',
    desc: 'Animated GIF stickers & loops',
    icon: Film,
    color: 'text-emerald-600',
    iconBg: 'bg-emerald-50',
    barColor: 'bg-emerald-500'
  },
  {
    id: '3d',
    label: '3D Models',
    desc: 'GLB & GLTF 3D assets',
    icon: Box,
    color: 'text-[#F05338]',
    iconBg: 'bg-orange-50',
    barColor: 'bg-[#FF5733]'
  }
];

const formatDateShort = (dateValue) => {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function Storage() {
  const navigate = useNavigate();
  const toast = useToast();
  const backendUrl = import.meta.env.VITE_BACKEND_URL || '';

  // Views: 'overview' | 'books'
  const [activeView, setActiveView] = useState('overview');
  const [loading, setLoading] = useState(true);

  // Books screen states
  const [bookSearch, setBookSearch] = useState('');
  const [bookSort, setBookSort] = useState('size_desc');

  // Data states
  const [planName, setPlanName] = useState('Bronze');
  const [bookStorage, setBookStorage] = useState({ used: 0, total: 100 * 1024 * 1024 });
  const [mediaStorage, setMediaStorage] = useState({ used: 0, total: 100 * 1024 * 1024 });
  const [galleryBreakdown, setGalleryBreakdown] = useState({
    image: { count: 0, bytes: 0 },
    video: { count: 0, bytes: 0 },
    audio: { count: 0, bytes: 0 },
    gif: { count: 0, bytes: 0 },
    '3d': { count: 0, bytes: 0 },
    other: { count: 0, bytes: 0 }
  });
  const [totalGalleryCount, setTotalGalleryCount] = useState(0);
  const [bookBreakdown, setBookBreakdown] = useState([]);

  // Clear category modal states
  const [clearTarget, setClearTarget] = useState(null); // { id, label, count, bytes }
  const [isClearing, setIsClearing] = useState(false);

  const fetchStorageDetails = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${backendUrl}/api/usersetting/storage-details`, {
        withCredentials: true
      });
      if (res.data?.success) {
        const d = res.data;
        setPlanName(d.planName || 'Bronze');
        setBookStorage({
          used: typeof d.usedStorage === 'number' ? d.usedStorage : 0,
          total: typeof d.maxStorage === 'number' ? d.maxStorage : 100 * 1024 * 1024
        });
        setMediaStorage({
          used: typeof d.usedMediaStorage === 'number' ? d.usedMediaStorage : 0,
          total: typeof d.maxMediaStorage === 'number' ? d.maxMediaStorage : 100 * 1024 * 1024
        });
        if (d.galleryBreakdown) {
          setGalleryBreakdown(d.galleryBreakdown);
          const sumCount = Object.values(d.galleryBreakdown).reduce(
            (acc, item) => acc + (Number(item?.count) || 0),
            0
          );
          setTotalGalleryCount(sumCount);
        } else {
          setTotalGalleryCount(Array.isArray(d.galleryAssets) ? d.galleryAssets.length : 0);
        }
        setBookBreakdown(Array.isArray(d.bookBreakdown) ? d.bookBreakdown : []);
        window.dispatchEvent(new CustomEvent('flipibook_storage_updated'));
      }
    } catch (err) {
      console.error('[Settings Storage] Failed to fetch storage details:', err);
      if (toast?.showToast) toast.showToast('Failed to load storage details', 'error');
    } finally {
      setLoading(false);
    }
  }, [backendUrl]);

  useEffect(() => {
    fetchStorageDetails();
  }, [fetchStorageDetails]);

  useEffect(() => {
    const handleLiveSync = (e) => {
      const resource = e?.detail?.resource;
      if (resource === 'plan' || resource === 'storage' || resource === 'focus') {
        fetchStorageDetails();
      }
    };
    window.addEventListener('flipibook:sync', handleLiveSync);
    return () => window.removeEventListener('flipibook:sync', handleLiveSync);
  }, [fetchStorageDetails]);

  const handleConfirmClearCategory = async () => {
    if (!clearTarget) return;
    setIsClearing(true);
    try {
      const res = await axios.post(
        `${backendUrl}/api/usersetting/clear-gallery-category`,
        { category: clearTarget.id },
        { withCredentials: true }
      );
      if (res.data?.success) {
        if (toast?.showToast) {
          toast.showToast(
            clearTarget.id === 'all'
              ? 'All Media Gallery storage cleared'
              : `${clearTarget.label} storage cleared`,
            'success'
          );
        }
        setClearTarget(null);
        await fetchStorageDetails();
        window.dispatchEvent(new CustomEvent('flipibook_storage_updated'));
      } else {
        if (toast?.showToast) toast.showToast(res.data?.message || 'Failed to clear storage', 'error');
      }
    } catch (err) {
      console.error('[Settings Storage] Error clearing category:', err);
      if (toast?.showToast) toast.showToast('Failed to clear gallery storage', 'error');
    } finally {
      setIsClearing(false);
    }
  };

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    const list = !q
      ? bookBreakdown
      : bookBreakdown.filter(
          (b) =>
            (b.flipbookName || '').toLowerCase().includes(q) ||
            (b.folderName || '').toLowerCase().includes(q)
        );
    return [...list].sort((a, b) => {
      if (bookSort === 'size_desc') return (b.totalSize || 0) - (a.totalSize || 0);
      if (bookSort === 'pages_desc') return (b.pageCount || 0) - (a.pageCount || 0);
      if (bookSort === 'name_asc') return (a.flipbookName || '').localeCompare(b.flipbookName || '');
      return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
    });
  }, [bookBreakdown, bookSearch, bookSort]);

  const mediaPct =
    mediaStorage.total > 0
      ? Math.min(100, Math.round((mediaStorage.used / mediaStorage.total) * 1000) / 10)
      : 100;
  const bookPct =
    bookStorage.total > 0
      ? Math.min(100, Math.round((bookStorage.used / bookStorage.total) * 1000) / 10)
      : 100;

  const mediaFree = Math.max(0, mediaStorage.total - mediaStorage.used);
  const bookFree = Math.max(0, bookStorage.total - bookStorage.used);

  // =========================================================================
  // SCREEN 1: OVERVIEW
  // =========================================================================
  const renderOverview = () => (
    <div className="w-full flex flex-col font-sans">
      {/* Top Header matching AccountOverview.jsx */}
      <div className="flex items-start justify-between pb-[1.4vw] border-b border-gray-100 mb-[1.5vw]">
        <div>
          <div className="flex items-center gap-[0.6vw]">
            <h1 className="text-[1.35vw] font-bold text-gray-900 tracking-tight leading-none">
              Storage Settings
            </h1>
            <span className="inline-flex items-center bg-blue-50 text-blue-700 border border-blue-200/80 text-[0.68vw] font-medium px-[0.65vw] py-[0.18vw] rounded-full">
              {planName} Plan
            </span>
          </div>
          <p className="text-[0.78vw] text-gray-400 mt-[0.35vw]">
            Media Gallery and Book Assets have separate storage quotas. Clear gallery categories or inspect book-wise storage anytime.
          </p>
        </div>

        <div className="flex items-center gap-[0.6vw] shrink-0">
          <button
            type="button"
            onClick={fetchStorageDetails}
            disabled={loading}
            className="h-[2.15vw] inline-flex items-center gap-[0.35vw] px-[0.9vw] bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-[0.55vw] text-[0.76vw] font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] ${loading ? 'animate-spin text-[#FF5733]' : 'text-gray-500'}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/settings/billing')}
            className="h-[2.15vw] inline-flex items-center gap-[0.35vw] px-[1vw] bg-[#FF5733] hover:bg-[#E04D2D] text-white rounded-[0.55vw] text-[0.76vw] font-semibold shadow-xs transition-all cursor-pointer"
          >
            <span>Upgrade Plan</span>
            <ArrowUpRight className="w-[0.85vw] h-[0.85vw]" />
          </button>
        </div>
      </div>

      {/* Quota Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[1.2vw] mb-[1.2vw]">
        {/* Card 1: Media Gallery Storage */}
        <div className="w-full bg-white border border-gray-200/80 rounded-[0.8vw] p-[1.2vw] shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-[1vw]">
              <div>
                <div className="flex items-center gap-[0.55vw] mb-[0.15vw]">
                  <Images className="w-[1.1vw] h-[1.1vw] text-[#F05338]" />
                  <h2 className="text-[0.92vw] font-bold text-gray-900 leading-tight">
                    Media Gallery Storage
                  </h2>
                </div>
                <p className="text-[0.72vw] text-gray-400 pl-[1.65vw]">
                  Images, Videos, Audio, GIFs &amp; 3D Models
                </p>
              </div>
              <span
                className={`px-[0.65vw] py-[0.18vw] rounded-full text-[0.68vw] font-medium shrink-0 ${
                  mediaPct >= 90
                    ? 'bg-red-50 text-red-600 border border-red-200'
                    : 'bg-orange-50 text-[#F05338] border border-orange-200/80'
                }`}
              >
                {mediaPct}% used
              </span>
            </div>

            <div className="mt-[1.1vw] flex items-baseline justify-between">
              <div>
                <span className="text-[1.25vw] font-bold text-gray-900 tabular-nums">
                  {formatStorageSize(mediaStorage.used)}
                </span>
                <span className="text-[0.76vw] text-gray-400 ml-[0.4vw]">
                  of {formatStorageSize(mediaStorage.total)}
                </span>
              </div>
              <span className="text-[0.72vw] font-medium text-[#16A34A]">
                {formatStorageSize(mediaFree)} available
              </span>
            </div>

            {/* Segmented Progress Bar */}
            <div className="w-full h-[0.48vw] bg-gray-100 rounded-full overflow-hidden mt-[0.6vw] flex">
              {mediaStorage.used > 0 ? (
                CATEGORY_META.map((cat) => {
                  const bytes = galleryBreakdown?.[cat.id]?.bytes || 0;
                  const pct = mediaStorage.total > 0 ? (bytes / mediaStorage.total) * 100 : 0;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={cat.id}
                      style={{ width: `${Math.max(pct, 1.5)}%` }}
                      className={`h-full ${cat.barColor} transition-all duration-500`}
                      title={`${cat.label}: ${formatStorageSize(bytes)}`}
                    />
                  );
                })
              ) : (
                <div className="h-full w-0" />
              )}
              {mediaStorage.used > 0 &&
                CATEGORY_META.every((cat) => (galleryBreakdown?.[cat.id]?.bytes || 0) === 0) && (
                  <div
                    style={{ width: `${Math.max(mediaPct, 2)}%` }}
                    className="h-full bg-[#FF5733] transition-all duration-500 rounded-full"
                  />
                )}
            </div>
          </div>

          <div className="mt-[1.1vw] pt-[0.85vw] border-t border-gray-100 flex items-center justify-between">
            <span className="text-[0.72vw] text-gray-400">
              <strong className="text-gray-800 font-semibold">{totalGalleryCount}</strong> gallery{' '}
              {totalGalleryCount === 1 ? 'file' : 'files'} across categories
            </span>
            {mediaStorage.used > 0 && (
              <button
                type="button"
                onClick={() =>
                  setClearTarget({
                    id: 'all',
                    label: 'All Media Gallery',
                    count: totalGalleryCount,
                    bytes: mediaStorage.used
                  })
                }
                className="inline-flex items-center gap-[0.25vw] text-[0.74vw] font-semibold text-red-600 hover:text-red-700 transition-colors cursor-pointer"
              >
                <Trash2 className="w-[0.8vw] h-[0.8vw]" />
                <span>Clear All Gallery</span>
              </button>
            )}
          </div>
        </div>

        {/* Card 2: Book Assets Storage */}
        <div className="w-full bg-white border border-gray-200/80 rounded-[0.8vw] p-[1.2vw] shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-[1vw]">
              <div>
                <div className="flex items-center gap-[0.55vw] mb-[0.15vw]">
                  <BookOpen className="w-[1.1vw] h-[1.1vw] text-indigo-600" />
                  <h2 className="text-[0.92vw] font-bold text-gray-900 leading-tight">
                    Book Assets Storage
                  </h2>
                </div>
                <p className="text-[0.72vw] text-gray-400 pl-[1.65vw]">
                  Flipbook pages, PDFs &amp; in-book media
                </p>
              </div>
              <span
                className={`px-[0.65vw] py-[0.18vw] rounded-full text-[0.68vw] font-medium shrink-0 ${
                  bookPct >= 90
                    ? 'bg-red-50 text-red-600 border border-red-200'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200/80'
                }`}
              >
                {bookPct}% used
              </span>
            </div>

            <div className="mt-[1.1vw] flex items-baseline justify-between">
              <div>
                <span className="text-[1.25vw] font-bold text-gray-900 tabular-nums">
                  {formatStorageSize(bookStorage.used)}
                </span>
                <span className="text-[0.76vw] text-gray-400 ml-[0.4vw]">
                  of {formatStorageSize(bookStorage.total)}
                </span>
              </div>
              <span className="text-[0.72vw] font-medium text-[#16A34A]">
                {formatStorageSize(bookFree)} available
              </span>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-[0.48vw] bg-gray-100 rounded-full overflow-hidden mt-[0.6vw]">
              <div
                style={{ width: `${bookStorage.used > 0 ? Math.max(bookPct, 2) : 0}%` }}
                className={`h-full rounded-full transition-all duration-500 ${
                  bookPct >= 90 ? 'bg-red-500' : 'bg-indigo-600'
                }`}
              />
            </div>
          </div>

          <div className="mt-[1.1vw] pt-[0.85vw] border-t border-gray-100 flex items-center justify-between">
            <span className="text-[0.72vw] text-gray-400">
              <strong className="text-gray-800 font-semibold">{bookBreakdown.length}</strong>{' '}
              {bookBreakdown.length === 1 ? 'flipbook' : 'flipbooks'}
            </span>
            <button
              type="button"
              onClick={() => setActiveView('books')}
              className="inline-flex items-center gap-[0.25vw] text-[0.74vw] font-semibold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
            >
              <span>View Book-wise Usage</span>
              <ChevronRight className="w-[0.9vw] h-[0.9vw]" />
            </button>
          </div>
        </div>
      </div>

      {/* Section 2: Media Gallery Breakdown (Category-wise Clear Only, No Individual Files) */}
      <div className="w-full bg-white border border-gray-200/80 rounded-[0.8vw] p-[1.2vw] shadow-xs mb-[1.2vw]">
        <div className="flex items-start justify-between gap-[1vw] mb-[1vw]">
          <div>
            <div className="flex items-center gap-[0.55vw] mb-[0.15vw]">
              <HardDrive className="w-[1.1vw] h-[1.1vw] text-[#4b5563]" />
              <h2 className="text-[0.92vw] font-bold text-gray-900 leading-tight">
                Media Gallery — Category Storage
              </h2>
            </div>
            <p className="text-[0.72vw] text-gray-400 pl-[1.65vw]">
              Clear storage by media type (Images, Videos, Audio, GIFs, 3D Models) without deleting flipbooks
            </p>
          </div>
        </div>

        <div className="divide-y divide-gray-100 border border-gray-200/70 rounded-[0.65vw] overflow-hidden">
          {CATEGORY_META.map((cat) => {
            const IconComp = cat.icon;
            const info = galleryBreakdown?.[cat.id] || { count: 0, bytes: 0 };
            const sharePct =
              mediaStorage.total > 0 ? Math.min(100, Math.round((info.bytes / mediaStorage.total) * 100)) : 0;
            const isEmpty = info.count === 0 && info.bytes === 0;

            return (
              <div
                key={cat.id}
                className="px-[1vw] py-[0.85vw] flex items-center justify-between gap-[1vw] hover:bg-gray-50/70 transition-colors"
              >
                <div className="flex items-center gap-[0.8vw] min-w-0">
                  <div className={`w-[2.2vw] h-[2.2vw] rounded-[0.5vw] ${cat.iconBg} flex items-center justify-center shrink-0`}>
                    <IconComp className={`w-[1vw] h-[1vw] ${cat.color}`} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-[0.45vw]">
                      <p className="text-[0.82vw] font-semibold text-gray-900">{cat.label}</p>
                      <span className="text-[0.68vw] font-medium text-gray-400 tabular-nums">
                        ({info.count} {info.count === 1 ? 'file' : 'files'})
                      </span>
                    </div>
                    <p className="text-[0.7vw] text-gray-400 mt-[0.1vw]">{cat.desc}</p>
                  </div>
                </div>

                <div className="flex items-center gap-[1.5vw] shrink-0">
                  <div className="text-right min-w-[5.5vw]">
                    <p className="text-[0.82vw] font-semibold text-gray-900 tabular-nums">
                      {formatStorageSize(info.bytes)}
                    </p>
                    <p className="text-[0.68vw] text-gray-400 tabular-nums">{sharePct}% of quota</p>
                  </div>

                  <button
                    type="button"
                    disabled={isEmpty || loading}
                    onClick={() =>
                      setClearTarget({
                        id: cat.id,
                        label: cat.label,
                        count: info.count,
                        bytes: info.bytes
                      })
                    }
                    className={`inline-flex items-center gap-[0.3vw] px-[0.75vw] py-[0.36vw] rounded-[0.45vw] text-[0.72vw] font-semibold border transition-colors ${
                      isEmpty
                        ? 'bg-gray-50 text-gray-300 border-gray-200/70 cursor-not-allowed'
                        : 'bg-red-50 hover:bg-red-100 text-red-600 border-red-200/70 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-[0.78vw] h-[0.78vw]" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Book Assets Breakdown Preview Card */}
      <div className="w-full bg-white border border-gray-200/80 rounded-[0.8vw] p-[1.2vw] shadow-xs">
        <div className="flex items-start justify-between gap-[1vw] mb-[1vw]">
          <div>
            <div className="flex items-center gap-[0.55vw] mb-[0.15vw]">
              <BookOpen className="w-[1.1vw] h-[1.1vw] text-[#4b5563]" />
              <h2 className="text-[0.92vw] font-bold text-gray-900 leading-tight">
                Book Assets — Top Flipbooks
              </h2>
            </div>
            <p className="text-[0.72vw] text-gray-400 pl-[1.65vw]">
              Storage used by individual flipbooks and their embedded assets
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveView('books')}
            className="text-[0.74vw] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-[0.2vw] cursor-pointer"
          >
            <span>View All ({bookBreakdown.length})</span>
            <ChevronRight className="w-[0.9vw] h-[0.9vw]" />
          </button>
        </div>

        {loading && bookBreakdown.length === 0 ? (
          <div className="py-[2.5vw] flex flex-col items-center justify-center text-gray-400">
            <Loader2 className="w-[1.4vw] h-[1.4vw] animate-spin text-[#FF5733] mb-[0.4vw]" />
            <span className="text-[0.74vw]">Loading flipbook storage...</span>
          </div>
        ) : bookBreakdown.length === 0 ? (
          <div className="py-[2.2vw] rounded-[0.65vw] bg-gray-50/70 border border-dashed border-gray-200 flex flex-col items-center justify-center text-center px-[1.5vw]">
            <FolderOpen className="w-[1.8vw] h-[1.8vw] text-gray-300 mb-[0.45vw]" />
            <p className="text-[0.82vw] font-semibold text-gray-700">No flipbooks found</p>
            <p className="text-[0.72vw] text-gray-400 mt-[0.2vw]">
              Create a flipbook in My Flipbooks to see its book-wise storage breakdown here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 border border-gray-200/70 rounded-[0.65vw] overflow-hidden">
            {bookBreakdown.slice(0, 5).map((book) => {
              const rawPct =
                bookStorage.total > 0 ? Math.min(100, (book.totalSize / bookStorage.total) * 100) : 0;
              const pctOfQuota =
                rawPct === 0
                  ? 0
                  : rawPct < 0.01
                    ? '< 0.01'
                    : rawPct < 10
                      ? Number(rawPct.toFixed(2))
                      : Number(rawPct.toFixed(1));
              return (
                <div
                  key={book.v_id}
                  className="px-[1vw] py-[0.85vw] flex items-center justify-between gap-[1vw] hover:bg-gray-50/70 transition-colors"
                >
                  <div className="flex items-center gap-[0.75vw] min-w-0">
                    <div className="w-[2.1vw] h-[2.1vw] rounded-[0.5vw] bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                      <FileText className="w-[0.95vw] h-[0.95vw] text-indigo-600" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[0.82vw] font-semibold text-gray-800 truncate">{book.flipbookName}</p>
                      <p className="text-[0.7vw] text-gray-400 mt-[0.1vw]">
                        {book.folderName} • {book.pageCount} {book.pageCount === 1 ? 'page' : 'pages'} •{' '}
                        {book.assetCount} {book.assetCount === 1 ? 'asset' : 'assets'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[0.82vw] font-semibold text-gray-900 tabular-nums">
                      {formatStorageSize(book.totalSize)}
                    </p>
                    <p className="text-[0.68vw] text-gray-400 tabular-nums">{pctOfQuota}% of quota</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  // =========================================================================
  // SCREEN 2: BOOK ASSETS (BOOK-WISE)
  // =========================================================================
  const renderBooksScreen = () => (
    <div className="w-full flex flex-col font-sans">
      {/* Top Bar with Back Button */}
      <div className="flex items-start justify-between pb-[1.4vw] border-b border-gray-100 mb-[1.5vw]">
        <div className="flex items-start gap-[0.8vw]">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="w-[2.15vw] h-[2.15vw] rounded-[0.55vw] border border-gray-200 bg-white hover:bg-gray-50 flex items-center justify-center text-gray-600 transition-colors cursor-pointer shrink-0"
            title="Back to Storage Overview"
          >
            <ArrowLeft className="w-[0.95vw] h-[0.95vw]" />
          </button>
          <div>
            <div className="flex items-center gap-[0.6vw]">
              <h1 className="text-[1.35vw] font-bold text-gray-900 tracking-tight leading-none">
                Book Assets — Book-wise Storage
              </h1>
              <span className="inline-flex items-center bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[0.68vw] font-medium px-[0.65vw] py-[0.18vw] rounded-full tabular-nums">
                {formatStorageSize(bookStorage.used)} / {formatStorageSize(bookStorage.total)}
              </span>
            </div>
            <p className="text-[0.78vw] text-gray-400 mt-[0.35vw]">
              Detailed breakdown of pages, PDFs, and in-book media used by each flipbook.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchStorageDetails}
          disabled={loading}
          className="h-[2.15vw] inline-flex items-center gap-[0.35vw] px-[0.9vw] bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-[0.55vw] text-[0.76vw] font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-[0.85vw] h-[0.85vw] ${loading ? 'animate-spin text-[#FF5733]' : 'text-gray-500'}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Search & Sort Toolbar Card */}
      <div className="w-full bg-white border border-gray-200/80 rounded-[0.8vw] p-[0.95vw] shadow-xs mb-[1.2vw] flex flex-col sm:flex-row sm:items-center justify-between gap-[0.8vw]">
        <div className="text-[0.76vw] text-gray-500">
          Showing <strong className="text-gray-900 font-semibold">{filteredBooks.length}</strong> of{' '}
          <strong className="text-gray-900 font-semibold">{bookBreakdown.length}</strong> flipbooks
        </div>

        <div className="flex items-center gap-[0.55vw]">
          <div className="relative w-[16vw]">
            <Search className="w-[0.85vw] h-[0.85vw] text-gray-400 absolute left-[0.7vw] top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={bookSearch}
              onChange={(e) => setBookSearch(e.target.value)}
              placeholder="Search flipbooks or folders..."
              className="w-full h-[2.15vw] pl-[2.1vw] pr-[0.75vw] text-[0.76vw] bg-gray-50 border border-gray-200 rounded-[0.55vw] focus:outline-none focus:border-indigo-500 focus:bg-white transition-colors"
            />
          </div>

          <select
            value={bookSort}
            onChange={(e) => setBookSort(e.target.value)}
            className="h-[2.15vw] px-[0.7vw] text-[0.74vw] font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-[0.55vw] focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="size_desc">Largest first</option>
            <option value="pages_desc">Most pages</option>
            <option value="newest">Recently updated</option>
            <option value="name_asc">Name (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Books Table Card */}
      <div className="w-full bg-white border border-gray-200/80 rounded-[0.8vw] shadow-xs overflow-hidden">
        {loading && bookBreakdown.length === 0 ? (
          <div className="py-[4vw] flex flex-col items-center justify-center text-gray-400">
            <Loader2 className="w-[1.6vw] h-[1.6vw] animate-spin text-indigo-600 mb-[0.5vw]" />
            <span className="text-[0.78vw]">Loading flipbook storage...</span>
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="py-[4vw] flex flex-col items-center justify-center text-center px-[2vw]">
            <BookOpen className="w-[2.2vw] h-[2.2vw] text-gray-300 mb-[0.6vw]" />
            <p className="text-[0.86vw] font-semibold text-gray-700">No flipbooks found</p>
            <p className="text-[0.74vw] text-gray-400 mt-[0.25vw]">
              {bookSearch
                ? 'No flipbooks matched your search.'
                : 'Create a flipbook to see its page and asset storage breakdown here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200/80 text-[0.68vw] font-semibold text-gray-500 uppercase tracking-wider">
                  <th className="py-[0.75vw] px-[1.2vw]">Flipbook</th>
                  <th className="py-[0.75vw] px-[1vw]">Folder</th>
                  <th className="py-[0.75vw] px-[1vw]">Pages</th>
                  <th className="py-[0.75vw] px-[1vw]">Book Size</th>
                  <th className="py-[0.75vw] px-[1vw]">In-Book Assets</th>
                  <th className="py-[0.75vw] px-[1vw]">Total Used</th>
                  <th className="py-[0.75vw] px-[1.2vw]">Share of Quota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredBooks.map((book) => {
                  const pctOfQuota =
                    bookStorage.total > 0
                      ? Math.min(100, Math.round((book.totalSize / bookStorage.total) * 100))
                      : 0;
                  return (
                    <tr key={book.v_id} className="hover:bg-gray-50/70 transition-colors">
                      <td className="py-[0.8vw] px-[1.2vw]">
                        <div className="flex items-center gap-[0.75vw]">
                          <div className="w-[2.1vw] h-[2.1vw] rounded-[0.5vw] bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                            <FileText className="w-[0.95vw] h-[0.95vw] text-indigo-600" />
                          </div>
                          <div className="min-w-0 max-w-[18vw]">
                            <p className="text-[0.8vw] font-semibold text-gray-900 truncate">{book.flipbookName}</p>
                            <p className="text-[0.68vw] text-gray-400">Updated {formatDateShort(book.updatedAt)}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-[0.8vw] px-[1vw] text-[0.74vw] font-medium text-gray-600">{book.folderName}</td>
                      <td className="py-[0.8vw] px-[1vw] text-[0.74vw] text-gray-600 tabular-nums">
                        {book.pageCount} {book.pageCount === 1 ? 'page' : 'pages'}
                      </td>
                      <td className="py-[0.8vw] px-[1vw] text-[0.74vw] font-medium text-gray-700 tabular-nums">
                        {formatStorageSize(book.bookSize)}
                      </td>
                      <td className="py-[0.8vw] px-[1vw] text-[0.74vw] text-gray-600 tabular-nums">
                        {formatStorageSize(book.assetsSize)} ({book.assetCount})
                      </td>
                      <td className="py-[0.8vw] px-[1vw] text-[0.8vw] font-bold text-gray-900 tabular-nums">
                        {formatStorageSize(book.totalSize)}
                      </td>
                      <td className="py-[0.8vw] px-[1.2vw]">
                        <div className="flex items-center gap-[0.55vw] min-w-[7.5vw]">
                          <div className="flex-1 h-[0.4vw] bg-gray-100 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${book.totalSize > 0 ? Math.max(pctOfQuota, 3) : 0}%` }}
                              className="h-full bg-indigo-600 rounded-full"
                            />
                          </div>
                          <span className="text-[0.7vw] font-medium text-gray-500 tabular-nums w-[2.2vw] text-right">
                            {pctOfQuota}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <CustomScrollbar
      color="gray"
      className="w-full h-full flex flex-col bg-white p-[1.5vw] relative font-sans select-none"
    >
      {activeView === 'overview' && renderOverview()}
      {activeView === 'books' && renderBooksScreen()}

      {/* Clear Category Confirmation Modal */}
      <AlertModal
        isOpen={Boolean(clearTarget)}
        onClose={() => !isClearing && setClearTarget(null)}
        onConfirm={handleConfirmClearCategory}
        type="danger"
        showCancel={true}
        title={clearTarget ? `Clear ${clearTarget.label} Storage?` : ''}
        message={
          clearTarget
            ? `This will permanently remove all ${clearTarget.count} ${clearTarget.count === 1 ? 'file' : 'files'} (${formatStorageSize(clearTarget.bytes)}) from ${clearTarget.label} in your Media Gallery and free up space.`
            : ''
        }
        confirmText={clearTarget ? `Clear ${clearTarget.label}` : 'Clear'}
        cancelText="Cancel"
        isLoading={isClearing}
      />
    </CustomScrollbar>
  );
}
