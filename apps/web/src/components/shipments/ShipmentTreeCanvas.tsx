"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Maximize2, Minus, Plus, Star, Users } from "lucide-react";
import {
  getDict,
  getShipmentBranch,
  SHIPMENT_BRANCHES,
  type SupportedLang,
} from "@robrun/shared";
import { ShipmentIcon } from "./ShipmentIcon";

export interface TreeShipmentNode {
  id: string;
  tier: number;
  rarity?: number;
  name_ru: string;
  name_en: string;
  category: string;
  unlock_cost_usd: number;
  buy_usd: number;
  years_required: number;
  prerequisites: string[];
  unlocks: string[];
  x: number;
  y: number;
  size?: string;
  fence_price_min_usd?: number;
  fence_price_max_usd?: number;
  stats?: Array<[string, string]>;
  icon?: string;
}

export type TreeFocusRequest =
  | { kind: "fit"; seq: number }
  | { kind: "branch"; category: string; seq: number }
  | { kind: "node"; nodeId: string; seq: number };

interface ShipmentTreeCanvasProps {
  nodes: TreeShipmentNode[];
  lang: SupportedLang;
  selectedId: string | null;
  selectedChainIds: Set<string>;
  myUnlockSet: Set<string>;
  targetSet: Set<string>;
  ownersByShipment: Map<string, string[]>;
  matchedIds: Set<string> | null;
  focusRequest: TreeFocusRequest | null;
  onSelectNode: (nodeId: string) => void;
}

interface PositionedNode {
  node: TreeShipmentNode;
  cx: number;
  cy: number;
}

const NODE_WIDTH = 176;
const NODE_HEIGHT = 114;
const SCALE_X = 1.75;
const SCALE_Y = 0.88;
const PAD_X = 240;
const PAD_Y = 200;
const MIN_SCALE = 0.18;
const MAX_SCALE = 2.5;

