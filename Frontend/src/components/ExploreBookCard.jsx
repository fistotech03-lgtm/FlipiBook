import React, { useState, useRef, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { LazyPreview } from './MyFlipbooks/LazyPreview';
import { resolveUploadsPath, getAssetBaseUrl } from '../utils/assets/assetUtils';
import { getAvatarColor } from '../utils/profile/profileMedia';
import { ProfileAvatarImage } from './Settings/ProfileMedia';

const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/+$/, '');

/**
 * Explore-style flipbook card used on both Explore and Favorites pages.
 */
const ExploreBookCard = ({
    v_id,
    shareId,
    access,
    rawBook,
    authorPicture,
    authorPictureCrop,
    authorBgColor,
    bookName,
    authorName,
    location,
    pages,
    views,
    rating,
    onShare,
    onDownload,
    onProfileClick,
    onToggleFavorite,
    isFavorited,
    showFavoriteButton = true,
}) => {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [avatarError, setAvatarError] = useState(false);
    const menuRef = useRef(null);

    const handleOpenBook = () => {
        const targetShareId = shareId || v_id;
        if (targetShareId) {
            window.open(`/share/${targetShareId}`, '_blank');
        }
    };

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (menuRef.current && !menuRef.current.contains(event.target)) {
                setIsMenuOpen(false);
            }
        };
        if (isMenuOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isMenuOpen]);

    const displayAvatar = (authorPicture && authorPicture !== 'color_only' && authorPicture !== 'null') ? authorPicture : null;
    const resolvedAvatar = displayAvatar
        ? (displayAvatar.startsWith('blob:') || displayAvatar.startsWith('data:') ? displayAvatar : resolveUploadsPath(displayAvatar))
        : null;
    const avatarColor = getAvatarColor(authorName || rawBook?.userEmail, authorBgColor);

    const isShareEnabled = (book) => {
        if (!book) return true;
        const target = book.rawBook || book;
        const cs = target.Customized_Settings || target.settings || {};
        if (cs.MenuBar?.shareExport?.share !== undefined) return Boolean(cs.MenuBar.shareExport.share);
        if (cs.shareExport?.share !== undefined) return Boolean(cs.shareExport.share);
        if (cs.Other_Setup?.shareExport?.share !== undefined) return Boolean(cs.Other_Setup.shareExport.share);
        if (cs.ShareExport?.share !== undefined) return Boolean(cs.ShareExport.share);
        if (target.shareExport?.share !== undefined) return Boolean(target.shareExport.share);
        return true;
    };

    const isDownloadEnabled = (book) => {
        if (!book) return true;
        const target = book.rawBook || book;
        const cs = target.Customized_Settings || target.settings || {};
        if (cs.MenuBar?.shareExport?.download !== undefined) return Boolean(cs.MenuBar.shareExport.download);
        if (cs.shareExport?.download !== undefined) return Boolean(cs.shareExport.download);
        if (cs.Other_Setup?.shareExport?.download !== undefined) return Boolean(cs.Other_Setup.shareExport.download);
        if (cs.ShareExport?.download !== undefined) return Boolean(cs.ShareExport.download);
        if (target.shareExport?.download !== undefined) return Boolean(target.shareExport.download);
        return true;
    };

    const canShare = isShareEnabled(rawBook);
    const canDownload = isDownloadEnabled(rawBook);

    const userFolder = rawBook?.userID || rawBook?.userId || rawBook?.userEmail?.replace(/[@.]/g, '_');
    const folderName = rawBook?.folderName || 'default';
    const bookTitle = rawBook?.flipbookName || rawBook?.realName || bookName;
    const resolvedIframeBaseUrl = getAssetBaseUrl(userFolder, folderName, bookTitle);
    const firstPageContent = rawBook?.pages?.[0]?.html || rawBook?.pages?.[0]?.content || null;
    const firstPageFileName = rawBook?.pages?.[0]?.pageName || 'Page 1.svg';
    const coverPicture =
        rawBook?.coverPicture ||
        rawBook?.Customized_Settings?.FlipbookInfo?.coverPicture ||
        rawBook?.Customized_Settings?.otherSetup?.coverPicture ||
        rawBook?.Customized_Settings?.coverPicture ||
        rawBook?.meta?.coverPicture ||
        null;

    const menuItems = [
        {
            name: 'View Book',
            icon: <Icon icon="solar:eye-linear" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px]" />,
            action: handleOpenBook
        },
        {
            name: 'Creator Profile',
            icon: <Icon icon="solar:user-bold" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px]" />,
            action: () => onProfileClick && onProfileClick({ name: authorName, profileImg: resolvedAvatar, picture: resolvedAvatar, pictureCrop: authorPictureCrop || null, role: 'Creator', email: rawBook?.userEmail, emailId: rawBook?.userEmail, avatarBgColor: authorBgColor, location, v_id, shareId })
        },
        ...(canShare ? [{
            name: 'Share',
            icon: <Icon icon="solar:share-linear" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px]" />,
            action: () => onShare && onShare(rawBook)
        }] : []),
        ...(canDownload ? [{
            name: 'Download',
            icon: <Icon icon="solar:download-linear" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px]" />,
            action: () => onDownload && onDownload(rawBook)
        }] : []),
        ...(!showFavoriteButton && onToggleFavorite ? [{
            name: 'Remove Favorite',
            icon: <Icon icon="mdi:heart-off-outline" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px] text-red-500" />,
            action: () => onToggleFavorite(rawBook)
        }] : []),
        {
            name: 'Report',
            icon: <Icon icon="solar:danger-circle-linear" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px]" />,
            action: () => alert("Flipbook reported successfully. Our team will review it.")
        }
    ];

    return (
        <div
            onClick={handleOpenBook}
            className="bg-white rounded-xl flex flex-col shadow-[0_4px_20px_rgba(0,0,0,0.05)] hover:shadow-[0_8px_30px_rgba(0,0,0,0.08)] transition-shadow border border-gray-100/80 relative group cursor-pointer"
        >
            {/* Image Area Wrapper (1st page preview) */}
            <div className="relative w-full aspect-[4/3] bg-white rounded-t-xl overflow-hidden flex items-center justify-center border-b border-gray-100">
                <LazyPreview
                    v_id={v_id}
                    emailId={rawBook?.userEmail}
                    backendUrl={BACKEND_URL}
                    iframeBaseUrl={resolvedIframeBaseUrl}
                    title={bookName || "Flipbook"}
                    imageUrl={rawBook?.image || null}
                    coverPicture={coverPicture}
                    pages={rawBook?.pages || []}
                    firstPageFileName={firstPageFileName}
                    firstPageContent={firstPageContent}
                />
            </div>

            {/* Top Right Floating Action Buttons (Heart + Three-Dots) */}
            <div
                className="absolute top-[0.6vw] right-[0.6vw] flex flex-col items-center gap-[0.35vw] z-30"
                onClick={(e) => e.stopPropagation()}
            >
                {showFavoriteButton && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite?.(rawBook);
                        }}
                        className={`w-[2vw] h-[2vw] min-w-[30px] min-h-[30px] rounded-full bg-white/95 hover:bg-white shadow-md flex items-center justify-center text-gray-700 hover:text-red-500 hover:scale-105 transition-all duration-200 cursor-pointer focus:outline-none ${isMenuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                        title={isFavorited ? "Remove from Favorites" : "Add to Favorites"}
                    >
                        <Icon icon={isFavorited ? "mdi:heart" : "lucide:heart"} className={`w-[1vw] h-[1vw] min-w-[15px] min-h-[15px] transition-colors ${isFavorited ? 'text-red-500' : 'text-gray-700'}`} />
                    </button>
                )}

                <div className={`relative transition-opacity duration-200 ${isMenuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} ref={menuRef}>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsMenuOpen(!isMenuOpen);
                        }}
                        className="w-[2vw] h-[2vw] min-w-[30px] min-h-[30px] rounded-full bg-white/95 hover:bg-white shadow-md flex items-center justify-center text-gray-700 hover:text-black hover:scale-105 transition-all cursor-pointer focus:outline-none"
                        title="More Options"
                    >
                        <Icon icon="mdi:dots-vertical" className="w-[1.05vw] h-[1.05vw] min-w-[16px] min-h-[16px]" />
                    </button>

                    {isMenuOpen && (
                        <div className="absolute top-[110%] right-0 w-[9.5vw] min-w-[140px] bg-white rounded-[0.7vw] shadow-[0_10px_35px_rgba(0,0,0,0.15)] py-[0.6vh] z-50 border border-gray-100 flex flex-col">
                            {menuItems.map((item, idx) => (
                                <button
                                    key={idx}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setIsMenuOpen(false);
                                        item.action(e);
                                    }}
                                    className="w-full flex items-center gap-[0.6vw] px-[0.8vw] py-[0.6vh] text-[0.78vw] font-medium text-gray-700 hover:text-black hover:bg-gray-50 transition-colors text-left cursor-pointer"
                                >
                                    <span className="flex items-center justify-center text-gray-700">{item.icon}</span>
                                    <span className="whitespace-nowrap">{item.name}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Card Details */}
            <div className="p-[1vw] flex flex-col flex-1 bg-white rounded-b-xl">
                <div className="flex items-center justify-between w-full text-[0.76vw] text-gray-700 font-medium whitespace-nowrap">
                    <div className="flex items-center gap-[0.25vw]">
                        <span className="text-black font-semibold">{(Array.isArray(pages) ? pages.length : (typeof pages === 'number' ? pages : 0))}</span>
                        <span className="font-normal text-gray-500">Pages</span>
                    </div>
                    <span className="text-gray-300">|</span>
                    <div className="flex items-center gap-[0.25vw]">
                        <Icon icon="lucide:eye" className="w-[0.85vw] h-[0.85vw] text-gray-400" />
                        <span>{typeof views === 'number' ? (views >= 1000 ? `${(views / 1000).toFixed(1).replace(/\.0$/, '')}k` : views) : (views || 0)}</span>
                    </div>
                    <span className="text-gray-300">|</span>
                    <div className="flex items-center gap-[0.25vw]">
                        <Icon icon="material-symbols:star" className="w-[0.9vw] h-[0.9vw] text-yellow-400" />
                        <span>{rating !== undefined && rating !== null ? Number(rating).toFixed(1).replace(/\.0$/, '') : '0'}</span>
                    </div>
                </div>

                <h4 className="text-[0.98vw] font-semibold text-black truncate tracking-tight mt-[0.6vw]" title={bookName || 'Flipbook'}>
                    {bookName || 'Flipbook'}
                </h4>

                <div className="flex items-center justify-between mt-[0.6vw]">
                    <div
                        className="flex items-center gap-[0.55vw] min-w-0 pr-2 cursor-pointer"
                        onClick={(e) => {
                            e.stopPropagation();
                            onProfileClick && onProfileClick({ name: authorName, profileImg: resolvedAvatar, picture: resolvedAvatar, pictureCrop: authorPictureCrop || null, role: 'Creator', email: rawBook?.userEmail, emailId: rawBook?.userEmail, avatarBgColor: authorBgColor, location, v_id, shareId });
                        }}
                    >
                        {resolvedAvatar && !avatarError ? (
                            <div className="w-[2.1vw] h-[2.1vw] min-w-[32px] min-h-[32px] rounded-full border border-gray-200 overflow-hidden shrink-0 hover:opacity-85 transition-opacity">
                                <ProfileAvatarImage
                                    picture={resolvedAvatar}
                                    crop={authorPictureCrop}
                                    alt={authorName || 'Creator'}
                                    onError={() => setAvatarError(true)}
                                />
                            </div>
                        ) : (
                            <div
                                className="w-[2.1vw] h-[2.1vw] min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center text-white text-[0.85vw] font-bold shrink-0 shadow-inner hover:opacity-85 transition-opacity"
                                style={{ backgroundColor: avatarColor }}
                            >
                                {(authorName || 'U').charAt(0).toUpperCase()}
                            </div>
                        )}
                        <div className="flex flex-col min-w-0 pr-1">
                            <span className="text-[0.88vw] font-semibold text-gray-900 leading-tight truncate hover:text-[#ea543a] transition-colors">
                                {authorName || 'Creator'}
                            </span>
                            {location && String(location).replace(/📍/g, '').trim() ? (
                                <span className="flex items-center gap-[0.2vw] text-[0.68vw] text-gray-400 mt-0.5 truncate">
                                    <Icon icon="lucide:map-pin" className="w-[0.75vw] h-[0.75vw] min-w-[10px] min-h-[10px] text-gray-400 shrink-0" />
                                    <span className="truncate">{String(location).replace(/📍/g, '').trim()}</span>
                                </span>
                            ) : null}
                        </div>
                    </div>

                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            handleOpenBook();
                        }}
                        className="bg-[#ea543a] hover:bg-[#d9442a] text-white w-[2.1vw] h-[2.1vw] min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center hover:scale-105 transition-all shadow-md cursor-pointer flex-shrink-0"
                        title="View Book"
                    >
                        <Icon icon="mdi:arrow-top-right" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px]" />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ExploreBookCard;
