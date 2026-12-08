/**
 * use3DPreviewManager.js
 * Manages 3D Model preview state, lighting/shadow configurations,
 * interactive hotspots, QR code customization, and 3D item DOM syncing.
 */

import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { resolveUploadsPath } from '../../../utils/assets/assetUtils';
import { useAuth, usePageEditorState } from '../../../store/hooks';
import { safeSerializeSvg } from '../utils/editorUtils';

/**
 * Read the LATEST data-interaction-value for a 3D item.
 * The item may be a live DOM element or a plain object from the interactions list
 * (which stores it as `value`), and it can be a stale snapshot. The live editor DOM
 * (rendered from the saved page html) is checked first so hotspots saved on the
 * previous modal close are always picked up.
 */
const readInteractionValue = (item) => {
  if (!item) return null;
  const id = item.id || (typeof item.getAttribute === 'function' ? item.getAttribute('id') : null);
  if (id && typeof document !== 'undefined') {
    const docs = [document.getElementById('main-flipbook-editor')?.contentDocument, document].filter(Boolean);
    for (const d of docs) {
      const v = d.getElementById?.(id)?.getAttribute?.('data-interaction-value');
      if (v) return v;
    }
  }
  if (typeof item.getAttribute === 'function') {
    const v = item.getAttribute('data-interaction-value');
    if (v) return v;
  }
  return item['data-interaction-value'] || item.value || null;
};