function clampScale(s: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

function formatYearsShort(years: number, isRu: boolean): string {
  if (!isRu) return `${years}y`;
  const mod100 = years % 100;
  const mod10 = years % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${years} л.`;
  if (mod10 === 1) return `${years} г.`;
  if (mod10 >= 2 && mod10 <= 4) return `${years} г.`;
  return `${years} л.`;
}

function formatUsdCompact(amount: number): string {
  if (amount >= 1_000_000) {
    const val = amount / 1_000_000;
    return `$${Number.isInteger(val) ? val : val.toFixed(1)}M`;
  }
  return `$${amount.toLocaleString("en-US")}`;
}

export function ShipmentTreeCanvas({
  nodes,
  lang,
  selectedId,
  selectedChainIds,
  myUnlockSet,
  targetSet,
  ownersByShipment,
  matchedIds,
  focusRequest,
  onSelectNode,
}: ShipmentTreeCanvasProps) {
  const isRu = lang === "ru";
  const dict = getDict(lang);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 0.45 });
  const [isDragging, setIsDragging] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);

  const transformRef = useRef(transform);
  transformRef.current = transform;

  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startTx: number;
    startTy: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedFitRef = useRef(false);

  const layout = useMemo(() => {
    if (nodes.length === 0) {
      return {
        width: 1200,
        height: 800,
        trunkY: 400,
        minRootCx: 100,
        maxRootCx: 1100,
        positioned: [] as PositionedNode[],
        byId: new Map<string, PositionedNode>(),
        branchStats: new Map<
          string,
          {
            minCx: number;
            maxCx: number;
            minCy: number;
            maxCy: number;
            total: number;
            mine: number;
          }
        >(),
      };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = 0;
    let maxY = 0;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }

    const width = (maxX - minX) * SCALE_X + PAD_X * 2;
    const height = (maxY - minY) * SCALE_Y + PAD_Y * 2;
    const trunkY = -minY * SCALE_Y + PAD_Y;

    const positioned: PositionedNode[] = [];
    const byId = new Map<string, PositionedNode>();
    const branchStats = new Map<
      string,
      {
        minCx: number;
        maxCx: number;
        minCy: number;
        maxCy: number;
        total: number;
        mine: number;
      }
    >();

    let minRootCx = Infinity;
    let maxRootCx = -Infinity;

    for (const node of nodes) {
      const cx = (node.x - minX) * SCALE_X + PAD_X;
      const cy = (node.y - minY) * SCALE_Y + PAD_Y;
      const item = { node, cx, cy };
      positioned.push(item);
      byId.set(node.id, item);

      if (node.prerequisites.length === 0) {
        if (cx < minRootCx) minRootCx = cx;
        if (cx > maxRootCx) maxRootCx = cx;
      }

      const prev = branchStats.get(node.category);
      const isMine = myUnlockSet.has(node.id) ? 1 : 0;
      if (!prev) {
        branchStats.set(node.category, {
          minCx: cx - NODE_WIDTH / 2,
          maxCx: cx + NODE_WIDTH / 2,
          minCy: cy - NODE_HEIGHT / 2,
          maxCy: cy + NODE_HEIGHT / 2,
          total: 1,
          mine: isMine,
        });
      } else {
        prev.minCx = Math.min(prev.minCx, cx - NODE_WIDTH / 2);
        prev.maxCx = Math.max(prev.maxCx, cx + NODE_WIDTH / 2);
        prev.minCy = Math.min(prev.minCy, cy - NODE_HEIGHT / 2);
        prev.maxCy = Math.max(prev.maxCy, cy + NODE_HEIGHT / 2);
        prev.total += 1;
        prev.mine += isMine;
      }
    }

    if (!Number.isFinite(minRootCx)) {
      minRootCx = PAD_X;
      maxRootCx = width - PAD_X;
    }

    return {
      width,
      height,
      trunkY,
      minRootCx,
      maxRootCx,
      positioned,
      byId,
      branchStats,
    };
  }, [nodes, myUnlockSet]);

  const animateTo = useCallback((next: { x: number; y: number; scale: number }, smooth = true) => {
    if (animTimerRef.current) {
      clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
    if (smooth) {
      setIsAnimating(true);
      animTimerRef.current = setTimeout(() => {
        setIsAnimating(false);
        animTimerRef.current = null;
      }, 280);
    } else {
      setIsAnimating(false);
    }
    setTransform(next);
  }, []);

  const fitBounds = useCallback(
    (
      bounds: { minX: number; maxX: number; minY: number; maxY: number },
      maxScaleCap = 1.05,
      smooth = true
    ) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const vw = vp.clientWidth;
      const vh = vp.clientHeight;
      if (vw <= 0 || vh <= 0) return;

      const bw = Math.max(1, bounds.maxX - bounds.minX);
      const bh = Math.max(1, bounds.maxY - bounds.minY);
      const padding = 48;
      const rawScale = Math.min((vw - padding * 2) / bw, (vh - padding * 2) / bh);
      const scale = clampScale(Math.min(maxScaleCap, rawScale));
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      animateTo(
        {
          scale,
          x: vw / 2 - cx * scale,
          y: vh / 2 - cy * scale,
        },
        smooth
      );
    },
    [animateTo]
  );

  const fitAll = useCallback(
    (smooth = true) => {
      fitBounds(
        { minX: 40, maxX: layout.width - 40, minY: 40, maxY: layout.height - 40 },
        0.95,
        smooth
      );
    },
    [fitBounds, layout.height, layout.width]
  );

  // Initial fit when nodes first arrive
  useEffect(() => {
    if (nodes.length > 0 && !initializedFitRef.current) {
      initializedFitRef.current = true;
      requestAnimationFrame(() => fitAll(false));
    }
  }, [nodes.length, fitAll]);

  // Respond to external focus requests (branch button, search result, prereq chip)
  useEffect(() => {
    if (!focusRequest || nodes.length === 0) return;
    if (focusRequest.kind === "fit") {
      fitAll(true);
      return;
    }
    if (focusRequest.kind === "branch") {
      const st = layout.branchStats.get(focusRequest.category);
      if (st) {
        fitBounds(
          {
            minX: st.minCx - 40,
            maxX: st.maxCx + 40,
            minY: st.minCy - 60,
            maxY: st.maxCy + 60,
          },
          0.95,
          true
        );
      }
      return;
    }
    if (focusRequest.kind === "node") {
      const target = layout.byId.get(focusRequest.nodeId);
      const vp = viewportRef.current;
      if (target && vp) {
        const nextScale = clampScale(Math.max(transformRef.current.scale, 0.88));
        animateTo(
          {
            scale: nextScale,
            x: vp.clientWidth / 2 - target.cx * nextScale,
            y: vp.clientHeight / 2 - target.cy * nextScale,
          },
          true
        );
      }
    }
  }, [focusRequest, nodes.length, layout, fitAll, fitBounds, animateTo]);

  // Wheel zoom toward cursor (non-passive so preventDefault works cleanly)
  const hasNodes = nodes.length > 0;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !hasNodes) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const cur = transformRef.current;
      const rawDelta =
        e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const factor = Math.min(1.35, Math.max(0.7, Math.exp(-rawDelta * 0.0018)));
      const nextScale = clampScale(cur.scale * factor);
      if (nextScale === cur.scale) return;

      const worldX = (px - cur.x) / cur.scale;
      const worldY = (py - cur.y) / cur.scale;
      setIsAnimating(false);
      setTransform({
        scale: nextScale,
        x: px - worldX * nextScale,
        y: py - worldY * nextScale,
      });
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [hasNodes]);

  const zoomBy = (factor: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const cx = vp.clientWidth / 2;
    const cy = vp.clientHeight / 2;
    const cur = transformRef.current;
    const nextScale = clampScale(cur.scale * factor);
    const worldX = (cx - cur.x) / cur.scale;
    const worldY = (cy - cur.y) / cur.scale;
    animateTo(
      {
        scale: nextScale,
        x: cx - worldX * nextScale,
        y: cy - worldY * nextScale,
      },
      true
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    // Do not start drag from toolbar buttons inside the viewport
    if (target.closest("[data-canvas-control='true']")) return;
    // Prevent native text selection / drag-select when panning from canvas background
    e.preventDefault();
    if (!target.closest("button")) {
      e.currentTarget.focus({ preventScroll: true });
    }
    setIsAnimating(false);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startTx: transformRef.current.x,
      startTy: transformRef.current.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragStateRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startClientX;
    const dy = e.clientY - d.startClientY;
    if (!d.moved && Math.hypot(dx, dy) > 5) {
      d.moved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
    if (d.moved) {
      setTransform({
        scale: transformRef.current.scale,
        x: d.startTx + dx,
        y: d.startTy + dy,
      });
    }
  };

  const endPointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragStateRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (d.moved) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 40);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 90;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      animateTo({ ...transformRef.current, x: transformRef.current.x + step }, true);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      animateTo({ ...transformRef.current, x: transformRef.current.x - step }, true);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      animateTo({ ...transformRef.current, y: transformRef.current.y + step }, true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      animateTo({ ...transformRef.current, y: transformRef.current.y - step }, true);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomBy(1.2);
    } else if (e.key === "-") {
      e.preventDefault();
      zoomBy(1 / 1.2);
    } else if (e.key === "0") {
      e.preventDefault();
      fitAll(true);
    }
  };

  // Precompute SVG edges (prerequisite -> node, plus central trunk feeders for root nodes)
  const edges = useMemo(() => {
    const list: Array<{
      key: string;
      d: string;
      stroke: string;
      strokeWidth: number;
      opacity: number;
      priority: number;
      dashed?: boolean;
    }> = [];

    for (const item of layout.positioned) {
      const { node, cx, cy } = item;
      const branch = getShipmentBranch(node.category);
      const branchAccent = branch?.accent ?? "#34acb2";

      if (node.prerequisites.length === 0) {
        const endY = node.y < 0 ? cy + NODE_HEIGHT / 2 : cy - NODE_HEIGHT / 2;
        const midY = (layout.trunkY + endY) / 2;
        const inChain = selectedChainIds.has(node.id);
        const isUnlocked = myUnlockSet.has(node.id);
        const isTarget = targetSet.has(node.id);
        list.push({
          key: `trunk-${node.id}`,
          d: `M ${cx} ${layout.trunkY} C ${cx} ${midY}, ${cx} ${midY}, ${cx} ${endY}`,
          stroke: inChain
            ? branchAccent
            : isTarget
              ? "#f59e0b"
              : isUnlocked
                ? "#22c55e"
                : "#334155",
          strokeWidth: inChain ? 3.2 : isUnlocked || isTarget ? 2.2 : 1.6,
          opacity: inChain ? 0.95 : isUnlocked || isTarget ? 0.8 : 0.55,
          priority: inChain ? 3 : isTarget ? 2 : isUnlocked ? 1 : 0,
          dashed: !inChain && !isUnlocked,
        });
        continue;
      }

      for (const prereqId of node.prerequisites) {
        const parent = layout.byId.get(prereqId);
        if (!parent) continue;

        let sx = parent.cx;
        let sy = parent.cy;
        let ex = cx;
        let ey = cy;
        let d = "";

        if (Math.abs(cy - parent.cy) >= 20) {
          const goingUp = cy < parent.cy;
          sy = goingUp ? parent.cy - NODE_HEIGHT / 2 : parent.cy + NODE_HEIGHT / 2;
          ey = goingUp ? cy + NODE_HEIGHT / 2 : cy - NODE_HEIGHT / 2;
          const midY = (sy + ey) / 2;
          d = `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`;
        } else {
          const goingRight = cx >= parent.cx;
          sx = goingRight ? parent.cx + NODE_WIDTH / 2 : parent.cx - NODE_WIDTH / 2;
          ex = goingRight ? cx - NODE_WIDTH / 2 : cx + NODE_WIDTH / 2;
          const midX = (sx + ex) / 2;
          d = `M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ey}, ${ex} ${ey}`;
        }

        const inSelectedChain =
          selectedChainIds.has(node.id) && selectedChainIds.has(parent.node.id);
        const isDirectSelected =
          selectedId === node.id || selectedId === parent.node.id;
        const bothUnlocked = myUnlockSet.has(node.id) && myUnlockSet.has(parent.node.id);
        const leadsToTarget = targetSet.has(node.id);

        let stroke = "#2b3850";
        let strokeWidth = 1.6;
        let opacity = 0.72;
        let priority = 0;

        if (inSelectedChain || isDirectSelected) {
          stroke = inSelectedChain ? branchAccent : "#38bdf8";
          strokeWidth = 3.2;
          opacity = 1;
          priority = 3;
        } else if (leadsToTarget) {
          stroke = "#f59e0b";
          strokeWidth = 2.2;
          opacity = 0.88;
          priority = 2;
        } else if (bothUnlocked) {
          stroke = "#22c55e";
          strokeWidth = 2.2;
          opacity = 0.85;
          priority = 1;
        }

        list.push({
          key: `${parent.node.id}->${node.id}`,
          d,
          stroke,
          strokeWidth,
          opacity,
          priority,
        });
      }
    }

    list.sort((a, b) => a.priority - b.priority);
    return list;
  }, [layout, selectedChainIds, selectedId, myUnlockSet, targetSet]);

  if (nodes.length === 0) {
    return (
      <div className="flex h-[540px] items-center justify-center rounded-xl border border-hq-border bg-hq-surface text-sm text-slate-400">
        {dict.common.loading}
      </div>
    );
  }

  return (
    <div
      ref={viewportRef}
      role="region"
      aria-label={isRu ? "Интерактивное дерево поставок Ленни" : "Interactive Lenny's Shipments tree"}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointerDrag}
      onPointerCancel={endPointerDrag}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={handleKeyDown}
      className={`relative h-[66vh] min-h-[520px] w-full select-none overflow-hidden rounded-xl border border-hq-border bg-[#080b10] focus:outline-none focus-visible:ring-2 focus-visible:ring-hq-amber ${
        isDragging ? "cursor-grabbing" : "cursor-grab"
      }`}
      style={{
        touchAction: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        backgroundImage:
          "radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.12) 1px, transparent 0)",
        backgroundSize: "28px 28px",
      }}
    >
      {/* Pan layer (1:1 translate3d without scale so Chromium never stretches cached raster) */}
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
          transition: isAnimating ? "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)" : "none",
        }}
      >
        {/* Zoomed world layer (native CSS zoom re-rasterizes text & 4K sprites sharply at any scale) */}
        <div
          className="relative origin-top-left"
          style={{
            width: layout.width,
            height: layout.height,
            zoom: transform.scale,
            transition: isAnimating ? "zoom 260ms cubic-bezier(0.22, 1, 0.36, 1)" : "none",
          }}
        >
        {/* SVG Edges + Central Trunk */}
        <svg
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
        >
          {/* Central horizontal spine at game y = 0 */}
          <line
            x1={layout.minRootCx - 80}
            y1={layout.trunkY}
            x2={layout.maxRootCx + 80}
            y2={layout.trunkY}
            stroke="#34acb2"
            strokeOpacity={0.35}
            strokeWidth={4}
            strokeLinecap="round"
          />
          <line
            x1={layout.minRootCx - 80}
            y1={layout.trunkY}
            x2={layout.maxRootCx + 80}
            y2={layout.trunkY}
            stroke="#f59e0b"
            strokeOpacity={0.4}
            strokeWidth={1.5}
            strokeDasharray="10 8"
          />

          {edges.map((edge) => (
            <path
              key={edge.key}
              d={edge.d}
              fill="none"
              stroke={edge.stroke}
              strokeWidth={edge.strokeWidth}
              strokeOpacity={edge.opacity}
              strokeDasharray={edge.dashed ? "6 5" : undefined}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {/* Central Trunk Title Pill */}
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-hq-amber/50 bg-hq-surface/95 px-5 py-1.5 text-xs font-bold uppercase tracking-widest text-hq-amber shadow-lg"
          style={{
            left: (layout.minRootCx + layout.maxRootCx) / 2,
            top: layout.trunkY,
          }}
        >
          {dict.shipments.rootTrunkLabel} · {nodes.length}
        </div>

        {/* Clickable Branch Headers along the trunk corridor */}
        {SHIPMENT_BRANCHES.map((branch) => {
          const st = layout.branchStats.get(branch.id);
          if (!st) return null;
          const centerX = (st.minCx + st.maxCx) / 2;
          const labelY =
            branch.position === "top" ? layout.trunkY - 96 : layout.trunkY + 96;
          return (
            <button
              key={branch.id}
              type="button"
              onClick={() => {
                if (suppressClickRef.current) return;
                fitBounds(
                  {
                    minX: st.minCx - 40,
                    maxX: st.maxCx + 40,
                    minY: st.minCy - 60,
                    maxY: st.maxCy + 60,
                  },
                  0.95,
                  true
                );
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border bg-hq-surface/90 px-3.5 py-1 text-xs font-semibold text-white shadow transition hover:brightness-125"
              style={{
                left: centerX,
                top: labelY,
                borderColor: `${branch.accent}88`,
              }}
            >
              <span
                className="mr-1.5 inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: branch.accent }}
              />
              {isRu ? branch.name_ru : branch.name_en} · {st.mine}/{st.total}
            </button>
          );
        })}

        {/* Shipment Nodes */}
        {layout.positioned.map(({ node, cx, cy }) => {
          const branch = getShipmentBranch(node.category);
          const accent = branch?.accent ?? "#34acb2";
          const isSelected = selectedId === node.id;
          const isInChain = selectedChainIds.has(node.id);
          const isMine = myUnlockSet.has(node.id);
          const isTarget = targetSet.has(node.id);
          const owners = ownersByShipment.get(node.id) ?? [];
          const isDimmed = matchedIds !== null && !matchedIds.has(node.id) && !isSelected;

          let borderColor = "#253044";
          if (isSelected) borderColor = "#38bdf8";
          else if (isInChain) borderColor = accent;
          else if (isTarget) borderColor = "#f59e0b";
          else if (isMine) borderColor = "#22c55e";

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => {
                if (suppressClickRef.current) return;
                onSelectNode(node.id);
              }}
              className={`group absolute flex flex-col justify-between rounded-xl border p-2.5 text-left transition-opacity ${
                isMine
                  ? "bg-[#11221b]/95"
                  : isTarget
                    ? "bg-[#221b10]/95"
                    : "bg-hq-card/95"
              } ${isDimmed ? "opacity-25" : "opacity-100 hover:brightness-110"}`}
              style={{
                left: cx - NODE_WIDTH / 2,
                top: cy - NODE_HEIGHT / 2,
                width: NODE_WIDTH,
                height: NODE_HEIGHT,
                borderColor,
                borderWidth: isSelected || isInChain ? 2 : 1,
                boxShadow: isSelected
                  ? `0 0 0 3px rgba(56, 189, 248, 0.28), 0 10px 24px rgba(0,0,0,0.45)`
                  : isTarget
                    ? `0 0 14px rgba(245, 158, 11, 0.18)`
                    : "0 4px 12px rgba(0, 0, 0, 0.35)",
              }}
            >
              {/* Top row: tier / years + status badges */}
              <div className="flex w-full items-center justify-between gap-1 text-[10px]">
                <div className="flex items-center gap-1">
                  <span
                    className="rounded px-1.5 py-0.5 font-bold uppercase"
                    style={{
                      backgroundColor: `${accent}20`,
                      color: accent,
                    }}
                  >
                    T{node.tier}
                  </span>
                  {node.years_required > 0 && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-semibold text-slate-300">
                      {formatYearsShort(node.years_required, isRu)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {owners.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-800/90 px-1.5 py-0.5 font-semibold text-slate-300">
                      <Users className="h-2.5 w-2.5" aria-hidden="true" />
                      {owners.length}
                    </span>
                  )}
                  {isTarget && (
                    <Star
                      className="h-3.5 w-3.5 text-hq-amber"
                      fill="currentColor"
                      aria-hidden="true"
                    />
                  )}
                  {isMine && (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-hq-green text-black">
                      <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
                    </span>
                  )}
                </div>
              </div>

              {/* Middle: icon + name */}
              <div className="flex items-center gap-2">
                <ShipmentIcon
                  icon={node.icon}
                  category={node.category}
                  alt={isRu ? node.name_ru : node.name_en}
                  width={54}
                  height={46}
                />
                <div className="min-w-0 flex-1 text-xs font-semibold leading-tight text-white line-clamp-2">
                  {isRu ? node.name_ru : node.name_en}
                </div>
              </div>

              {/* Bottom: unlock cost */}
              <div className="flex w-full items-center justify-between text-[11px]">
                <span className="font-mono font-semibold text-hq-green">
                  {formatUsdCompact(node.unlock_cost_usd)}
                </span>
                {node.buy_usd > 0 && (
                  <span className="font-mono text-[10px] text-slate-400">
                    {isRu ? "купить" : "buy"} {formatUsdCompact(node.buy_usd)}
                  </span>
                )}
              </div>
            </button>
          );
        })}
        </div>
      </div>

      {/* Floating Zoom & Fit Controls */}
      <div
        data-canvas-control="true"
        className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-xl border border-hq-border bg-hq-surface/95 p-1.5 shadow-xl backdrop-blur"
      >
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.22)}
          aria-label={dict.shipments.zoomOut}
          title={dict.shipments.zoomOut}
          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-hq-border bg-hq-card text-slate-200 hover:border-hq-amber/60 hover:text-white [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="min-w-[44px] text-center font-mono text-xs text-slate-300">
          {Math.round(transform.scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomBy(1.22)}
          aria-label={dict.shipments.zoomIn}
          title={dict.shipments.zoomIn}
          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-hq-border bg-hq-card text-slate-200 hover:border-hq-amber/60 hover:text-white [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => fitAll(true)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hq-border bg-hq-card px-2.5 text-xs font-semibold text-slate-200 hover:border-hq-amber/60 hover:text-white [@media(pointer:coarse)]:min-h-[44px]"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          {dict.shipments.fitAll}
        </button>
      </div>

      {/* Legend */}
      <div
        data-canvas-control="true"
        className="pointer-events-none absolute left-3 top-3 z-10 hidden flex-wrap items-center gap-3 rounded-lg border border-hq-border/80 bg-hq-surface/85 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur sm:flex"
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-hq-green" />
          {dict.shipments.unmarkUnlocked}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-hq-amber" />
          {dict.shipments.clanTarget}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
          {isRu ? "Выбранная цепочка" : "Selected chain"}
        </span>
      </div>
    </div>
  );
}
