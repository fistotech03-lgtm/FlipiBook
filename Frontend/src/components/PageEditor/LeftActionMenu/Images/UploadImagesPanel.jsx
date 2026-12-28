import React, { useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { optimizeImageForWeb, shouldOptimizeImage } from '../../../../utils/imageOptimizer';
import { isSvgFile } from '../../utils/svgVectorImport';
import { isAnimatedWebpSource } from '../../utils/editorUtils';
import { useEntitlements } from '../../../../store/hooks';
import { getFeaturePlanAccess } from '../../../../utils/featureEntitlements';

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

const UploadImagesPanel = ({ pageIndex, onEditWithAi }) => {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [recentUploads, setRecentUploads] = useState([]);
  const entitlements = useEntitlements();
  const featureAccess = getFeaturePlanAccess(entitlements);

  const handleFiles = async (fileList) => {
    const file = fileList?.[0];
    if (!file) return;

    const isGif = file.type === 'image/gif' || /\.gif$/i.test(file.name || '');
    if (isGif && featureAccess.isLoaded && !featureAccess.canUseIconsAndGifs) {
      window.dispatchEvent(
        new CustomEvent('entitlement-upgrade-prompt', {
          detail: {
            featureLabel: 'Multimedia Assets (GIFs)',
            requiredPlan: 'Silver',
            message: `GIF uploads are included on the Silver plan and above (current plan: ${featureAccess.planName}).`,
          },
        })
      );
      return;
    }

    setError('');
    if (file.size > 50 * 1024 * 1024) {
      setError('File is too large. Please upload an image smaller than 50MB.');
      return;
    }

    const svg = isSvgFile(file);
    if (!file.type.startsWith('image/') && !svg) {
      setError('Only Image (PNG, JPG, WEBP, GIF) and SVG files are supported here.');
      return;
    }

    setUploading(true);
    try {
      if (svg) {
        const svgText = await file.text();
        if (svgText && svgText.includes('<svg')) {
          window.dispatchEvent(
            new CustomEvent('upload-svg-to-editor', {
              detail: {
                svgText,
                fileName: file.name,
                pageIndex,
                file,
              },
            })
          );
          return;
        }
      }

      let finalFile = file;
      let finalDataUrl = '';
      // Optimizing would flatten an animated WebP to its first frame
      const isAnimated = isGif || await isAnimatedWebpSource({ file });
      if (!isAnimated && shouldOptimizeImage(file)) {
        try {
          const opt = await optimizeImageForWeb(file, { maxDimension: 2048, quality: 0.82 });
          finalFile = opt.file;
          finalDataUrl = opt.dataUrl;
        } catch {
          finalDataUrl = await fileToDataUrl(file);
        }
      } else {
        finalDataUrl = await fileToDataUrl(file);
      }

      const dataType = isAnimated ? 'gif' : 'image';
      window.dispatchEvent(
        new CustomEvent('upload-image-to-editor', {
          detail: {
            dataUrl: finalDataUrl,
            pageIndex,
            dataType,
            file: finalFile,
          },
        })
      );

      if (dataType === 'image') {
        const previewDataUrl = finalDataUrl.startsWith('data:')
          ? finalDataUrl
          : await fileToDataUrl(finalFile);
        setRecentUploads((prev) => [
          { id: Date.now(), name: finalFile.name, dataUrl: previewDataUrl, file: finalFile },
          ...prev.slice(0, 5),
        ]);
      }
    } catch (e) {
      setError(e.message || 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleReinsert = (item) => {
    window.dispatchEvent(
      new CustomEvent('upload-image-to-editor', {
        detail: {
          dataUrl: item.dataUrl,
          pageIndex,
          dataType: 'image',
          file: item.file,
        },
      })
    );
  };

  return (
    <div className="flex flex-col gap-[1vh] pb-[1vh]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.svg"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Drag & Drop / Browse Box */}
      <div
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer.files?.length) {
            handleFiles(e.dataTransfer.files);
          }
        }}
        className="w-full border-2 border-dashed border-gray-300 hover:border-[#4c5add] rounded-[0.55vw] bg-white hover:bg-gray-50/70 py-[3.2vh] px-[1vw] flex flex-col items-center justify-center text-center cursor-pointer transition-all group shadow-2xs"
      >
        <div className="w-[2.6vw] h-[2.6vw] min-w-[36px] min-h-[36px] rounded-full bg-gray-100 group-hover:bg-indigo-50 flex items-center justify-center text-gray-500 group-hover:text-[#4c5add] transition-colors mb-[0.8vh]">
          <Icon
            icon={uploading ? 'lucide:loader-2' : 'lucide:upload-cloud'}
            className={`w-[1.3vw] h-[1.3vw] ${uploading ? 'animate-spin' : ''}`}
          />
        </div>
        <p className="text-[0.78vw] font-semibold text-gray-800">
          {uploading ? 'Inserting image...' : 'Drag & drop or click to upload'}
        </p>
        <p className="text-[0.64vw] text-gray-400 mt-[0.3vh]">
          Supports PNG, JPG, WEBP, GIF, SVG (up to 50MB)
        </p>
      </div>

      {error && (
        <div className="text-[0.65vw] text-red-600 bg-red-50 border border-red-200 rounded-[0.4vw] px-[0.6vw] py-[0.5vh]">
          {error}
        </div>
      )}

      {recentUploads.length > 0 && (
        <div className="flex flex-col gap-[0.6vh]">
          <span className="text-[0.66vw] font-semibold text-gray-600">Uploaded This Session</span>
          <div className="grid grid-cols-2 gap-[0.45vw]">
            {recentUploads.map((item) => (
              <div
                key={item.id}
                className="group relative rounded-[0.45vw] border border-gray-200 bg-gray-50 overflow-hidden"
              >
                <img
                  src={item.dataUrl}
                  alt={item.name}
                  onClick={() => handleReinsert(item)}
                  className="w-full h-[10vh] object-cover cursor-pointer"
                  title="Click to insert onto page"
                />
                <div className="p-[0.3vw] flex items-center justify-between gap-[0.2vw] bg-white border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => handleReinsert(item)}
                    className="text-[0.58vw] font-semibold text-gray-700 hover:text-[#4c5add] cursor-pointer truncate"
                  >
                    + Add
                  </button>
                  {typeof onEditWithAi === 'function' && (
                    <button
                      type="button"
                      onClick={() => onEditWithAi({ dataUrl: item.dataUrl, name: item.name })}
                      className="inline-flex items-center gap-[0.15vw] text-[0.58vw] font-semibold text-[#4c5add] hover:underline cursor-pointer shrink-0"
                      title="Correct this image with AI prompt"
                    >
                      <Icon icon="lucide:wand-sparkles" className="w-[0.62vw] h-[0.62vw]" />
                      <span>Correct</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default UploadImagesPanel;
