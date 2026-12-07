"use client";

import {
  Armchair,
  Car,
  Cpu,
  Crosshair,
  FileText,
  Home,
  Package,
  Shield,
  Sprout,
} from "lucide-react";
import { getShipmentBranch } from "@robrun/shared";
import { GameIcon } from "@/components/ui/GameIcon";

interface ShipmentIconProps {
  icon?: string;
  category: string;
  alt: string;
  size?: number;
  width?: number;
  height?: number;
  className?: string;
}

function CategoryGlyph({
  category,
  color,
  size,
}: {
  category: string;
  color: string;
  size: number;
}) {
  const iconSize = Math.max(16, Math.round(size * 0.56));
  const props = {
    size: iconSize,
    style: { color },
    "aria-hidden": true as const,
  };

  switch (category) {
    case "custom_node_documents":
      return <FileText {...props} />;
    case "custom_node_houses":
      return <Home {...props} />;
    case "custom_node_furniture":
      return <Armchair {...props} />;
    case "custom_node_farm":
      return <Sprout {...props} />;
    case "custom_node_gadjets":
      return <Cpu {...props} />;
    case "custom_node_cars":
      return <Car {...props} />;
    case "custom_node_ammo":
      return <Crosshair {...props} />;
    case "custom_node_gears":
      return <Shield {...props} />;
    default:
      return <Package {...props} />;
  }
}

export function ShipmentIcon({
  icon,
  category,
  alt,
  size = 44,
  width,
  height,
  className = "",
}: ShipmentIconProps) {
  const branch = getShipmentBranch(category);
  const accent = branch?.accent ?? "#34acb2";
  const resolvedHeight = height ?? size;

  return (
    <GameIcon
      src={icon}
      alt={alt}
      size={size}
      width={width ?? size}
      height={resolvedHeight}
      className={className}
      imgClassName="h-full w-full object-contain select-none"
      style={{
        boxShadow: `inset 0 0 0 1px ${accent}22`,
      }}
      fallback={<CategoryGlyph category={category} color={accent} size={resolvedHeight} />}
    />
  );
}
