import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { Sun, RefreshCw } from 'lucide-react';

function isHdrOrExr(url) {
  if (!url) return false;
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.exr') || clean.endsWith('.hdr');
}

export default function HdriThumbnail({ url, preview, alt = 'HDRI Preview', className = '' }) {
  const mountRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const hasImagePreview = Boolean(preview) && !isHdrOrExr(preview);
  const hdriSource = isHdrOrExr(url) ? url : isHdrOrExr(preview) ? preview : null;

  useEffect(() => {
    if (hasImagePreview || !hdriSource || !mountRef.current) {
      if (!hdriSource && !hasImagePreview) {
        setLoading(false);
        setError(true);
      }
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(false);

    const container = mountRef.current;
    const width = container.clientWidth || 300;
    const height = container.clientHeight || 160;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    container.appendChild(renderer.domElement);

    const isExr = hdriSource.split('?')[0].toLowerCase().endsWith('.exr');
    const loader = isExr ? new EXRLoader() : new RGBELoader();

    let quadGeo = null;
    let quadMat = null;
    let loadedTexture = null;

    loader.load(
      hdriSource,
      (texture) => {
        if (!isMounted) {
          texture.dispose();
          return;
        }
        loadedTexture = texture;
        texture.colorSpace = THREE.LinearSRGBColorSpace;
        texture.needsUpdate = true;

        quadGeo = new THREE.PlaneGeometry(2, 2);
        quadMat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: true });
        const quad = new THREE.Mesh(quadGeo, quadMat);
        scene.add(quad);

        renderer.render(scene, camera);
        setLoading(false);
      },
      undefined,
      (err) => {
        if (!isMounted) return;
        console.warn('Failed to load HDRI preview:', err);
        setError(true);
        setLoading(false);
      }
    );

    const resizeObserver = new ResizeObserver(() => {
      if (!container || !loadedTexture) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        renderer.setSize(w, h);
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    return () => {
      isMounted = false;
      resizeObserver.disconnect();
      if (quadGeo) quadGeo.dispose();
      if (quadMat) quadMat.dispose();
      if (loadedTexture) loadedTexture.dispose();
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
      scene.clear();
    };
  }, [hasImagePreview, hdriSource]);

  if (hasImagePreview) {
    return (
      <img
        src={preview}
        alt={alt}
        className={`w-full h-full object-cover ${className}`}
        onError={() => setError(true)}
      />
    );
  }

  if (error || !hdriSource) {
    return (
      <div className={`w-full h-full flex items-center justify-center bg-gray-100 ${className}`}>
        <Sun className="w-[2.8vw] h-[2.8vw] text-amber-400 stroke-1" />
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full overflow-hidden flex items-center justify-center ${className}`}>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-100/80 z-10">
          <RefreshCw className="w-[1.4vw] h-[1.4vw] text-[#ea543a] animate-spin" />
        </div>
      )}
      <div ref={mountRef} className="w-full h-full pointer-events-none" />
    </div>
  );
}