export const use3DPreviewManager = ({
  setPages,
  activePageIndex
}) => {
  const { user } = useAuth();
  const {
    set3DInspectorValues,
    setIs3DModalOpen: setRedux3DModalOpen,
    setPreview3DDataUrl: setRedux3DDataUrl,
    setCurrent3DVId: setRedux3DVId
  } = usePageEditorState();

  const [is3DModalOpen, setIs3DModalOpen] = useState(false);
  const [current3DItem, setCurrent3DItem] = useState(null);
  const [shadowStrength, setShadowStrength] = useState(80);
  const [shadowSoftness, setShadowSoftness] = useState(80);
  const [lightIntensity, setLightIntensity] = useState(1);
  const [addShadow, setAddShadow] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [autoRotateSpeed, setAutoRotateSpeed] = useState(1);
  const [lockMaxZoom, setLockMaxZoom] = useState(false);
  const [maxZoom, setMaxZoom] = useState(2);
  const [limitHorizontalRotation, setLimitHorizontalRotation] = useState(false);
  const [leftRotationLimit, setLeftRotationLimit] = useState(180);
  const [rightRotationLimit, setRightRotationLimit] = useState(180);
  const [limitVerticalRotation, setLimitVerticalRotation] = useState(false);
  const [upperViewLimit, setUpperViewLimit] = useState(180);
  const [lowerViewLimit, setLowerViewLimit] = useState(180);
  const [limitZoom, setLimitZoom] = useState(false);
  const [limitZoomIn, setLimitZoomIn] = useState(80);
  const [limitZoomOut, setLimitZoomOut] = useState(80);
  const [enablePan, setEnablePan] = useState(true);
  const [initialRotation, setInitialRotation] = useState({ x: 0, y: 0, z: 0 });
  const [modelScale, setModelScale] = useState(1);
  const [arHorizontalSurface, setArHorizontalSurface] = useState(true);
  const [arVerticalSurface, setArVerticalSurface] = useState(true);
  const [bgType, setBgType] = useState('transparent');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [customBg, setCustomBg] = useState(null);
  const [enableAR, setEnableAR] = useState(true);

  // QR Code & Text configuration
  const [qrText, setQrText] = useState('');
  const [qrColor, setQrColor] = useState('#000000');
  const [qrBgType, setQrBgType] = useState('transparent');
  const [qrBgColor, setQrBgColor] = useState('#ffffff');
  const [qrLevel, setQrLevel] = useState('M');
  const [qrDotType, setQrDotType] = useState('dots');
  const [qrCornerSquareType, setQrCornerSquareType] = useState('extra-rounded');
  const [qrCornerDotType, setQrCornerDotType] = useState('dot');
  const [qrLogo, setQrLogo] = useState(null);
  const [topText, setTopText] = useState('');
  const [bottomText, setBottomText] = useState('');

  // 3D Hotspots
  const [current3DHotspots, setCurrent3DHotspots] = useState([]);
  const [active3DHotspotId, setActive3DHotspotId] = useState(null);

  const current3DVId = useMemo(() => {
    if (!current3DItem) return null;
    try {
      const dataVal = readInteractionValue(current3DItem);
      if (dataVal && dataVal.startsWith('{')) {
        const parsed = JSON.parse(dataVal);
        return parsed.v_id || parsed.modelId || parsed.sourceModelId || null;
      }
    } catch  { /* ignore */ }
    return null;
  }, [current3DItem, is3DModalOpen]);

  // Load 3D model metadata and hotspots on open.
  // Hotspots saved on the page element are shown immediately; the DB copy (if any)
  // replaces them only when it actually contains hotspots, so an empty/missing DB
  // record (e.g. preset models) never wipes locally saved hotspots.
  useEffect(() => {
    if (!is3DModalOpen || !current3DItem) return;
    const dataVal = readInteractionValue(current3DItem);
    if (!dataVal || !dataVal.startsWith('{')) return;
    let cancelled = false;
    try {
      const parsed = JSON.parse(dataVal);
      setCurrent3DHotspots(Array.isArray(parsed.hotspots) ? parsed.hotspots : []);
      const modelId = parsed.v_id || parsed.modelId || parsed.sourceModelId || 'lookup';
      const lookupUrl = parsed.data || parsed.url || '';
      if (modelId !== 'lookup' || lookupUrl) {
        const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
        axios.get(`${backendUrl}/api/3d-models/get-model/${encodeURIComponent(modelId)}`, {
          params: {
            preferInteraction: '1',
            ...(lookupUrl && !String(lookupUrl).startsWith('blob:') && !String(lookupUrl).startsWith('data:') ? { url: lookupUrl } : {})
          },
          withCredentials: true
        })
          .then(res => {
            if (cancelled) return;
            const dbHotspots = res.data?.hotspots;
            if (Array.isArray(dbHotspots) && dbHotspots.length > 0) {
              setCurrent3DHotspots(dbHotspots);
            }
            if (!parsed.v_id && res.data?.v_id && current3DItem?.setAttribute) {
              try {
                const updatedParsed = { ...parsed, v_id: res.data.v_id };
                current3DItem.setAttribute('data-interaction-value', JSON.stringify(updatedParsed));
              } catch { /* ignore */ }
            }
          })
          .catch(err => console.warn("Failed to fetch 3D model hotspots:", err?.message || err));
      }
    } catch { /* ignore */ }
    return () => { cancelled = true; };
  }, [current3DItem, is3DModalOpen]);

  // Sync 3D config back to SVG element attribute when modal closes
  useEffect(() => {
    if (!is3DModalOpen && current3DItem) {
      const configObj = {
        shadowStrength, shadowSoftness, lightIntensity, addShadow, autoRotate, autoRotateSpeed, lockMaxZoom, maxZoom,
        limitHorizontalRotation, leftRotationLimit, rightRotationLimit,
        limitVerticalRotation, upperViewLimit, lowerViewLimit,
        limitZoom, limitZoomIn, limitZoomOut, enablePan,
        initialRotation, modelScale, arHorizontalSurface, arVerticalSurface,
        bgType, bgColor, customBg, enableAR,
        qrText, qrColor, qrBgType, qrBgColor, qrLevel, qrDotType, qrCornerSquareType, qrCornerDotType, qrLogo,
        topText, bottomText
      };

      setPages(prevPages => {
        const newPages = [...prevPages];
        if (!newPages[activePageIndex]) return newPages;
        const page = { ...newPages[activePageIndex] };
        if (page.html) {
          const parser = new DOMParser();
          const doc = parser.parseFromString(page.html, 'image/svg+xml');
          const el = doc.getElementById(current3DItem.id);
          if (el) {
            el.setAttribute('data-interaction-config', JSON.stringify(configObj));

            const dataVal = el.getAttribute('data-interaction-value');
            if (dataVal && dataVal.startsWith('{')) {
              try {
                const parsed = JSON.parse(dataVal);
                parsed.hotspots = Array.isArray(current3DHotspots) ? current3DHotspots : [];
                if (bottomText) {
                  parsed.name = bottomText;
                }
                const nextDataVal = JSON.stringify(parsed);
                el.setAttribute('data-interaction-value', nextDataVal);
                if (current3DItem && typeof current3DItem.setAttribute === 'function') {
                  current3DItem.setAttribute('data-interaction-value', nextDataVal);
                }

                if (parsed.v_id) {
                  const userEmail = user?.emailId || user?.email;
                  if (userEmail) {
                    const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
                    axios.post(`${backendUrl}/api/assets/3d-models/save-config`, {
                      emailId: userEmail,
                      v_id: parsed.v_id,
                      name: bottomText
                    }).catch(() => { });
                  }
                }
              } catch  { /* ignore */ }
            }

            page.html = safeSerializeSvg(doc) || page.html;
            newPages[activePageIndex] = page;
          }
        }
        return newPages;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is3DModalOpen]);

  const preview3DDataUrl = useMemo(() => {
    if (!current3DItem) return null;
    try {
      const val = readInteractionValue(current3DItem);
      if (!val) return null;

      let finalVal = val;
      if (val.startsWith('{')) {
        finalVal = JSON.parse(val).data || JSON.parse(val).url || val;
      }
      if (typeof finalVal === 'string' && (finalVal.startsWith('/storage/') || finalVal.startsWith('/uploads/'))) {
        finalVal = resolveUploadsPath(finalVal);
      }

      return finalVal;
    } catch { /* ignore */ }
    return null;
  }, [current3DItem, is3DModalOpen]);

  useEffect(() => {
    setRedux3DModalOpen(is3DModalOpen);
  }, [is3DModalOpen, setRedux3DModalOpen]);

  useEffect(() => {
    setRedux3DDataUrl(preview3DDataUrl);
  }, [preview3DDataUrl, setRedux3DDataUrl]);

  useEffect(() => {
    setRedux3DVId(current3DVId);
  }, [current3DVId, setRedux3DVId]);

  useEffect(() => {
    set3DInspectorValues({
      shadowStrength,
      shadowSoftness,
      autoRotate,
      autoRotateSpeed,
      lockMaxZoom,
      maxZoom,
      bgType,
      bgColor,
      customBg,
      enableAR,
      qrText,
      qrColor,
      qrBgType,
      qrBgColor,
      qrLevel,
      qrDotType,
      qrCornerSquareType,
      qrCornerDotType,
      qrLogo,
      topText,
      bottomText,
      current3DHotspots,
      active3DHotspotId
    });
  }, [
    shadowStrength, shadowSoftness, autoRotate, autoRotateSpeed, lockMaxZoom, maxZoom,
    bgType, bgColor, customBg, enableAR, qrText, qrColor, qrBgType, qrBgColor, qrLevel,
    qrDotType, qrCornerSquareType, qrCornerDotType, qrLogo, topText, bottomText,
    current3DHotspots, active3DHotspotId
  ]);

  return {
    is3DModalOpen,
    setIs3DModalOpen,
    current3DItem,
    setCurrent3DItem,
    current3DVId,
    preview3DDataUrl,
    shadowStrength, setShadowStrength,
    shadowSoftness, setShadowSoftness,
    lightIntensity, setLightIntensity,
    addShadow, setAddShadow,
    autoRotate, setAutoRotate,
    autoRotateSpeed, setAutoRotateSpeed,
    lockMaxZoom, setLockMaxZoom,
    maxZoom, setMaxZoom,
    limitHorizontalRotation, setLimitHorizontalRotation,
    leftRotationLimit, setLeftRotationLimit,
    rightRotationLimit, setRightRotationLimit,
    limitVerticalRotation, setLimitVerticalRotation,
    upperViewLimit, setUpperViewLimit,
    lowerViewLimit, setLowerViewLimit,
    limitZoom, setLimitZoom,
    limitZoomIn, setLimitZoomIn,
    limitZoomOut, setLimitZoomOut,
    enablePan, setEnablePan,
    initialRotation, setInitialRotation,
    modelScale, setModelScale,
    arHorizontalSurface, setArHorizontalSurface,
    arVerticalSurface, setArVerticalSurface,
    bgType, setBgType,
    bgColor, setBgColor,
    customBg, setCustomBg,
    enableAR, setEnableAR,
    qrText, setQrText,
    qrColor, setQrColor,
    qrBgType, setQrBgType,
    qrBgColor, setQrBgColor,
    qrLevel, setQrLevel,
    qrDotType, setQrDotType,
    qrCornerSquareType, setQrCornerSquareType,
    qrCornerDotType, setQrCornerDotType,
    qrLogo, setQrLogo,
    topText, setTopText,
    bottomText, setBottomText,
    current3DHotspots, setCurrent3DHotspots,
    active3DHotspotId, setActive3DHotspotId
  };
};
