import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import FlipBookEngine from '../../FlipBookEngine/index';
import BookmarkTab from './BookmarkTab';
import TooltipOverlay from './TooltipOverlay';
import BookZoomContainer from '../../common/BookZoomContainer';

const TurnJsBookRenderer = React.memo(({
    augmentedPages,
    v_id,
    WIDTH,
    HEIGHT,
    flipTime,
    flipStyle, // Added flipStyle prop
    useHardCover,
    makeFirstLastPageHard,
    selectCustomHardPages,
    customHardPages,
    targetPage,
    bookRef,
    onFlip,
    cornerRadius,
    pageOpacity,
    textureStyle,
    shadowActive,
    shadowStyle,
    shadowFilter,
    currentPage,
    pagesCount,
    bookmarks,
    bookmarkSpacing = 5,
    onPageClick,
    settings,
    setShowViewBookmarkPopup,
    buildPageDoc, // Accept custom builder
    activeLayout,
    singlePage = false,
    onTurning,
    interactionZoom,
    activeTooltip,
    isTurnJs,
    physicalZoom,
    watermarkSettings,
    onBookReady,
    currentZoom = 1,
    setCurrentZoom,
    maxZoom = 2,
    twoClickToZoom = false,
    isZoomEnabled = true,
    zoomPan = { x: 0, y: 0 },
    setZoomPan,
    isTablet = false,
    isMobile = false,
    offset = 0,
}) => {
    const onLandedRef = useRef(() => {});
    const turnOnFlip = useCallback((evt) => {
        const logicalIndex = typeof evt === 'object' && evt !== null ? evt.data : evt;
        if (onFlip) onFlip({ data: logicalIndex });
        onLandedRef.current(logicalIndex); // page has landed: bookmarks may fade back in
    }, [onFlip]);

    // Direction of the turn in progress ('next' | 'prev'): from turn.js's target page, or from the
    // pointer side while a corner is peeled by hand.
    const currentPageRef = useRef(currentPage);
    const turnDirRef = useRef(null);
    const pointerDirRef = useRef('next');
    const applyTurningLeafRef = useRef(() => {});
    const turningFiredRef = useRef(false); // a real turn (not just a peel) is under way
    const peelLeafRef = useRef(null); // exact leaf being peeled, from turn.js's own 'start' event
    const pendingTargetRef = useRef(null);
    const landedPageRef = useRef(null);
    const hiddenLeavesRef = useRef(new Set());

    const turnOnTurning = useCallback((evt) => {
        const logicalIndex = typeof evt === 'object' && evt !== null ? evt.data : evt;
        const effectiveFrom = pendingTargetRef.current !== null ? pendingTargetRef.current : currentPageRef.current;
        if (typeof logicalIndex === 'number' && typeof effectiveFrom === 'number' && logicalIndex !== effectiveFrom) {
            turnDirRef.current = logicalIndex > effectiveFrom ? 'next' : 'prev';
            turningFiredRef.current = true;
            applyTurningLeafRef.current(true, effectiveFrom, logicalIndex);
        }
        if (onTurning) onTurning({ data: logicalIndex });
    }, [onTurning]);

    const zoomStyle = useMemo(() => {
        if (!interactionZoom) {
            return {};
        }

        const { rect, pageNumber, scale } = interactionZoom;
        const pageRatioX = WIDTH / rect.windowWidth;
        const pageRatioY = HEIGHT / rect.windowHeight;
        const centerXInPage = (rect.left + rect.width / 2) * pageRatioX;
        const centerYInPage = (rect.top + rect.height / 2) * pageRatioY;
        const bookX = (pageNumber % 2 === 0 || singlePage ? 0 : WIDTH) + centerXInPage;
        const bookY = centerYInPage;
        return {
            transformOrigin: `${bookX}px ${bookY}px`,
            transform: `scale(${scale})`,
            transition: 'transform 0.3s ease'
        };
    }, [interactionZoom, WIDTH, HEIGHT, singlePage, isTurnJs, physicalZoom]);

    const isZoomedIn = interactionZoom && interactionZoom.scale > 1;

    // Only the bookmarks on the sheet that is turning (i.e. switching side) fade out; the rest stay
    // visible. They stay hidden until the new page index arrives so a tab never flashes on its old
    // side, then fade back in on the new side.
    const bookWrapRef = useRef(null);
    const turnStartPageRef = useRef(null);
    const revealTimerRef = useRef(null);
    const movingRef = useRef(false);
    const [hiddenLeaves, setHiddenLeaves] = useState(() => new Set());
    hiddenLeavesRef.current = hiddenLeaves;

    const reveal = useCallback(() => {
        clearTimeout(revealTimerRef.current);
        turnStartPageRef.current = null;
        turnDirRef.current = null;
        turningFiredRef.current = false;
        peelLeafRef.current = null;
        pendingTargetRef.current = null;
        landedPageRef.current = null;
        setHiddenLeaves((prev) => (prev.size === 0 ? prev : new Set()));
    }, []);

    // Reveal only once the engine reports the page has landed AND React has committed the new
    // currentPage so a tab never flashes on its old side.
    onLandedRef.current = (landedLogical) => {
        if (turnStartPageRef.current === null && hiddenLeavesRef.current.size === 0) return;
        clearTimeout(revealTimerRef.current);
        if (typeof landedLogical === 'number' && landedLogical !== currentPageRef.current) {
            landedPageRef.current = landedLogical;
            revealTimerRef.current = setTimeout(reveal, 120);
        } else {
            reveal();
        }
    };

    applyTurningLeafRef.current = (fromTurning = false, fromOverride = null, toOverride = null) => {
        if (fromTurning && typeof fromOverride === 'number' && typeof toOverride === 'number') {
            // Exact jump/turn range: update start/target even if a previous turn hadn't finished revealing yet
            turnStartPageRef.current = fromOverride;
            pendingTargetRef.current = toOverride;
            landedPageRef.current = null;
        } else if (turnStartPageRef.current === null) {
            if (!fromTurning) return;
            turnStartPageRef.current = currentPageRef.current; // button/jump turn: starts here
        } else if (!fromTurning && turningFiredRef.current) {
            // turnOnTurning already set the exact turning leaves; don't let MutationObserver overwrite with a single-leaf guess
            return;
        }

        clearTimeout(revealTimerRef.current);
        // Safety net: never leave a bookmark hidden if a landing event is missed
        revealTimerRef.current = setTimeout(reveal, 3000);
        const cp = Math.max(0, turnStartPageRef.current || 0);

        if (!singlePage && fromTurning && typeof toOverride === 'number') {
            const minLeaf = Math.floor(Math.min(cp, toOverride) / 2);
            const maxLeaf = Math.floor(Math.max(cp, toOverride) / 2);
            const nextHidden = new Set();
            for (let leaf = minLeaf; leaf <= maxLeaf; leaf++) {
                if ((cp >= 2 * leaf + 1) !== (toOverride >= 2 * leaf + 1)) {
                    nextHidden.add(leaf);
                }
            }
            setHiddenLeaves(nextHidden);
            return;
        }

        // A lone front cover can only turn forward and a lone back cover only backward (the book is
        // shifted to centre them, so the pointer side is not reliable there).
        const total = pagesCount || augmentedPages?.length || 0;
        const dir = turnDirRef.current
            || (cp === 0 ? 'next' : null)
            || (!singlePage && total > 0 && cp >= total - 1 ? 'prev' : null)
            || pointerDirRef.current;
        // The peeled leaf is exact when turn.js told us; otherwise a forward turn flips the leaf of the
        // right page and a backward turn un-flips the leaf of the left page.
        const leaf = peelLeafRef.current !== null
            ? peelLeafRef.current
            : (dir === 'prev' ? Math.floor((cp - 1) / 2) : Math.floor((cp + 1) / 2));
        setHiddenLeaves(new Set([leaf]));
    };

    useEffect(() => {
        const el = bookWrapRef.current;
        if (!el) return undefined;
        const SEL = '.fbe-is-turning, .fbe-is-dragging, .fbe-is-flipping';
        const onPointer = (e) => {
            if (movingRef.current) return; // keep the side the peel started from
            const p = e.touches ? e.touches[0] : e;
            if (!p) return;
            const r = el.getBoundingClientRect();
            pointerDirRef.current = p.clientX >= r.left + r.width / 2 ? 'next' : 'prev';
        };
        const check = () => {
            const now = Boolean(el.querySelector(SEL));
            if (now === movingRef.current) return;
            movingRef.current = now;
            clearTimeout(revealTimerRef.current);
            if (now) {
                if (turnStartPageRef.current === null) turnStartPageRef.current = currentPageRef.current;
                applyTurningLeafRef.current();
            } else if (!turningFiredRef.current && turnStartPageRef.current !== null) {
                // Peel released without turning: fade back in place
                clearTimeout(revealTimerRef.current);
                revealTimerRef.current = setTimeout(reveal, 300);
            }
            // A real turn reveals from onFlip (page landed)
        };
        // turn.js events bubble from the book element: 'start' names the page being peeled (exact
        // leaf, no guessing from the pointer); 'end' without a turn means the peel was let go.
        const onStart = (e, pageObj, corner) => {
            if (!corner || !pageObj?.page || e?.isDefaultPrevented?.()) return; // blocked peel
            if (turnStartPageRef.current === null) turnStartPageRef.current = currentPageRef.current;
            peelLeafRef.current = Math.floor((pageObj.page - 1) / 2);
            applyTurningLeafRef.current();
        };
        const onEnd = (_e, _pageObj, turned) => {
            if (turned || turningFiredRef.current || turnStartPageRef.current === null) return;
            clearTimeout(revealTimerRef.current);
            revealTimerRef.current = setTimeout(() => { if (!turningFiredRef.current) reveal(); }, 250);
        };
        // jQuery is loaded by the flip engine after mount: attach as soon as it is there
        let bound$ = null;
        const bindJq = () => {
            if (bound$ || !window.jQuery) return Boolean(bound$);
            bound$ = window.jQuery;
            bound$(el).on('start.fbeBookmarks', onStart).on('end.fbeBookmarks', onEnd);
            return true;
        };
        const jqPoll = bindJq() ? null : setInterval(() => { if (bindJq()) clearInterval(jqPoll); }, 250);
        el.addEventListener('pointermove', onPointer, true);
        el.addEventListener('pointerdown', onPointer, true);
        el.addEventListener('touchstart', onPointer, { capture: true, passive: true });
        const mo = new MutationObserver(check);
        mo.observe(el, { attributes: true, attributeFilter: ['class'], subtree: true });
        return () => {
            mo.disconnect();
            clearTimeout(revealTimerRef.current);
            clearInterval(jqPoll);
            if (bound$) bound$(el).off('.fbeBookmarks');
            el.removeEventListener('pointermove', onPointer, true);
            el.removeEventListener('pointerdown', onPointer, true);
            el.removeEventListener('touchstart', onPointer, true);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        currentPageRef.current = currentPage;
        if (landedPageRef.current !== null && landedPageRef.current === currentPage) {
            reveal();
        }
    }, [currentPage, reveal]);



    return (
        <BookZoomContainer
            zoom={currentZoom}
            setZoom={setCurrentZoom}
            maxZoom={maxZoom}
            twoClickToZoom={twoClickToZoom}
            isZoomEnabled={isZoomEnabled}
            pan={zoomPan}
            setPan={setZoomPan}
            width={WIDTH}
            height={HEIGHT}
            singlePage={singlePage}
            currentPage={currentPage}
            pagesCount={pagesCount}
            offset={offset}
            className="relative"
        >
        <div
            ref={bookWrapRef}
            className="relative"
            style={{
                width: singlePage ? WIDTH : WIDTH * 2,
                height: HEIGHT,
                opacity: pageOpacity ?? 1,
                ...zoomStyle,
                transform: zoomStyle?.transform ? `${zoomStyle.transform} translateZ(0)` : undefined,
                willChange: isZoomedIn ? 'transform' : undefined,
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                zIndex: isZoomedIn ? 50 : 1,
                // No book drop-shadow: as a filter it was re-blurred on every animation frame (first turn
                // 15–30fps), and a static box-shadow layer showed on empty halves of the spread.
                transition: isZoomedIn ? 'transform 0.3s ease' : undefined
            }}
        >
            <FlipBookEngine
                ref={bookRef}
                pages={augmentedPages}
                v_id={v_id}
                width={WIDTH}
                height={HEIGHT}
                flipTime={flipTime}
                flipStyle={flipStyle} // Pass flipStyle to FlipBookEngine
                hardCovers={useHardCover}
                makeFirstLastPageHard={makeFirstLastPageHard}
                selectCustomHardPages={selectCustomHardPages}
                customHardPages={customHardPages}
                onFlip={turnOnFlip}
                onTurning={turnOnTurning}
                startPage={targetPage}
                buildPageDoc={buildPageDoc}
                cornerRadius={cornerRadius}
                activeLayout={activeLayout}
                textureStyle={textureStyle}
                singlePage={singlePage}
                pageOpacity={pageOpacity}
                useMouseEvents={settings?.navigation?.dragToTurn ?? true}
                watermarkSettings={watermarkSettings}
                onBookReady={onBookReady}
                bookShadow={shadowActive && shadowStyle && shadowStyle !== 'none' ? shadowStyle : 'none'}
                bookShadowFilter={shadowActive && shadowFilter && shadowFilter !== 'none' ? shadowFilter : 'none'}
            />

            {/* Bookmarks rendering */}<div
                className="absolute top-0 pointer-events-none"
                style={{
                    // Follow the engine's drag nudge so tabs stay glued to the page while it is pulled by hand
                    translate: 'var(--fbe-book-nudge, 0px) 0',
                    transition: 'translate var(--fbe-book-nudge-dur, 0s) cubic-bezier(0.45, 0, 0.2, 1)',
                    width: '100%', height: '100%', left: '0%', zIndex: 200 }}
            >
                {(() => {
                    const realPageCount = (augmentedPages || []).filter((p) => !p?.isTransparentSheet).length;
                    if (settings?.navigation?.bookmark === false || realPageCount < 4) return null;
                    const bmItems = settings?.navigation?.bookmarkSettings?.items;
                    if (!bmItems || bmItems.length === 0) return null;
                    return bmItems.map((bm, idx) => {
                        // parse 'Pg X' into pageIndex (0-indexed)
                        const pageNumMatch = bm.page ? bm.page.match(/\d+/) : null;
                        const pageIndex = pageNumMatch ? parseInt(pageNumMatch[0], 10) - 1 : 0;
                        const label = bm.title || '';
                        const color = settings?.navigation?.bookmarkSettings?.color || '#C45A5A';

                        return (
                            <BookmarkTab
                                key={`bm-${idx}`}
                                label={label}
                                color={color}
                                pageIndex={pageIndex}
                                currentPage={currentPage}
                                hidden={hiddenLeaves.has(Math.floor(pageIndex / 2))}
                                index={idx}
                                spacing={bookmarkSpacing}
                                styleIdx={settings?.navigation?.bookmarkSettings?.style || 1}
                                font={settings?.navigation?.bookmarkSettings?.font || 'Poppins'}
                                flipTime={flipTime}
                                singlePage={singlePage}
                                isTablet={isTablet}
                                isMobile={isMobile}
                                bookHeight={HEIGHT}
                                onClick={() => {
                                    onPageClick && onPageClick(pageIndex);
                                }}
                            />
                        );
                    });
                })()}
            </div>

            {/* Cursor hint when zoomed in - pointer-events:none so clicks pass through to iframes */}
            {isZoomedIn && (
                <div
                    style={{
                        position: 'absolute',
                        top: 0, left: 0,
                        width: '100%', height: '100%',
                        zIndex: 200,
                        cursor: 'zoom-out',
                        background: 'transparent',
                        pointerEvents: 'none'
                    }}
                />
            )}
            {createPortal(
                <AnimatePresence>
                    {activeTooltip && (
                        <TooltipOverlay key={activeTooltip.elementId || 'tooltip'} tooltip={activeTooltip} />
                    )}
                </AnimatePresence>,
                document.fullscreenElement || document.body
            )}
        </div>
        </BookZoomContainer>
    );
});


export default TurnJsBookRenderer;
