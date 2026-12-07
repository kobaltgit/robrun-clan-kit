"use client";

import "leaflet/dist/leaflet.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Home,
  Layers,
  MapPin,
  Maximize2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  canApproveMarkers,
  canManageTerritory,
  getDict,
  resolveSettlementBuildingIcon,
  type ClanRank,
  type SupportedLang,
} from "@robrun/shared";
import { GameIcon } from "@/components/ui/GameIcon";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import type { MapPointNode, SettlementLayoutSpec } from "@/lib/gameData";
import {
  type ClanMarkerRow,
  escapeHtml,
  getLootyPoiColor,
  getMapSpaceSpec,
  getSpecialHexShortBadge,
  getSubmapPointStyle,
  type HexOwnershipRow,
  type MapId,
  MARKER_COLORS,
  type SettlementHexNode,
  toLatLng,
} from "./maps/mapHelpers";

export function MapsClient({
  lang,
  rank,
  userId,
}: {
  lang: SupportedLang;
  rank: ClanRank;
  userId: number;
}) {
  const isRu = lang === "ru";
  const dict = getDict(lang);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletInstanceRef = useRef<import("leaflet").Map | null>(null);
  const leafletModRef = useRef<typeof import("leaflet") | null>(null);
  const dynamicLayerRef = useRef<import("leaflet").LayerGroup | null>(null);
  const hexLabelLayerRef = useRef<import("leaflet").LayerGroup | null>(null);
  const clanLayerRef = useRef<import("leaflet").LayerGroup | null>(null);
  const hexPathsRef = useRef<Map<string, { path: SVGPathElement; hex: SettlementHexNode }>>(new Map());
  const regionOutlinesRef = useRef<Map<string, SVGPathElement>>(new Map());
  const isDraggingRef = useRef(false);
  const spaceRef = useRef<ReturnType<typeof getMapSpaceSpec> | null>(null);
  const prevDistrictRef = useRef<string>("all");
  const openingZoomRef = useRef<number>(2);
  const [mapReadyTick, setMapReadyTick] = useState(0);

  const [activeMap, setActiveMap] = useState<MapId>("looty_bay");
  const [lootyMode, setLootyMode] = useState<"svg" | "satellite">("svg");
  const [searchQuery, setSearchQuery] = useState("");

  // Looty Bay toggles
  const [showHeists, setShowHeists] = useState(true);
  const [showBusinesses, setShowBusinesses] = useState(true);
  const [showServices, setShowServices] = useState(true);
  const [showShops, setShowShops] = useState(false);
  const [showLootPois, setShowLootPois] = useState(false);

  // Settlements toggles
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>("all");
  const [settlementSubView, setSettlementSubView] = useState<"world" | "layout">("world");
  const [activeLayoutId, setActiveLayoutId] = useState<string>("standard");
  const [selectedPlotNum, setSelectedPlotNum] = useState<number | null>(null);
  const [hexNoteDraft, setHexNoteDraft] = useState<string>("");
  const [hexTaxDraft, setHexTaxDraft] = useState<number>(5);

  const [markers, setMarkers] = useState<ClanMarkerRow[]>([]);
  const [baseData, setBaseData] = useState<Record<string, unknown> | null>(null);
  const [ownership, setOwnership] = useState<HexOwnershipRow[]>([]);
  const [selectedHex, setSelectedHex] = useState<SettlementHexNode | null>(null);

  const [draftCoord, setDraftCoord] = useState<{ x: number; y: number } | null>(null);
  const [mTitle, setMTitle] = useState("");
  const [mCategory, setMCategory] = useState<string>("enemy_base");
  const [mDesc, setMDesc] = useState("");
  const [mPersist, setMPersist] = useState<"seasonal" | "permanent">("seasonal");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settlementsLayouts = useMemo(
    () => ((baseData?.settlementLayouts as SettlementLayoutSpec[] | undefined) ?? []),
    [baseData]
  );

  const currentLayout = useMemo(
    () => settlementsLayouts.find((l) => l.id === activeLayoutId) ?? settlementsLayouts[0] ?? null,
    [settlementsLayouts, activeLayoutId]
  );

  const settlementRegions = useMemo(
    () =>
      ((baseData?.regions as Array<{ id: string; title: string; path: string; outline?: string }> | undefined) ?? []),
    [baseData]
  );

  const loadMapData = useCallback(async (mapId: MapId) => {
    const [mRes, sRes] = await Promise.all([
      fetch(`/api/maps/markers?mapId=${mapId}`),
      mapId === "settlements" ? fetch("/api/maps/settlements") : Promise.resolve(null),
    ]);
    if (mRes.ok) {
      const mData = await mRes.json();
      setMarkers(mData.markers || []);
      setBaseData(mData.baseData || null);
    }
    if (sRes && sRes.ok) {
      const sData = await sRes.json();
      setOwnership(sData.ownership || []);
    } else if (!sRes) {
      setOwnership([]);
    }
  }, []);

  const reloadDynamicData = useCallback(async (mapId: MapId) => {
    const [mRes, sRes] = await Promise.all([
      fetch(`/api/maps/markers?mapId=${mapId}`),
      mapId === "settlements" ? fetch("/api/maps/settlements") : Promise.resolve(null),
    ]);
    if (mRes.ok) {
      const mData = await mRes.json();
      setMarkers(mData.markers || []);
    }
    if (sRes && sRes.ok) {
      const sData = await sRes.json();
      setOwnership(sData.ownership || []);
    }
  }, []);

  const refreshActiveLayers = useCallback(() => reloadDynamicData(activeMap), [reloadDynamicData, activeMap]);
  useRealtimeRefresh(["maps", "season"], refreshActiveLayers);

  useEffect(() => {
    setBaseData(null);
    setSelectedHex(null);
    setDraftCoord(null);
    setSearchQuery("");
    setSelectedDistrictId("all");
    setSettlementSubView("world");
    setSelectedPlotNum(null);
    void loadMapData(activeMap);
  }, [activeMap, loadMapData]);

  useEffect(() => {
    if (!selectedHex) return;
    const own = ownership.find((o) => o.hexId === selectedHex.id);
    setHexNoteDraft(own?.notes ?? "");
    setHexTaxDraft(own?.taxRatePct ?? 5);
  }, [selectedHex, ownership]);

  // 1. Mount base Leaflet map + static layers (rebuilt ONLY on map/mode/layout/baseData change)
  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      if (!mapRef.current || !baseData) return;
      const L = (await import("leaflet")).default;
      if (cancelled) return;
      leafletModRef.current = L;

      if (leafletInstanceRef.current) {
        leafletInstanceRef.current.remove();
        leafletInstanceRef.current = null;
      }
      hexPathsRef.current.clear();
      regionOutlinesRef.current.clear();

      const space = getMapSpaceSpec(
        activeMap,
        lootyMode,
        baseData,
        settlementSubView,
        currentLayout?.width,
        currentLayout?.height
      );
      spaceRef.current = space;
      mapRef.current.style.backgroundColor = space.background;

      const map = L.map(mapRef.current, {
        crs: L.CRS.Simple,
        minZoom: -1,
        maxZoom: 5,
        zoomSnap: 0.25,
        preferCanvas: true,
        maxBounds: space.bounds,
        attributionControl: false,
      });
      leafletInstanceRef.current = map;

      map.on("dragstart", () => {
        isDraggingRef.current = true;
      });
      map.on("dragend", () => {
        setTimeout(() => {
          isDraggingRef.current = false;
        }, 60);
      });

      const defBounds =
        (activeMap === "settlements" && settlementSubView === "world") ||
        activeMap === "sales_center" ||
        activeMap === "lennys_motel" ||
        activeMap === "prison"
          ? (baseData?.defaultBounds as { x: number; y: number; width: number; height: number } | undefined)
          : undefined;

      if (defBounds) {
        map.fitBounds([
          toLatLng(defBounds.x, defBounds.y + defBounds.height, space.divisor),
          toLatLng(defBounds.x + defBounds.width, defBounds.y, space.divisor),
        ]);
      } else {
        map.fitBounds(space.bounds);
      }
      openingZoomRef.current = map.getZoom();

      if (activeMap === "looty_bay") {
        if (lootyMode === "svg") {
          L.imageOverlay("/maps/looty-bay-game.svg", space.bounds).addTo(map);
        } else {
          L.tileLayer("/tiles/looty-bay-satellite/{z}/{x}/{y}.webp", {
            tileSize: 256,
            minZoom: 0,
            maxNativeZoom: 4,
            maxZoom: 5,
            bounds: space.bounds,
            noWrap: true,
          }).addTo(map);
        }
      } else if (activeMap === "settlements" && settlementSubView === "layout" && currentLayout) {
        L.imageOverlay(currentLayout.image, space.bounds).addTo(map);
      } else if (activeMap === "settlements") {
        L.tileLayer("/tiles/settlements/{z}/{x}/{y}.webp", {
          tileSize: 256,
          minZoom: 0,
          maxNativeZoom: 4,
          maxZoom: 5,
          bounds: space.bounds,
          noWrap: true,
        }).addTo(map);

        const regionsList =
          (baseData?.regions as Array<{ id: string; title: string; path: string; outline?: string }> | undefined) || [];
        const hexesList = (baseData?.hexes as SettlementHexNode[] | undefined) || [];
        if (hexesList.length > 0) {
          const svgNS = "http://www.w3.org/2000/svg";
          const svgEl = document.createElementNS(svgNS, "svg");
          svgEl.setAttribute("viewBox", `0 0 ${space.width} ${space.height}`);

          for (const hx of hexesList) {
            const p = document.createElementNS(svgNS, "path");
            p.setAttribute("d", hx.path);
            p.style.cursor = "pointer";
            p.addEventListener("click", (ev) => {
              ev.stopPropagation();
              ev.preventDefault();
              if (isDraggingRef.current) return;
              setSelectedHex(hx);
            });
            svgEl.appendChild(p);
            hexPathsRef.current.set(hx.id, { path: p, hex: hx });
          }

          for (const reg of regionsList) {
            if (!reg.outline) continue;
            const op = document.createElementNS(svgNS, "path");
            op.setAttribute("d", reg.outline);
            op.setAttribute("fill", "none");
            op.style.pointerEvents = "none";
            svgEl.appendChild(op);
            regionOutlinesRef.current.set(reg.id, op);
          }

          L.svgOverlay(svgEl, space.bounds, { interactive: true }).addTo(map);
        }
      } else {
        const svgUrl =
          activeMap === "sales_center"
            ? "/maps/sales-center.svg"
            : activeMap === "lennys_motel"
              ? "/maps/lennys-motel.svg"
              : "/maps/prison.svg";
        L.imageOverlay(svgUrl, space.bounds).addTo(map);
      }

      dynamicLayerRef.current = L.layerGroup().addTo(map);
      hexLabelLayerRef.current = L.layerGroup().addTo(map);
      clanLayerRef.current = L.layerGroup().addTo(map);

      map.on("click", (e: import("leaflet").LeafletMouseEvent) => {
        if (isDraggingRef.current) return;
        if (activeMap === "settlements" && settlementSubView === "layout") return;
        const x = Math.max(0, Math.min(space.width, Math.round(e.latlng.lng * space.divisor)));
        const y = Math.max(0, Math.min(space.height, Math.round(-e.latlng.lat * space.divisor)));
        setDraftCoord({ x, y });
      });

      setMapReadyTick((n) => n + 1);
    }

    mountMap();
    return () => {
      cancelled = true;
      dynamicLayerRef.current = null;
      hexLabelLayerRef.current = null;
      clanLayerRef.current = null;
      hexPathsRef.current.clear();
      regionOutlinesRef.current.clear();
      if (leafletInstanceRef.current) {
        leafletInstanceRef.current.remove();
        leafletInstanceRef.current = null;
      }
    };
  }, [activeMap, lootyMode, settlementSubView, currentLayout, baseData]);

  // 2. Smoothly fit camera when user switches District on Settlements (without remounting map)
  useEffect(() => {
    const map = leafletInstanceRef.current;
    const space = spaceRef.current;
    if (!map || !space || !baseData) return;
    if (activeMap !== "settlements" || settlementSubView !== "world") {
      prevDistrictRef.current = selectedDistrictId;
      return;
    }
    if (prevDistrictRef.current === selectedDistrictId) return;
    prevDistrictRef.current = selectedDistrictId;

    if (selectedDistrictId !== "all") {
      const hexesList = (baseData?.hexes as SettlementHexNode[] | undefined) || [];
      const distHexes = hexesList.filter((h) => h.district_id === selectedDistrictId);
      if (distHexes.length > 0) {
        const xs = distHexes.map((h) => h.x);
        const ys = distHexes.map((h) => h.y);
        const pad = 45;
        map.fitBounds([
          toLatLng(Math.min(...xs) - pad, Math.max(...ys) + pad, space.divisor),
          toLatLng(Math.max(...xs) + pad, Math.min(...ys) - pad, space.divisor),
        ]);
      }
    } else {
      const defBounds = baseData?.defaultBounds as { x: number; y: number; width: number; height: number } | undefined;
      if (defBounds) {
        map.fitBounds([
          toLatLng(defBounds.x, defBounds.y + defBounds.height, space.divisor),
          toLatLng(defBounds.x + defBounds.width, defBounds.y, space.divisor),
        ]);
      } else {
        map.fitBounds(space.bounds);
      }
      openingZoomRef.current = map.getZoom();
    }
  }, [activeMap, settlementSubView, selectedDistrictId, baseData, mapReadyTick]);

  // 3. Update hex & region border styles in-place (zero zoom reset when clicking hexes or saving ownership)
  useEffect(() => {
    if (activeMap !== "settlements" || settlementSubView !== "world") return;
    const q = searchQuery.trim().toLowerCase();
    const ownMap = new Map(ownership.map((o) => [o.hexId, o]));

    for (const { path: p, hex: hx } of hexPathsRef.current.values()) {
      const inDistrict = selectedDistrictId === "all" || hx.district_id === selectedDistrictId;
      const matchesSearch =
        !q ||
        (hx.label || "").toLowerCase().includes(q) ||
        (hx.title_ru || "").toLowerCase().includes(q) ||
        (hx.title_en || "").toLowerCase().includes(q) ||
        hx.id.toLowerCase().includes(q);

      const st = ownMap.get(hx.id);
      const isSelected = selectedHex?.id === hx.id;

      let fill = inDistrict ? "rgba(248, 250, 252, 0.14)" : "rgba(15, 23, 42, 0.18)";
      let stroke = inDistrict ? "rgba(255, 255, 255, 0.58)" : "rgba(148, 163, 184, 0.22)";

      if (st?.ownerType === "clan") {
        fill = "rgba(34, 197, 94, 0.52)";
        stroke = "#4ade80";
      } else if (st?.ownerType === "enemy") {
        fill = "rgba(239, 68, 68, 0.52)";
        stroke = "#f87171";
      } else if (st?.ownerType === "ally") {
        fill = "rgba(52, 172, 178, 0.52)";
        stroke = "#5eead4";
      } else if (st?.ownerType === "target") {
        fill = "rgba(245, 158, 11, 0.52)";
        stroke = "#fbbf24";
      } else if (hx.type !== "Поселения" && hx.type !== "Settlements") {
        const sp = getSpecialHexShortBadge(hx, isRu);
        fill = `${sp.color}55`;
        stroke = sp.color;
      }

      if (q && matchesSearch) {
        fill = "rgba(250, 204, 21, 0.55)";
        stroke = "#fde047";
      }

      p.setAttribute("fill", fill);
      p.setAttribute("stroke", isSelected ? "#ffffff" : stroke);
      p.setAttribute("stroke-width", isSelected ? "2.8" : inDistrict ? "1.35" : "0.8");
    }

    for (const [regId, op] of regionOutlinesRef.current.entries()) {
      op.setAttribute("stroke", selectedDistrictId === regId ? "#fde047" : "rgba(250, 204, 21, 0.8)");
      op.setAttribute("stroke-width", selectedDistrictId === regId ? "3.4" : "2.1");
    }
  }, [activeMap, settlementSubView, selectedHex, ownership, selectedDistrictId, searchQuery, isRu, baseData, mapReadyTick]);

  // 4. Update dynamic POIs / district labels / submap markers without resetting zoom
  useEffect(() => {
    const map = leafletInstanceRef.current;
    const L = leafletModRef.current;
    const layer = dynamicLayerRef.current;
    const hexLabelLayer = hexLabelLayerRef.current;
    const space = spaceRef.current;
    if (!map || !L || !layer || !hexLabelLayer || !space || !baseData) return;

    layer.clearLayers();
    hexLabelLayer.clearLayers();
    const q = searchQuery.trim().toLowerCase();

    if (activeMap === "looty_bay") {
      const districts =
        (baseData?.districts as Array<{ name_ru?: string; name_en?: string; name?: string; px?: number; py?: number }> | undefined) || [];
      for (const d of districts) {
        if (typeof d.px !== "number" || typeof d.py !== "number") continue;
        const label = isRu ? d.name_ru || d.name || "" : d.name_en || d.name || "";
        if (!label) continue;
        L.marker(toLatLng(d.px, d.py, space.divisor), {
          interactive: false,
          icon: L.divIcon({
            className: "",
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            html: `<div style="display:inline-block;transform:translate(-50%,-50%);white-space:nowrap;padding:2px 8px;border-radius:4px;background:rgba(11,14,20,0.82);border:1px solid rgba(255,255,255,0.22);color:#f8fafc;font-weight:800;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(label)}</div>`,
          }),
        }).addTo(layer);
      }

      if (showHeists && Array.isArray(baseData?.heists)) {
        for (const h of baseData.heists as Array<{
          name_ru: string;
          name_en: string;
          type: string;
          x: number;
          y: number;
          required_tools?: Array<{
            name_ru: string;
            name_en: string;
            qty: number;
            optional?: boolean;
            purpose_ru?: string;
            purpose_en?: string;
          }>;
        }>) {
          if (!h.x || !h.y) continue;
          const title = isRu ? h.name_ru : h.name_en;
          if (q && !title.toLowerCase().includes(q) && !h.type.toLowerCase().includes(q)) continue;
          const toolsStr = (h.required_tools || [])
            .map((t) => {
              const name = `${isRu ? t.name_ru : t.name_en} x${t.qty}`;
              const purpose = isRu ? t.purpose_ru : t.purpose_en;
              if (t.optional) return `${name} (${isRu ? "опц." : "opt."}${purpose ? ` · ${purpose}` : ""})`;
              return purpose ? `${name} (${purpose})` : name;
            })
            .join(", ");
          L.circleMarker(toLatLng(h.x, h.y, space.divisor), {
            radius: 7,
            color: "#ffffff",
            weight: 1.5,
            fillColor: "#f59e0b",
            fillOpacity: 0.92,
          })
            .bindPopup(
              `<div style="min-width:160px"><b>${escapeHtml(title)}</b><br/><span style="color:#d97706">${isRu ? "Ограбление" : "Heist"} · ${escapeHtml(h.type)}</span>${toolsStr ? `<br/><small>${escapeHtml(toolsStr)}</small>` : ""}</div>`
            )
            .addTo(layer);
        }
      }

      if (showBusinesses && Array.isArray(baseData?.businesses)) {
        for (const b of baseData.businesses as Array<{
          name_ru: string;
          name_en: string;
          format: string;
          min_bet_usd: number;
          hourly_income_usd: number;
          x: number | null;
          y: number | null;
        }>) {
          if (!b.x || !b.y) continue;
          const title = isRu ? b.name_ru : b.name_en;
          if (q && !title.toLowerCase().includes(q) && !b.format.toLowerCase().includes(q)) continue;
          L.circleMarker(toLatLng(b.x, b.y, space.divisor), {
            radius: 6.5,
            color: "#0f172a",
            weight: 2,
            fillColor: "#34acb2",
            fillOpacity: 0.95,
          })
            .bindPopup(
              `<b>${escapeHtml(title)}</b><br/>${isRu ? "Бизвар" : "Bizwar"} <b>${escapeHtml(b.format)}</b> · Min Bet $${b.min_bet_usd.toLocaleString()}<br/><small>+$${(b.hourly_income_usd || 0).toLocaleString()}/h</small>`
            )
            .addTo(layer);
        }
      }

      if (Array.isArray(baseData?.points)) {
        for (const pt of baseData.points as MapPointNode[]) {
          const grp = pt.group || "services";
          const isService = grp === "sell" || grp === "services";
          const isShopOrHouse = grp === "shops" || grp === "other";
          const isLoot = grp === "loot";

          if (isService && !showServices && !q) continue;
          if (isShopOrHouse && !showShops && !q) continue;
          if (isLoot && !showLootPois && !q) continue;
          if (grp === "heists" && !showServices && !showLootPois && !q) continue;

          const name = isRu ? pt.name_ru : pt.name_en;
          const desc = isRu ? pt.description_ru : pt.description_en;
          if (
            q &&
            !name.toLowerCase().includes(q) &&
            !(pt.building_ru || "").toLowerCase().includes(q) &&
            !pt.kind.toLowerCase().includes(q)
          ) {
            continue;
          }

          const color = getLootyPoiColor(grp, pt.kind);
          L.circleMarker(toLatLng(pt.x, pt.y, space.divisor), {
            radius: isLoot ? 3.5 : 5.5,
            color: isLoot ? color : "#0f172a",
            weight: isLoot ? 1 : 1.5,
            fillColor: color,
            fillOpacity: isLoot ? 0.78 : 0.92,
          })
            .bindPopup(
              `<b>${escapeHtml(name)}</b>${pt.building_ru ? `<br/><small>${escapeHtml(pt.building_ru)}</small>` : ""}${desc ? `<br/><small>${escapeHtml(desc)}</small>` : ""}`
            )
            .addTo(layer);
        }
      }
      return;
    }

    if (activeMap === "settlements" && settlementSubView === "layout" && currentLayout) {
      for (const d of currentLayout.districts) {
        const label = isRu ? d.title_ru : d.title_en;
        if (!label) continue;
        L.marker(toLatLng(d.x, d.y, space.divisor), {
          interactive: false,
          icon: L.divIcon({
            className: "",
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            html: `<div style="display:inline-block;transform:translate(-50%,-50%);white-space:nowrap;padding:2px 8px;border-radius:4px;background:rgba(15,23,42,0.85);border:1px solid rgba(255,255,255,0.2);color:#e2e8f0;font-weight:700;font-size:10px;text-transform:uppercase;">${escapeHtml(label)}</div>`,
          }),
        }).addTo(layer);
      }

      for (const pt of currentLayout.points) {
        const name = isRu ? pt.name_ru : pt.name_en;
        if (q && !name.toLowerCase().includes(q)) continue;
        const style = getSubmapPointStyle(isRu ? pt.type_ru || pt.type : pt.type_en || pt.type);
        const plotNum = pt.plot_number;
        const badgeText = plotNum
          ? String(plotNum)
          : isRu && pt.badge_ru
            ? pt.badge_ru
            : pt.badge_en || style.shortTag;

        const m = L.marker(toLatLng(pt.x, pt.y, space.divisor), {
          icon: L.divIcon({
            className: "",
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            html: `<div data-plot-badge="${plotNum ?? ""}" data-default-fill="${style.fill}" data-default-text="${style.text}" style="display:inline-flex;transform:translate(-50%,-50%);min-width:22px;height:22px;padding:0 5px;border-radius:9999px;background:${style.fill};color:${style.text};border:2px solid #facc15;align-items:center;justify-content:center;font-weight:800;font-size:10px;box-shadow:0 2px 6px rgba(0,0,0,0.45);cursor:pointer;">${escapeHtml(badgeText)}</div>`,
          }),
        }).addTo(layer);

        m.bindPopup(
          `<b>${escapeHtml(name)}</b>${pt.description_ru ? `<br/><small>${escapeHtml(isRu ? pt.description_ru : pt.description_en || "")}</small>` : ""}`
        );
        if (plotNum) {
          m.on("click", () => setSelectedPlotNum(plotNum));
        }
      }
      return;
    }

    if (activeMap === "settlements") {
      const hexesList = (baseData?.hexes as SettlementHexNode[] | undefined) || [];
      const renderHexLabels = () => {
        if (!hexLabelLayerRef.current || !leafletInstanceRef.current) return;
        hexLabelLayerRef.current.clearLayers();
        const isZoomedIn = leafletInstanceRef.current.getZoom() >= openingZoomRef.current + 0.75;
        const showNumbers = selectedDistrictId !== "all" || isZoomedIn;
        const showSpecials = selectedDistrictId !== "all" || isZoomedIn || Boolean(q);
        for (const hx of hexesList) {
          if (selectedDistrictId !== "all" && hx.district_id !== selectedDistrictId) continue;
          const isSettlement = hx.type === "Поселения" || hx.type === "Settlements";
          const isDistrictHq =
            hx.type === "District headquarters" ||
            (hx.title_en || "").toLowerCase().includes("headquarters");

          if (isSettlement && !showNumbers && !q) continue;
          if (!isSettlement && !showSpecials) continue;
          // At overview ("all" districts), the District pill sits on the HQ hex center — avoid overlapping it
          if (isDistrictHq && selectedDistrictId === "all" && !q) continue;

          if (q) {
            const hit =
              (hx.label || "").toLowerCase().includes(q) ||
              (hx.title_ru || "").toLowerCase().includes(q) ||
              (hx.title_en || "").toLowerCase().includes(q);
            if (!hit && !showNumbers) continue;
          }

          if (!isSettlement) {
            const sp = getSpecialHexShortBadge(hx, isRu);
            const m = L.marker(toLatLng(hx.x, hx.y, space.divisor), {
              zIndexOffset: 200,
              icon: L.divIcon({
                className: "",
                iconSize: [0, 0],
                iconAnchor: [0, 0],
                html: `<div style="display:inline-block;transform:translate(-50%,-50%);padding:1px 4px;border-radius:4px;background:${sp.color};color:#0b0e14;font-weight:900;font-size:9px;letter-spacing:0.04em;box-shadow:0 1px 4px rgba(0,0,0,0.6);white-space:nowrap;border:1px solid rgba(255,255,255,0.7);cursor:pointer;">${escapeHtml(sp.short)}</div>`,
              }),
            }).addTo(hexLabelLayerRef.current);
            m.on("click", () => setSelectedHex(hx));
          } else if (hx.label && showNumbers) {
            const m = L.marker(toLatLng(hx.x, hx.y, space.divisor), {
              zIndexOffset: 100,
              icon: L.divIcon({
                className: "",
                iconSize: [0, 0],
                iconAnchor: [0, 0],
                html: `<div style="display:inline-block;transform:translate(-50%,-50%);color:#f8fafc;font-weight:800;font-size:10px;text-shadow:0 1px 3px #000,0 0 2px #000;pointer-events:auto;cursor:pointer;">${escapeHtml(hx.label)}</div>`,
              }),
            }).addTo(hexLabelLayerRef.current);
            m.on("click", () => setSelectedHex(hx));
          }
        }
      };

      renderHexLabels();
      map.off("zoomend");
      map.on("zoomend", renderHexLabels);

      const places =
        (baseData?.places as Array<{
          id: string;
          title_ru: string;
          title_en: string;
          x: number;
          y: number;
        }> | undefined) || [];
      for (const pl of places) {
        const isDistrict = pl.id.startsWith("district-");
        if (isDistrict && selectedDistrictId === pl.id) continue;
        const title = isRu ? pl.title_ru : pl.title_en;
        const m = L.marker(toLatLng(pl.x, pl.y, space.divisor), {
          zIndexOffset: 1000,
          icon: L.divIcon({
            className: "",
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            html: isDistrict
              ? `<div style="display:inline-block;transform:translate(-50%,-50%);padding:3px 9px;border-radius:5px;background:rgba(11,14,20,0.92);border:1.5px solid #facc15;color:#fef08a;font-weight:800;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.65);cursor:pointer;">${escapeHtml(title)}</div>`
              : `<div style="display:inline-block;transform:translate(-50%,-50%);padding:3px 9px;border-radius:5px;background:#84cc16;color:#052e16;font-weight:900;font-size:10px;letter-spacing:0.05em;text-transform:uppercase;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.65);cursor:pointer;">${escapeHtml(title)} →</div>`,
          }),
        }).addTo(layer);

        m.on("click", () => {
          if (isDistrict) {
            setSelectedDistrictId(pl.id);
          } else if (pl.id === "world-city") {
            setActiveMap("looty_bay");
          } else if (pl.id === "world-hub") {
            setActiveMap("lennys_motel");
          } else if (pl.id === "world-prison") {
            setActiveMap("prison");
          }
        });
      }
      return;
    }

    // sales_center, lennys_motel, prison
    const districts =
      (baseData?.districts as Array<{ title_ru: string; title_en: string; x: number; y: number }> | undefined) || [];
    for (const d of districts) {
      const label = isRu ? d.title_ru : d.title_en;
      if (!label) continue;
      L.marker(toLatLng(d.x, d.y, space.divisor), {
        interactive: false,
        icon: L.divIcon({
          className: "",
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          html: `<div style="display:inline-block;transform:translate(-50%,-50%);white-space:nowrap;padding:2px 8px;border-radius:4px;background:rgba(15,23,42,0.85);border:1px solid rgba(255,255,255,0.22);color:#e2e8f0;font-weight:700;font-size:10px;text-transform:uppercase;">${escapeHtml(label)}</div>`,
        }),
      }).addTo(layer);
    }

    if (Array.isArray(baseData?.points)) {
      for (const pt of baseData.points as MapPointNode[]) {
        const name = isRu ? pt.name_ru : pt.name_en;
        if (q && !name.toLowerCase().includes(q)) continue;
        const style = getSubmapPointStyle(isRu ? pt.type_ru || pt.type : pt.type_en || pt.type);
        const badgeText = isRu && pt.badge_ru ? pt.badge_ru : pt.badge_en || style.shortTag;
        L.marker(toLatLng(pt.x, pt.y, space.divisor), {
          icon: L.divIcon({
            className: "",
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            html: `<div style="display:inline-flex;transform:translate(-50%,-50%);min-width:22px;height:22px;padding:0 6px;border-radius:9999px;background:${style.fill};color:${style.text};border:2px solid #0f172a;align-items:center;justify-content:center;font-weight:800;font-size:10px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.45);cursor:pointer;">${escapeHtml(badgeText)}</div>`,
          }),
        })
          .bindPopup(
            `<div style="min-width:170px"><b>${escapeHtml(name)}</b><br/><small style="color:#64748b">${escapeHtml(isRu ? pt.type_ru || pt.type : pt.type_en || pt.type)}</small>${pt.description_ru ? `<br/><small>${escapeHtml(isRu ? pt.description_ru : pt.description_en || "")}</small>` : ""}</div>`
          )
          .addTo(layer);
      }
    }
  }, [
    activeMap,
    lootyMode,
    settlementSubView,
    currentLayout,
    baseData,
    showHeists,
    showBusinesses,
    showServices,
    showShops,
    showLootPois,
    searchQuery,
    selectedDistrictId,
    isRu,
    mapReadyTick,
  ]);

  // 5. Highlight selected plot badge in-place without closing popup or resetting zoom
  useEffect(() => {
    if (!mapRef.current || activeMap !== "settlements" || settlementSubView !== "layout") return;
    const nodes = mapRef.current.querySelectorAll<HTMLElement>("[data-plot-badge]");
    for (const el of nodes) {
      const num = Number(el.dataset.plotBadge || 0);
      if (!num) continue;
      const isSel = selectedPlotNum === num;
      el.style.background = isSel ? "#22c55e" : el.dataset.defaultFill || "#1e293b";
      el.style.color = isSel ? "#052e16" : el.dataset.defaultText || "#f8fafc";
      el.style.borderColor = isSel ? "#ffffff" : "#facc15";
    }
  }, [activeMap, settlementSubView, selectedPlotNum, baseData, searchQuery, currentLayout, mapReadyTick]);

  // 6. Render Clan Markers in-place without resetting zoom
  useEffect(() => {
    const L = leafletModRef.current;
    const layer = clanLayerRef.current;
    const space = spaceRef.current;
    if (!L || !layer || !space) return;
    layer.clearLayers();

    for (const m of markers) {
      const col = MARKER_COLORS[m.category] || "#f59e0b";
      L.circleMarker(toLatLng(m.x, m.y, space.divisor), {
        radius: 8,
        color: "#ffffff",
        weight: 2,
        fillColor: col,
        fillOpacity: 0.95,
      })
        .bindPopup(
          `<b>${escapeHtml(m.title)}</b><br/>${escapeHtml(m.description || "")}<br/><i>${m.persistence === "permanent" ? dict.maps.permanent : dict.maps.seasonal}</i>`
        )
        .addTo(layer);
    }
  }, [markers, activeMap, lootyMode, settlementSubView, currentLayout, baseData, dict, mapReadyTick]);

  async function saveMarker() {
    if (!draftCoord || !mTitle.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/maps/markers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mapId: activeMap,
          x: draftCoord.x,
          y: draftCoord.y,
          category: mCategory,
          title: mTitle.trim(),
          description: mDesc.trim() || undefined,
          persistence: mPersist,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      setDraftCoord(null);
      setMTitle("");
      setMDesc("");
      await reloadDynamicData(activeMap);
    } finally {
      setBusy(false);
    }
  }

  async function saveHexUpdate(ownerType?: "clan" | "enemy" | "ally" | "target" | "neutral", overrideNotes?: string) {
    if (!selectedHex || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/maps/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hexId: selectedHex.id,
          districtId: selectedHex.district_id,
          ownerType,
          taxRatePct: Math.min(100, Math.max(0, Math.trunc(hexTaxDraft) || 0)),
          notes: overrideNotes !== undefined ? overrideNotes : hexNoteDraft,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await reloadDynamicData("settlements");
    } finally {
      setBusy(false);
    }
  }

  const clanHexCount = ownership.filter((o) => o.ownerType === "clan").length;

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}
      {/* Map Selector + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["looty_bay", "settlements", "sales_center", "lennys_motel", "prison"] as MapId[]).map((id) => (
            <button
              key={id}
              onClick={() => setActiveMap(id)}
              className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${
                activeMap === id
                  ? "border-hq-amber bg-hq-amber/20 text-hq-amber"
                  : "border-hq-border bg-hq-surface text-slate-300 hover:text-white"
              }`}
            >
              {dict.maps[id]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              const map = leafletInstanceRef.current;
              if (!map) return;
              const space = getMapSpaceSpec(
                activeMap,
                lootyMode,
                baseData,
                settlementSubView,
                currentLayout?.width,
                currentLayout?.height
              );
              map.fitBounds(space.bounds);
            }}
            className="flex items-center gap-1 rounded-lg border border-hq-border bg-hq-surface px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            {isRu ? "Вся карта" : "Whole Map"}
          </button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isRu ? "Поиск на карте..." : "Search map..."}
              className="w-44 rounded-lg border border-hq-border bg-hq-surface py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Contextual Layer Controls */}
      {activeMap === "looty_bay" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-hq-border bg-hq-surface/70 px-3 py-2 text-xs">
          <button
            onClick={() => setLootyMode(lootyMode === "svg" ? "satellite" : "svg")}
            className="flex items-center gap-1.5 rounded-lg border border-hq-teal/50 bg-hq-teal/15 px-3 py-1 font-semibold text-hq-teal"
          >
            <Layers className="h-3.5 w-3.5" />
            {lootyMode === "svg" ? dict.maps.vectorMode : dict.maps.satelliteMode}
          </button>
          <label className="flex items-center gap-1.5 text-amber-300">
            <input type="checkbox" checked={showHeists} onChange={(e) => setShowHeists(e.target.checked)} />
            {isRu ? "Ограбления (28)" : "Heists (28)"}
          </label>
          <label className="flex items-center gap-1.5 text-teal-300">
            <input type="checkbox" checked={showBusinesses} onChange={(e) => setShowBusinesses(e.target.checked)} />
            {isRu ? "Бизвары (22)" : "Bizwars (22)"}
          </label>
          <label className="flex items-center gap-1.5 text-sky-300">
            <input type="checkbox" checked={showServices} onChange={(e) => setShowServices(e.target.checked)} />
            {isRu ? "Скупщики, авто, выходы" : "Services & Exits"}
          </label>
          <label className="flex items-center gap-1.5 text-purple-300">
            <input type="checkbox" checked={showShops} onChange={(e) => setShowShops(e.target.checked)} />
            {isRu ? "Магазины и дома" : "Shops & Houses"}
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            <input type="checkbox" checked={showLootPois} onChange={(e) => setShowLootPois(e.target.checked)} />
            {isRu ? "Точки лута (927)" : "Loot Nodes (927)"}
          </label>
        </div>
      )}

      {activeMap === "settlements" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hq-border bg-hq-surface/70 px-3 py-2 text-xs">
          {settlementSubView === "world" ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setSelectedDistrictId("all")}
                  className={`flex items-center gap-1 rounded px-2.5 py-1 font-semibold ${
                    selectedDistrictId === "all"
                      ? "bg-hq-amber text-slate-950"
                      : "border border-hq-border bg-hq-bg text-slate-300 hover:text-white"
                  }`}
                >
                  <Maximize2 className="h-3 w-3" />
                  {isRu ? "Все районы" : "All Districts"}
                </button>
                {settlementRegions.map((reg) => (
                  <button
                    key={reg.id}
                    onClick={() => setSelectedDistrictId(reg.id)}
                    className={`rounded px-2 py-1 font-medium ${
                      selectedDistrictId === reg.id
                        ? "bg-hq-teal text-slate-950 font-bold"
                        : "border border-hq-border bg-hq-bg text-slate-300 hover:text-white"
                    }`}
                  >
                    {reg.title}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setSettlementSubView("layout")}
                className="flex items-center gap-1.5 rounded-lg border border-hq-amber/60 bg-hq-amber/15 px-3 py-1 font-semibold text-hq-amber"
              >
                <Home className="h-3.5 w-3.5" />
                {isRu ? "Схема поселения (31 участок)" : "Settlement Layout (31 plots)"}
              </button>
            </>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setSettlementSubView("world");
                    setSelectedPlotNum(null);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-hq-border bg-hq-bg px-2.5 py-1 font-semibold text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {isRu ? "Назад к районам" : "Back to World Map"}
                </button>
                <span className="font-semibold text-hq-amber">
                  {selectedHex
                    ? `${isRu ? selectedHex.title_ru || selectedHex.id : selectedHex.title_en || selectedHex.id}`
                    : isRu
                      ? "Типовая схема поселения (31 участок)"
                      : "Standard Settlement Layout (31 plots)"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {settlementsLayouts.map((lay) => (
                  <button
                    key={lay.id}
                    onClick={() => setActiveLayoutId(lay.id)}
                    className={`rounded px-2.5 py-1 font-semibold ${
                      activeLayoutId === lay.id
                        ? "bg-hq-teal text-slate-950"
                        : "border border-hq-border bg-hq-bg text-slate-300"
                    }`}
                  >
                    {isRu ? lay.name_ru : lay.name_en}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <div
            ref={mapRef}
            className="h-[68vh] w-full overflow-hidden rounded-xl border border-hq-border bg-hq-bg"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              {activeMap === "settlements" && settlementSubView === "world"
                ? isRu
                  ? "Нажмите на район для приближения и отображения номеров гексов 1–51. Нажмите на гекс для управления владением."
                  : "Click a district pill to zoom and reveal hex numbers 1–51. Click any hex to manage ownership."
                : isRu
                  ? "Кликните по карте, чтобы поставить клановую метку (сезонную или постоянную)."
                  : "Click anywhere on the map to place a seasonal or permanent clan marker."}
            </span>
            <span className="text-[11px] text-slate-500">
              {isRu ? "Данные карт: ROB RUN (клиент игры), MetaForge & Wiki" : "Map data: ROB RUN Game, MetaForge & Wiki"}
            </span>
          </div>
        </div>

        <div className="space-y-4">
          {/* New Marker Form */}
          {draftCoord && (
            <div className="rounded-xl border border-hq-amber/40 bg-hq-surface p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-sm font-bold text-hq-amber">
                <Plus className="h-4 w-4" />
                {isRu ? `Новая метка (${draftCoord.x}, ${draftCoord.y})` : `New Marker (${draftCoord.x}, ${draftCoord.y})`}
              </div>
              <input
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder={isRu ? "Название метки..." : "Marker title..."}
                className="w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-sm text-white"
              />
              <select
                value={mCategory}
                onChange={(e) => setMCategory(e.target.value)}
                className="w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-sm text-white"
              >
                <option value="enemy_base">{dict.maps.markerCategories.enemy_base}</option>
                <option value="clan_base">{dict.maps.markerCategories.clan_base}</option>
                <option value="ambush">{dict.maps.markerCategories.ambush}</option>
                <option value="sniper">{dict.maps.markerCategories.sniper}</option>
                <option value="loot">{dict.maps.markerCategories.loot}</option>
                <option value="convoy">{dict.maps.markerCategories.convoy}</option>
                <option value="note">{dict.maps.markerCategories.note}</option>
              </select>
              <textarea
                value={mDesc}
                onChange={(e) => setMDesc(e.target.value)}
                placeholder={isRu ? "Комментарий..." : "Details..."}
                rows={2}
                className="w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-xs text-white"
              />
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={mPersist === "permanent"}
                  onChange={(e) => setMPersist(e.target.checked ? "permanent" : "seasonal")}
                />
                <span>{dict.maps.permanent}</span>
              </label>
              <div className="flex gap-2">
                <button
                  onClick={saveMarker}
                  disabled={busy}
                  className="flex-1 rounded bg-hq-amber py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
                >
                  {dict.common.save}
                </button>
                <button
                  onClick={() => setDraftCoord(null)}
                  className="rounded border border-hq-border px-3 py-1.5 text-xs text-slate-300"
                >
                  {dict.common.cancel}
                </button>
              </div>
            </div>
          )}

          {/* Settlements Hex Inspector + Plot Assignment */}
          {activeMap === "settlements" && (
            <div className="rounded-xl border border-hq-border bg-hq-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-white">
                  {isRu ? `Гексы клана: ${clanHexCount} / 510` : `Clan Hexes: ${clanHexCount} / 510`}
                </div>
              </div>

              {selectedPlotNum && settlementSubView === "layout" && (
                <div className="rounded-lg border border-hq-teal/50 bg-hq-teal/10 p-2.5 text-xs space-y-2">
                  <div className="font-bold text-hq-teal">
                    {isRu ? `Выбран Участок #${selectedPlotNum}` : `Selected Plot #${selectedPlotNum}`}
                  </div>
                  {selectedHex && canManageTerritory(rank) ? (
                    <button
                      onClick={() => {
                        const tag = isRu ? `Участок #${selectedPlotNum}` : `Plot #${selectedPlotNum}`;
                        const nextNote = hexNoteDraft ? `${hexNoteDraft}, ${tag}` : tag;
                        setHexNoteDraft(nextNote);
                        saveHexUpdate(undefined, nextNote);
                      }}
                      className="w-full rounded bg-hq-teal py-1 font-bold text-slate-950"
                    >
                      {isRu ? `Привязать к ${selectedHex.label ? `#${selectedHex.label}` : selectedHex.id}` : `Assign to ${selectedHex.id}`}
                    </button>
                  ) : (
                    <div className="text-slate-300">
                      {isRu
                        ? "Чтобы сохранить участок в заметку гекса, выберите сначала сам гекс на карте районов."
                        : "Select a settlement hex on the World map first to attach this plot note."}
                    </div>
                  )}
                </div>
              )}

              {selectedHex ? (
                <div className="space-y-2.5 text-xs">
                  {(() => {
                    const hexBuildingIcon = resolveSettlementBuildingIcon(
                      `${selectedHex.title_en || ""} ${selectedHex.title_ru || ""} ${selectedHex.type || ""} ${selectedHex.icon || ""}`
                    );
                    return (
                      <div className="flex items-center gap-2.5 text-slate-200">
                        {hexBuildingIcon && (
                          <GameIcon
                            src={hexBuildingIcon}
                            alt={isRu ? selectedHex.title_ru || selectedHex.id : selectedHex.title_en || selectedHex.id}
                            size={40}
                            className="border-hq-amber/40 p-1"
                          />
                        )}
                        <div className="min-w-0">
                          <b className="block truncate">
                            {isRu ? selectedHex.title_ru || selectedHex.id : selectedHex.title_en || selectedHex.id}
                          </b>
                          <div className="text-[11px] text-slate-400">
                            {selectedHex.district_id} · {isRu ? selectedHex.type : selectedHex.type_en || selectedHex.type}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  {(selectedHex.type === "Поселения" || selectedHex.type === "Settlements") && (
                    <button
                      onClick={() => setSettlementSubView("layout")}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-hq-amber/60 bg-hq-amber/15 py-1.5 font-semibold text-hq-amber"
                    >
                      <Home className="h-3.5 w-3.5" />
                      {isRu ? "Открыть 31 участок поселения" : "Open 31-Plot Layout"}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      setDraftCoord({ x: Math.round(selectedHex.x), y: Math.round(selectedHex.y) })
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-hq-border bg-hq-bg py-1 font-medium text-slate-300 hover:text-white"
                  >
                    <MapPin className="h-3.5 w-3.5 text-hq-amber" />
                    {isRu ? "Поставить метку клана на гекс" : "Place Clan Marker on Hex"}
                  </button>
                  {canManageTerritory(rank) ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button onClick={() => saveHexUpdate("clan")} className="rounded bg-green-700/70 py-1 font-semibold text-white">
                          {isRu ? "Наш клан" : "Clan"}
                        </button>
                        <button onClick={() => saveHexUpdate("enemy")} className="rounded bg-red-700/70 py-1 font-semibold text-white">
                          {isRu ? "Враг" : "Enemy"}
                        </button>
                        <button onClick={() => saveHexUpdate("ally")} className="rounded bg-teal-700/70 py-1 font-semibold text-white">
                          {isRu ? "Союзник" : "Ally"}
                        </button>
                        <button onClick={() => saveHexUpdate("target")} className="rounded bg-amber-700/70 py-1 font-semibold text-white">
                          {isRu ? "Цель" : "Target"}
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400">{isRu ? "Налог %:" : "Tax %:"}</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={hexTaxDraft}
                          onChange={(e) =>
                            setHexTaxDraft(Math.min(100, Math.max(0, Math.trunc(Number(e.target.value) || 0))))
                          }
                          className="w-16 rounded border border-hq-border bg-hq-bg px-2 py-0.5 text-white"
                        />
                      </div>
                      <input
                        value={hexNoteDraft}
                        onChange={(e) => setHexNoteDraft(e.target.value)}
                        placeholder={isRu ? "Кто живёт / заметка..." : "Occupants / note..."}
                        className="w-full rounded border border-hq-border bg-hq-bg px-2 py-1 text-white"
                      />
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => saveHexUpdate()}
                          className="flex-1 rounded bg-hq-surface border border-hq-teal/60 py-1 font-semibold text-hq-teal"
                        >
                          {isRu ? "Сохранить заметку" : "Save Note"}
                        </button>
                        <button
                          onClick={() => saveHexUpdate("neutral")}
                          className="rounded border border-hq-border px-2.5 py-1 text-slate-300"
                        >
                          {isRu ? "Сброс" : "Clear"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-slate-400">
                      {isRu ? "Менять гексы могут Офицеры и Лидер." : "Officers+ can edit hex ownership."}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-400">
                  {isRu ? "Нажмите на любой гекс на карте." : "Click any hex on the map."}
                </div>
              )}
            </div>
          )}

          {/* Clan Markers List */}
          <div className="rounded-xl border border-hq-border bg-hq-surface p-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-white">
              <MapPin className="h-4 w-4 text-hq-amber" />
              {isRu ? `Метки клана (${markers.length})` : `Clan Markers (${markers.length})`}
            </h3>
            <div className="max-h-[38vh] space-y-2 overflow-y-auto">
              {markers.map((m) => (
                <div key={m.id} className="rounded-lg border border-hq-border bg-hq-card p-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">{m.title}</div>
                      <div className="text-[11px] text-slate-400">
                        {dict.maps.markerCategories[
                          m.category as keyof typeof dict.maps.markerCategories
                        ] ?? m.category}{" "}
                        · {m.persistence === "permanent" ? "∞" : isRu ? "сезон" : "season"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {canApproveMarkers(rank) && !m.approvedUseful && (
                        <button
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setErrorMsg(null);
                            try {
                              const res = await fetch("/api/maps/markers", {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ id: m.id }),
                              });
                              if (!res.ok) {
                                const data = await res.json().catch(() => ({}));
                                setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
                                return;
                              }
                              await reloadDynamicData(activeMap);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          title={isRu ? "Одобрить (+10 rep автору)" : "Approve (+10 rep)"}
                          className="rounded p-1 text-green-400 hover:bg-green-950 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {(m.createdByUserId === userId || canApproveMarkers(rank)) && (
                        <button
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setErrorMsg(null);
                            try {
                              const res = await fetch(`/api/maps/markers?id=${m.id}`, { method: "DELETE" });
                              if (!res.ok) {
                                const data = await res.json().catch(() => ({}));
                                setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
                                return;
                              }
                              await reloadDynamicData(activeMap);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="rounded p-1 text-slate-400 hover:text-red-400 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {m.approvedUseful && (
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-green-400">
                      <ShieldAlert className="h-3 w-3" /> {isRu ? "Одобрено офицером" : "Verified by Officer"}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
