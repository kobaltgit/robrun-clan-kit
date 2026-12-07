"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Package } from "lucide-react";

export interface GameIconProps {
  src?: string | null;
  alt: string;
  size?: number;
  width?: number;
  height?: number;
  fallback?: ReactNode;
  className?: string;
  imgClassName?: string;
  style?: CSSProperties;
  framed?: boolean;
  fill?: boolean;
  priority?: "high" | "default";
}

export function GameIcon({
  src,
  alt,
  size = 32,
  width,
  height,
  fallback,
  className = "",
  imgClassName = "h-full w-full object-contain select-none",
  style,
  framed = true,
  fill = false,
  priority = "default",
}: GameIconProps) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  const w = width ?? size;
  const h = height ?? size;
  const fallbackSize = Math.max(14, Math.round(Math.min(w, h) * 0.56));

  const containerClasses = fill
    ? `overflow-hidden ${className}`
    : framed
      ? `relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-hq-border/80 bg-hq-bg/90 ${className}`
      : `relative flex shrink-0 items-center justify-center overflow-hidden ${className}`;

  return (
    <div
      className={containerClasses}
      style={
        fill
          ? style
          : {
              width: w,
              height: h,
              ...style,
            }
      }
    >
      {src && !errored ? (
        <img
          src={src}
          alt={alt}
          width={fill ? undefined : w}
          height={fill ? undefined : h}
          loading={priority === "high" ? undefined : "lazy"}
          fetchPriority={priority === "high" ? "high" : undefined}
          decoding="async"
          draggable={false}
          onError={() => setErrored(true)}
          className={imgClassName}
        />
      ) : (
        fallback ?? (
          <Package
            size={fallbackSize}
            className="text-slate-400"
            aria-hidden="true"
          />
        )
      )}
    </div>
  );
}
