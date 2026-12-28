import React, { useState, useEffect, useRef } from 'react';
import { X, Link, Check, Loader2 } from 'lucide-react';
import {
  normalizeImportUrl,
  detectImportType,
  getVideoPageEmbed,
  probeImage,
  probeVideo,
  fetchEmbedSize
} from '../utils/importUrl';

const ImportViaUrlModal = ({ isOpen, onClose, activePageIndex = 0 }) => {
  const [url, setUrl] = useState('');
  const [media, setMedia] = useState(null); // checked link: { type, src, embed, size }
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const checkRef = useRef(0); // the latest check wins; closing or retyping cancels it
  const addingRef = useRef(false); // a double click must add the item once
  const isPreviewLoaded = Boolean(media);

  const resetPreview = () => {
    checkRef.current += 1;
    addingRef.current = false;
    setMedia(null);
    setIsLoading(false);
    setErrorMsg('');
  };

  useEffect(() => {
    if (!isOpen) {
      setUrl('');
      resetPreview();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Works out what the link is by loading it, so only media that really shows can be added
  const inspectLink = async (src) => {
    const type = detectImportType(src);
    if (type === 'pdf') return { error: "PDF links can't be added to a page. Please use an image or a video link." };
    if (type === 'embed') return { type, src, embed: getVideoPageEmbed(src) };

    if (type !== 'video') {
      const size = await probeImage(src);
      if (size) return { type: type === 'gif' ? 'gif' : 'image', src, size };
    }
    if (type === 'video' || type === 'unknown') {
      const size = await probeVideo(src);
      if (size) return { type: 'video', src, size };
    }
    return { error: "This link couldn't be loaded. Make sure it opens an image or a video directly and is public." };
  };

  const handleGetPreview = async () => {
    if (!url.trim() || isLoading) return;
    resetPreview();
    const src = normalizeImportUrl(url);
    if (!src) {
      setErrorMsg('Please enter a valid web link, for example https://example.com/photo.jpg');
      return;
    }
    const check = checkRef.current;
    setIsLoading(true);
    const result = await inspectLink(src);
    if (check !== checkRef.current) return;
    setIsLoading(false);
    if (result.error) setErrorMsg(result.error);
    else setMedia(result);
  };

  const handleAddToPage = async () => {
    if (!media || isLoading || addingRef.current) return;
    addingRef.current = true;
    const { type, src, embed } = media;

    if (type === 'video' || type === 'embed') {
      const check = checkRef.current;
      setIsLoading(true);
      const size = media.size || (await fetchEmbedSize(embed?.site, src));
      if (check !== checkRef.current) return;
      window.dispatchEvent(new CustomEvent('upload-video-to-editor', {
        detail: {
          videoUrl: embed ? embed.embedUrl : src,
          originalUrl: src,
          pageIndex: activePageIndex,
          videoWidth: size?.width || undefined,
          videoHeight: size?.height || undefined,
          isPortrait: Boolean(embed?.portrait || (size && size.height > size.width))
        }
      }));
    } else {
      window.dispatchEvent(new CustomEvent('upload-image-to-editor', {
        detail: { dataUrl: src, pageIndex: activePageIndex, dataType: type }
      }));
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/20 backdrop-blur-[2px] animate-in fade-in duration-200">
      <div 
        className="fixed inset-0" 
        onClick={onClose} 
      />

      <div className="bg-white w-[90%] max-w-[32vw] rounded-[0.6vw] shadow-2xl overflow-hidden p-[1.2vw] flex flex-col gap-[1vw] border border-gray-200 relative z-10 animate-in zoom-in-95 duration-200 select-none">
        
        {/* Header Section */}
        <div>
          <div className="flex items-center justify-between gap-[0.8vw]">
            <div className="flex items-center flex-1 gap-[0.8vw]">
              <span className="text-[0.9vw] font-semibold text-gray-900 whitespace-nowrap">
                Import via URL
              </span>
              <div className="flex-1 h-[1px] bg-gray-200"></div>
            </div>
            
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-[0.2vw] rounded-[0.3vw] transition-colors cursor-pointer flex-shrink-0"
              title="Close"
            >
              <X size="1vw" strokeWidth={2} />
            </button>
          </div>
          <p className="text-[0.75vw] text-gray-500 font-normal mt-[0.3vw]">
            Paste a direct link to import images, GIFs or videos from the web.
          </p>
        </div>

        {/* Media Preview Box (Screenshot 2 state) */}
        {isPreviewLoaded && (
          <div className="w-full h-[15vw] max-h-[16vw] bg-[#14161b] rounded-[0.5vw] flex items-center justify-center overflow-hidden border border-gray-200 relative group animate-in fade-in duration-200">
            {media.type === 'embed' ? (
              <iframe
                src={media.embed.embedUrl}
                className="w-full h-full object-cover pointer-events-none"
                title="Video Preview"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />
            ) : media.type === 'video' ? (
              <video src={media.src} controls className="max-w-full max-h-full object-contain" />
            ) : (
              <img src={media.src} alt="Preview" className="max-w-full max-h-full object-contain" />
            )}
          </div>
        )}

        {/* Input Section */}
        <div>
          <label className="block text-[0.82vw] font-medium text-gray-800 mb-[0.35vw]">
            Paste URL
          </label>
          
          <div className="relative flex items-center w-full bg-white border border-gray-300 rounded-[0.4vw] px-[0.7vw] py-[0.55vw] shadow-2xs focus-within:border-gray-900 transition-colors">
            <Link size="1vw" className="text-[#3195ff] flex-shrink-0 mr-[0.5vw]" />
            <input
              type="text"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                resetPreview();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (!isPreviewLoaded) handleGetPreview();
                  else handleAddToPage();
                }
              }}
              placeholder="https://example.com/your-file.jpg"
              className="w-full bg-transparent outline-none text-[0.82vw] text-gray-800 placeholder-gray-400 font-normal"
            />
          </div>

          {errorMsg ? (
            <p role="alert" className="text-[0.72vw] text-red-500 font-normal mt-[0.35vw]">{errorMsg}</p>
          ) : (
            <p className="text-[0.72vw] text-gray-500 font-normal mt-[0.35vw]">
              Make sure the link is direct and publicly accessible.
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-[0.75vw] mt-[0.2vw]">
          {!isPreviewLoaded ? (
            <>
              {/* Initial State: Close & Get Preview */}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-[0.55vw] bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 font-medium text-[0.82vw] rounded-[0.4vw] shadow-2xs transition-colors cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={handleGetPreview}
                disabled={!url.trim() || isLoading}
                className="flex-1 py-[0.55vw] bg-black hover:bg-gray-900 disabled:bg-gray-200 disabled:text-gray-400 text-white font-semibold text-[0.82vw] rounded-[0.4vw] shadow-2xs transition-colors cursor-pointer flex items-center justify-center gap-[0.4vw]"
              >
                {isLoading ? (
                  <>
                    <Loader2 size="1vw" className="animate-spin" />
                    <span>Loading...</span>
                  </>
                ) : (
                  <span>Get Preview</span>
                )}
              </button>
            </>
          ) : (
            <>
              {/* Preview State: Cancel & Add to Page */}
              <button
                type="button"
                onClick={resetPreview}
                className="flex-1 py-[0.55vw] bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 font-medium text-[0.82vw] rounded-[0.4vw] shadow-2xs transition-colors cursor-pointer flex items-center justify-center gap-[0.4vw]"
              >
                <X size="0.9vw" />
                <span>Cancel</span>
              </button>

              <button
                type="button"
                onClick={handleAddToPage}
                disabled={isLoading}
                className="flex-1 py-[0.55vw] bg-black hover:bg-gray-900 disabled:bg-gray-200 disabled:text-gray-400 text-white font-semibold text-[0.82vw] rounded-[0.4vw] shadow-2xs transition-colors cursor-pointer flex items-center justify-center gap-[0.4vw]"
              >
                {isLoading ? <Loader2 size="0.9vw" className="animate-spin" /> : <Check size="0.9vw" />}
                <span>Add to Page</span>
              </button>
            </>
          )}
        </div>

      </div>
    </div>
  );
};

export default ImportViaUrlModal;
