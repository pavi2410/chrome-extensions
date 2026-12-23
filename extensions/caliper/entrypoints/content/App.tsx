import { useState, useEffect, useRef, useCallback } from 'react';
import type { Guide, CaliperMessage, CaliperState, GridConfig } from '@/lib/types';
import {
  DEFAULT_GRID,
  DEFAULT_BASELINE,
  DEFAULT_GUIDE_COLOR,
  GRID_PRESETS,
  BASELINE_PRESETS,
  BREAKPOINTS,
} from '@/lib/constants';
import { loadGuides, saveGuides } from '@/lib/storage';

function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r}, ${g}, ${b}`;
}

// From the page, elementFromPoint reports the shadow host rather than elements inside it
function isCaliperElement(el: Element): boolean {
  return el.closest('caliper-overlay') !== null;
}

function getBreakpoint(w: number): string {
  return BREAKPOINTS.find(([, min]) => w >= min)?.[0] ?? 'xs';
}

const RULER_SIZE = 20;

function tickLength(position: number): number {
  if (position % 100 === 0) return 12;
  return position % 50 === 0 ? 8 : 4;
}

function prepareRuler(canvas: HTMLCanvasElement, width: number, height: number, dpr: number): CanvasRenderingContext2D {
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = 'rgba(13,13,18,0.85)';
  ctx.fillRect(0, 0, width, height);
  ctx.font = '9px monospace';
  ctx.textBaseline = 'top';
  return ctx;
}

const hostname = location.hostname;

const DEFAULT_STATE: CaliperState = {
  gridVisible: false,
  baselineVisible: false,
  guidesActive: false,
  measureActive: false,
  rulersVisible: false,
  gridColumns: DEFAULT_GRID.columns,
  gridMaxWidth: DEFAULT_GRID.maxWidth,
  gridGutter: DEFAULT_GRID.gutter,
  gridMargin: DEFAULT_GRID.margin,
  gridOpacity: DEFAULT_GRID.opacity,
  gridColor: DEFAULT_GRID.color,
  baselineSize: DEFAULT_BASELINE.size,
  guideColor: DEFAULT_GUIDE_COLOR,
  guideCount: 0,
};

function toGridPatch(nextGrid: GridConfig): Pick<CaliperState, 'gridColumns' | 'gridMaxWidth' | 'gridGutter' | 'gridMargin' | 'gridOpacity' | 'gridColor'> {
  return {
    gridColumns: nextGrid.columns,
    gridMaxWidth: nextGrid.maxWidth,
    gridGutter: nextGrid.gutter,
    gridMargin: nextGrid.margin,
    gridOpacity: nextGrid.opacity,
    gridColor: nextGrid.color,
  };
}

export default function App() {
  // ── Feature visibility ─────────────────────────────────
  const [gridVisible, setGridVisible] = useState(false);
  const [baselineVisible, setBaselineVisible] = useState(false);
  const [guidesActive, setGuidesActive] = useState(false);
  const [measureActive, setMeasureActive] = useState(false);
  const [rulersVisible, setRulersVisible] = useState(false);
  const [cursorCoordsVisible, setCursorCoordsVisible] = useState(false);

  // ── Config ─────────────────────────────────────────────
  const [grid, setGrid] = useState<GridConfig>({ ...DEFAULT_GRID });
  const [baselineSize, setBaselineSize] = useState(DEFAULT_BASELINE.size);
  const [guideColor, setGuideColor] = useState(DEFAULT_GUIDE_COLOR);

  // ── Guides ─────────────────────────────────────────────
  const [guides, setGuides] = useState<Guide[]>([]);
  const nextGuideId = useRef(1);
  const [renamingGuideId, setRenamingGuideId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const renameCancelled = useRef(false);

  // ── Measure ────────────────────────────────────────────
  const [lockedElement, setLockedElement] = useState<HTMLElement | null>(null);
  const [measureInfo, setMeasureInfo] = useState<{
    rect: DOMRect;
    margin: { top: number; right: number; bottom: number; left: number };
    padding: { top: number; right: number; bottom: number; left: number };
    tag: string;
    mouseX: number;
    mouseY: number;
  } | null>(null);
  const [distanceInfo, setDistanceInfo] = useState<{
    hGap: { x1: number; x2: number; y: number } | null;
    vGap: { y1: number; y2: number; x: number } | null;
  } | null>(null);

  // ── Cursor ─────────────────────────────────────────────
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
  const lastCursor = useRef<{ x: number; y: number } | null>(null);

  // ── Toast ──────────────────────────────────────────────
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Rulers ─────────────────────────────────────────────
  const rulerHRef = useRef<HTMLCanvasElement>(null);
  const rulerVRef = useRef<HTMLCanvasElement>(null);

  // ── Measure layer ref ──────────────────────────────────
  const measureLayerRef = useRef<HTMLDivElement>(null);

  // ── Viewport ───────────────────────────────────────────
  const [viewport, setViewport] = useState({
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  });

  const anyActive = gridVisible || baselineVisible || guidesActive || measureActive || rulersVisible;
  const mainFeatureActive = gridVisible || guidesActive || measureActive;

  const stateRef = useRef<CaliperState>(DEFAULT_STATE);
  const gridRef = useRef<GridConfig>(DEFAULT_GRID);

  // ── Toast helper ───────────────────────────────────────
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastVisible(false), 2000);
  }, []);

  const updateStateRef = useCallback((patch: Partial<CaliperState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    return stateRef.current;
  }, []);

  useEffect(() => {
    gridRef.current = grid;
    stateRef.current = {
      gridVisible,
      baselineVisible,
      guidesActive,
      measureActive,
      rulersVisible,
      ...toGridPatch(grid),
      baselineSize,
      guideColor,
      guideCount: guides.length,
    };
  }, [gridVisible, baselineVisible, guidesActive, measureActive, rulersVisible, grid, baselineSize, guideColor, guides.length]);

  // ── Toggle helpers with toast ──────────────────────────
  const toggleGrid = useCallback((v?: boolean) => {
    const next = v ?? !stateRef.current.gridVisible;
    updateStateRef({ gridVisible: next });
    setGridVisible(next);
    toast(next ? 'Column grid ON' : 'Column grid OFF');
  }, [toast, updateStateRef]);
  const toggleBaseline = useCallback((v?: boolean) => {
    const next = v ?? !stateRef.current.baselineVisible;
    updateStateRef({ baselineVisible: next });
    setBaselineVisible(next);
    toast(next ? 'Baseline grid ON' : 'Baseline grid OFF');
  }, [toast, updateStateRef]);
  const toggleGuides = useCallback((v?: boolean) => {
    const next = v ?? !stateRef.current.guidesActive;
    updateStateRef({ guidesActive: next });
    setGuidesActive(next);
    toast(next ? 'Guide mode ON' : 'Guide mode OFF');
  }, [toast, updateStateRef]);
  const toggleMeasure = useCallback((v?: boolean) => {
    const next = v ?? !stateRef.current.measureActive;
    updateStateRef({ measureActive: next });
    setMeasureActive(next);
    if (!next) {
      setLockedElement(null);
      setMeasureInfo(null);
      setDistanceInfo(null);
    }
    toast(next ? 'Measure mode ON' : 'Measure mode OFF');
  }, [toast, updateStateRef]);
  const toggleRulers = useCallback((v?: boolean) => {
    const next = v ?? !stateRef.current.rulersVisible;
    updateStateRef({ rulersVisible: next });
    setRulersVisible(next);
    toast(next ? 'Rulers ON' : 'Rulers OFF');
  }, [toast, updateStateRef]);

  // ── Message listener ───────────────────────────────────
  useEffect(() => {
    const handler = (msg: CaliperMessage, _sender: any, sendResponse: (r: CaliperState) => void) => {
      switch (msg.action) {
        case 'toggle-grid': toggleGrid(msg.value); break;
        case 'toggle-baseline': toggleBaseline(msg.value); break;
        case 'toggle-guides': toggleGuides(msg.value); break;
        case 'toggle-measure': toggleMeasure(msg.value); break;
        case 'toggle-rulers': toggleRulers(msg.value); break;
        case 'update-grid':
          {
            const nextGrid = {
              ...gridRef.current,
            ...(msg.columns !== undefined && { columns: msg.columns }),
            ...(msg.maxWidth !== undefined && { maxWidth: msg.maxWidth }),
            ...(msg.gutter !== undefined && { gutter: msg.gutter }),
            ...(msg.margin !== undefined && { margin: msg.margin }),
            ...(msg.opacity !== undefined && { opacity: msg.opacity }),
            ...(msg.color !== undefined && { color: msg.color }),
            };
            gridRef.current = nextGrid;
            updateStateRef(toGridPatch(nextGrid));
            setGrid(nextGrid);
          }
          break;
        case 'update-baseline':
          if (msg.size !== undefined) {
            updateStateRef({ baselineSize: msg.size });
            setBaselineSize(msg.size);
          }
          break;
        case 'update-guide-color':
          if (msg.color !== undefined) {
            updateStateRef({ guideColor: msg.color });
            setGuideColor(msg.color);
          }
          break;
        case 'clear-guides':
          updateStateRef({ guideCount: 0 });
          setGuides([]);
          saveGuides(hostname, []);
          toast('All guides cleared');
          break;
        case 'apply-preset': {
          const p = msg.preset;
          if (p in GRID_PRESETS) {
            const nextGrid = { ...gridRef.current, ...GRID_PRESETS[p] };
            gridRef.current = nextGrid;
            updateStateRef({ ...toGridPatch(nextGrid), gridVisible: true });
            setGrid(nextGrid);
            setGridVisible(true);
            toast(`Preset: ${p}`);
            break;
          }
          const size = BASELINE_PRESETS[p];
          if (size !== undefined) {
            updateStateRef({ baselineSize: size, baselineVisible: true });
            setBaselineSize(size);
            setBaselineVisible(true);
            toast(`Baseline: ${p}`);
          }
          break;
        }
        case 'get-state':
          break;
      }
      sendResponse(stateRef.current);
      return false;
    };

    browser.runtime.onMessage.addListener(handler);
    return () => browser.runtime.onMessage.removeListener(handler);
  }, [toggleGrid, toggleBaseline, toggleGuides, toggleMeasure, toggleRulers, toast, updateStateRef]);

  // ── Load saved guides ──────────────────────────────────
  const guidesLoaded = useRef(false);
  useEffect(() => {
    loadGuides(hostname).then(saved => {
      guidesLoaded.current = true;
      if (saved.length > 0) {
        setGuides(saved);
        nextGuideId.current = Math.max(...saved.map(g => g.id)) + 1;
        updateStateRef({ guideCount: saved.length });
      }
    });
  }, [updateStateRef]);

  // ── Persist guides on change ───────────────────────────
  const guidesRef = useRef(guides);
  useEffect(() => {
    guidesRef.current = guides;
    updateStateRef({ guideCount: guides.length });
    // Saving before the load resolves would overwrite the stored guides
    if (guidesLoaded.current) saveGuides(hostname, guides);
  }, [guides, updateStateRef]);

  // ── Keyboard listener ──────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // e.target is retargeted to the shadow host, so read the real target from the path
      const target = e.composedPath()[0];
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.matches('input, textarea, select'))
      ) return;

      if ((e.key === 'c' || e.key === 'C') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (!mainFeatureActive) return;
        setCursorCoordsVisible(prev => !prev);
      }
      if (e.key === 'Escape') {
        if (measureActive) { toggleMeasure(false); return; }
        if (guidesActive) { toggleGuides(false); return; }
        if (gridVisible) toggleGrid(false);
        if (baselineVisible) toggleBaseline(false);
        if (rulersVisible) toggleRulers(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mainFeatureActive, measureActive, guidesActive, gridVisible, baselineVisible, rulersVisible, toggleMeasure, toggleGuides, toggleGrid, toggleBaseline, toggleRulers]);

  // ── Mouse move (cursor coords + measure) ───────────────
  useEffect(() => {
    const measureAt = (x: number, y: number) => {
      // elementFromPoint trick — temporarily disable pointer events on our layer
      const layer = measureLayerRef.current;
      if (layer) layer.style.pointerEvents = 'none';
      const target = document.elementFromPoint(x, y) as HTMLElement | null;
      if (layer) layer.style.pointerEvents = '';

      if (!target || isCaliperElement(target)) {
        if (!lockedElement) {
          setMeasureInfo(null);
          setDistanceInfo(null);
        }
        return;
      }

      const rect = target.getBoundingClientRect();
      const cs = getComputedStyle(target);
      const tag = target.tagName.toLowerCase();
      const id = target.id ? `#${target.id}` : '';
      const cls = Array.from(target.classList).filter(c => !c.startsWith('caliper')).slice(0, 2).map(c => `.${c}`).join('');

      setMeasureInfo({
        rect,
        margin: {
          top: parseFloat(cs.marginTop) || 0,
          right: parseFloat(cs.marginRight) || 0,
          bottom: parseFloat(cs.marginBottom) || 0,
          left: parseFloat(cs.marginLeft) || 0,
        },
        padding: {
          top: parseFloat(cs.paddingTop) || 0,
          right: parseFloat(cs.paddingRight) || 0,
          bottom: parseFloat(cs.paddingBottom) || 0,
          left: parseFloat(cs.paddingLeft) || 0,
        },
        tag: `<${tag}${id}${cls}>`,
        mouseX: x,
        mouseY: y,
      });

      // Distance to locked element
      if (lockedElement && lockedElement !== target) {
        const lr = lockedElement.getBoundingClientRect();
        const hGap = lr.right <= rect.left
          ? { x1: lr.right, x2: rect.left, y: (Math.max(lr.top, rect.top) + Math.min(lr.bottom, rect.bottom)) / 2 }
          : rect.right <= lr.left
            ? { x1: rect.right, x2: lr.left, y: (Math.max(lr.top, rect.top) + Math.min(lr.bottom, rect.bottom)) / 2 }
            : null;
        const vGap = lr.bottom <= rect.top
          ? { y1: lr.bottom, y2: rect.top, x: (Math.max(lr.left, rect.left) + Math.min(lr.right, rect.right)) / 2 }
          : rect.bottom <= lr.top
            ? { y1: rect.bottom, y2: lr.top, x: (Math.max(lr.left, rect.left) + Math.min(lr.right, rect.right)) / 2 }
            : null;
        setDistanceInfo({ hGap, vGap });
      } else {
        setDistanceInfo(null);
      }
    };

    const onMove = (e: MouseEvent) => {
      const pos = { x: e.clientX, y: e.clientY };
      lastCursor.current = pos;
      setCursorPos(pos);
      if (measureActive) measureAt(pos.x, pos.y);
    };
    // Scrolling moves elements under a still cursor
    const onScroll = () => {
      if (measureActive && lastCursor.current) measureAt(lastCursor.current.x, lastCursor.current.y);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [measureActive, lockedElement]);

  // ── Measure click (lock/unlock) ────────────────────────
  useEffect(() => {
    if (!measureActive) return;
    const onClick = (e: MouseEvent) => {
      const layer = measureLayerRef.current;
      if (layer) layer.style.pointerEvents = 'none';
      const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      if (layer) layer.style.pointerEvents = '';

      if (!target || isCaliperElement(target)) return;

      setLockedElement(prev => {
        if (prev === target) {
          toast('Element unlocked');
          return null;
        }
        toast('Element locked — hover another to measure distance');
        return target;
      });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [measureActive, toast]);

  // ── Window resize ──────────────────────────────────────
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ── Draw rulers ────────────────────────────────────────
  useEffect(() => {
    if (!rulersVisible) return;
    drawRulers();
  }, [rulersVisible, viewport]);

  function drawRulers() {
    const dpr = viewport.dpr;
    const vw = viewport.w;
    const vh = viewport.h;

    const hCanvas = rulerHRef.current;
    const vCanvas = rulerVRef.current;
    if (!hCanvas || !vCanvas) return;

    const hCtx = prepareRuler(hCanvas, vw, RULER_SIZE, dpr);
    for (let x = 0; x <= vw; x += 10) {
      if (x < RULER_SIZE) continue; // Corner shared with the vertical ruler
      const h = tickLength(x);
      hCtx.fillStyle = '#555';
      hCtx.fillRect(x, RULER_SIZE - h, 1, h);
      if (x % 100 === 0) {
        hCtx.fillStyle = '#888';
        hCtx.fillText(String(x), x + 3, 2);
      }
    }

    // The vertical ruler starts below the horizontal one, so shift drawing to viewport coordinates
    const vCtx = prepareRuler(vCanvas, RULER_SIZE, Math.max(vh - RULER_SIZE, 0), dpr);
    vCtx.translate(0, -RULER_SIZE);
    for (let y = RULER_SIZE; y <= vh; y += 10) {
      const w = tickLength(y);
      vCtx.fillStyle = '#555';
      vCtx.fillRect(RULER_SIZE - w, y, w, 1);
      if (y % 100 === 0) {
        vCtx.fillStyle = '#888';
        vCtx.save();
        vCtx.translate(2, y - 2);
        vCtx.rotate(-Math.PI / 2);
        vCtx.fillText(String(y), 0, 0);
        vCtx.restore();
      }
    }
  }

  // ── Guide handlers ─────────────────────────────────────
  const handleGuideLayerClick = useCallback((e: React.MouseEvent) => {
    if (!guidesActive) return;
    if ((e.target as HTMLElement).closest('.caliper-guide')) return;
    const type: 'h' | 'v' = e.shiftKey ? 'v' : 'h';
    const pos = type === 'h' ? e.clientY : e.clientX;
    const id = nextGuideId.current++;
    setGuides(prev => [...prev, { id, type, position: pos, name: '' }]);
  }, [guidesActive]);

  const handleGuideDrag = useCallback((guideId: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const guide = guidesRef.current.find(g => g.id === guideId);
    if (!guide) return;

    const onMove = (ev: MouseEvent) => {
      const newPos = guide.type === 'h' ? ev.clientY : ev.clientX;
      setGuides(prev => prev.map(g => g.id === guideId ? { ...g, position: newPos } : g));
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, []);

  const handleGuideDoubleClick = useCallback((guideId: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setGuides(prev => prev.filter(g => g.id !== guideId));
    toast('Guide removed');
  }, [toast]);

  const handleGuideContextMenu = useCallback((guideId: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const currentGuide = guidesRef.current.find((guide) => guide.id === guideId);
    renameCancelled.current = false;
    setRenamingGuideId(guideId);
    setRenameDraft(currentGuide?.name ?? '');
  }, []);

  const commitGuideRename = useCallback((guideId: number) => {
    const nextName = renameDraft.trim();
    setGuides((prev) => prev.map((guide) => guide.id === guideId ? { ...guide, name: nextName } : guide));
    setRenamingGuideId(null);
    setRenameDraft('');
  }, [renameDraft]);

  const cancelGuideRename = useCallback(() => {
    // Removing the focused input fires blur, which would otherwise commit the draft
    renameCancelled.current = true;
    setRenamingGuideId(null);
    setRenameDraft('');
  }, []);

  // ── Render ─────────────────────────────────────────────
  const gridRgb = hexToRgb(grid.color);

  // Tooltip position
  let tooltipStyle: React.CSSProperties = { display: 'none' };
  if (measureInfo) {
    let tx = measureInfo.mouseX + 14;
    let ty = measureInfo.mouseY + 14;
    if (tx + 220 > viewport.w) tx = measureInfo.mouseX - 220;
    if (ty + 100 > viewport.h) ty = measureInfo.mouseY - 100;
    tooltipStyle = { display: 'block', left: tx, top: ty };
  }

  const { rect: mRect, margin: mMar, padding: mPad } = measureInfo ?? { rect: null, margin: null, padding: null };

  return (
    <>
      {/* ── Column Grid ──────────────────────────────── */}
      <div
        id="caliper-grid-overlay"
        className={gridVisible ? 'caliper-visible' : ''}
      >
        <div
          id="caliper-grid-inner"
          style={{
            maxWidth: grid.maxWidth > 0 ? `${grid.maxWidth}px` : '100%',
            gap: `${grid.gutter}px`,
            padding: `0 ${grid.margin}px`,
          }}
        >
          {Array.from({ length: grid.columns }, (_, i) => (
            <div
              key={i}
              className="caliper-col"
              style={{
                background: `rgba(${gridRgb}, ${grid.opacity})`,
                borderLeft: `1px solid rgba(${gridRgb}, ${grid.opacity * 0.6})`,
                borderRight: `1px solid rgba(${gridRgb}, ${grid.opacity * 0.6})`,
              }}
            />
          ))}
        </div>
      </div>

      {/* ── Baseline Grid ────────────────────────────── */}
      <div
        id="caliper-baseline-overlay"
        className={baselineVisible ? 'caliper-visible' : ''}
        style={{
          backgroundImage: `repeating-linear-gradient(to bottom, rgba(${gridRgb}, 0.06) 0px, rgba(${gridRgb}, 0.06) 1px, transparent 1px, transparent ${baselineSize}px)`,
        }}
      />

      {/* ── Rulers ───────────────────────────────────── */}
      <canvas
        ref={rulerHRef}
        id="caliper-ruler-h"
        className={`caliper-ruler ${rulersVisible ? 'caliper-visible' : ''}`}
      />
      <canvas
        ref={rulerVRef}
        id="caliper-ruler-v"
        className={`caliper-ruler ${rulersVisible ? 'caliper-visible' : ''}`}
      />

      {/* ── Guides Layer ─────────────────────────────── */}
      <div
        id="caliper-guides-layer"
        className={guidesActive ? 'caliper-guide-mode' : ''}
        onClick={handleGuideLayerClick}
      >
        {guides.map(g => (
          <div
            key={g.id}
            className={`caliper-guide caliper-guide-${g.type}`}
            style={g.type === 'h'
              ? { top: `${g.position}px`, left: 0, background: guideColor }
              : { left: `${g.position}px`, top: 0, background: guideColor }
            }
            onMouseDown={(e) => handleGuideDrag(g.id, e)}
            onDoubleClick={(e) => handleGuideDoubleClick(g.id, e)}
            onContextMenu={(e) => handleGuideContextMenu(g.id, e)}
          >
            <div className="caliper-guide-label" style={{ color: guideColor }}>
              {renamingGuideId === g.id ? (
                <input
                  autoFocus
                  className="caliper-guide-input"
                  value={renameDraft}
                  onBlur={() => {
                    if (!renameCancelled.current) commitGuideRename(g.id);
                  }}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onContextMenu={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitGuideRename(g.id);
                    if (e.key === 'Escape') cancelGuideRename();
                  }}
                />
              ) : (
                g.name || `${Math.round(g.position)}px`
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ── Measure Layer ────────────────────────────── */}
      <div
        ref={measureLayerRef}
        id="caliper-measure-layer"
        className={measureActive ? 'caliper-measure-active' : ''}
      >
        {mRect && mMar && (
          <div
            id="caliper-measure-margin"
            style={{
              display: 'block',
              left: mRect.left - mMar.left,
              top: mRect.top - mMar.top,
              width: mRect.width + mMar.left + mMar.right,
              height: mRect.height + mMar.top + mMar.bottom,
            }}
          />
        )}
        {mRect && (
          <div
            id="caliper-measure-box"
            style={{
              display: 'block',
              left: mRect.left,
              top: mRect.top,
              width: mRect.width,
              height: mRect.height,
            }}
          />
        )}
        {mRect && mPad && (
          <div
            id="caliper-measure-padding"
            style={{
              display: 'block',
              left: mRect.left + mPad.left,
              top: mRect.top + mPad.top,
              width: mRect.width - mPad.left - mPad.right,
              height: mRect.height - mPad.top - mPad.bottom,
            }}
          />
        )}
        {measureInfo && (
          <div id="caliper-measure-tooltip" style={tooltipStyle}>
            {measureInfo.tag}<br />
            {Math.round(measureInfo.rect.width)} × {Math.round(measureInfo.rect.height)}
            {(measureInfo.padding.top || measureInfo.padding.right || measureInfo.padding.bottom || measureInfo.padding.left) ? (
              <><br />pad: {measureInfo.padding.top} {measureInfo.padding.right} {measureInfo.padding.bottom} {measureInfo.padding.left}</>
            ) : null}
            {(measureInfo.margin.top || measureInfo.margin.right || measureInfo.margin.bottom || measureInfo.margin.left) ? (
              <><br />mar: {measureInfo.margin.top} {measureInfo.margin.right} {measureInfo.margin.bottom} {measureInfo.margin.left}</>
            ) : null}
          </div>
        )}

        {/* Distance lines */}
        {distanceInfo?.hGap && (() => {
          const { x1, x2, y } = distanceInfo.hGap;
          const dist = Math.round(x2 - x1);
          return (
            <div className="caliper-dist-line caliper-dist-h" style={{ left: x1, top: y, width: dist }}>
              <span className="caliper-dist-label">{dist}px</span>
            </div>
          );
        })()}
        {distanceInfo?.vGap && (() => {
          const { y1, y2, x } = distanceInfo.vGap;
          const dist = Math.round(y2 - y1);
          return (
            <div className="caliper-dist-line caliper-dist-v" style={{ left: x, top: y1, height: dist }}>
              <span className="caliper-dist-label">{dist}px</span>
            </div>
          );
        })()}
      </div>

      {/* ── Viewport Info Bar ────────────────────────── */}
      <div
        id="caliper-viewport-bar"
        className={anyActive ? 'caliper-visible' : ''}
      >
        {viewport.w} × {viewport.h}  ·  {getBreakpoint(viewport.w)}  ·  {viewport.dpr}x
      </div>

      {/* ── Cursor Coordinates ───────────────────────── */}
      {cursorCoordsVisible && mainFeatureActive && (
        <div
          id="caliper-cursor-coords"
          className="caliper-visible"
          style={{
            // Flip to the other side of the cursor near the right and top edges
            ...(cursorPos.x + 100 > viewport.w
              ? { right: viewport.w - cursorPos.x + 16 }
              : { left: cursorPos.x + 16 }),
            top: cursorPos.y < 24 ? cursorPos.y + 16 : cursorPos.y - 24,
          }}
        >
          {cursorPos.x}, {cursorPos.y}
        </div>
      )}

      {/* ── Toast ────────────────────────────────────── */}
      <div
        id="caliper-toast"
        className={toastVisible ? 'caliper-toast-show' : ''}
      >
        {toastMsg}
      </div>
    </>
  );
}
