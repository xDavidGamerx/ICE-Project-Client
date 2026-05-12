"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { CosmeticPreviewSkeleton } from "./CosmeticPreviewSkeleton";

const CosmeticPreview3D = dynamic(() => import("./CosmeticPreview3D"), {
  ssr: false,
  loading: () => <CosmeticPreviewSkeleton />
});

type CosmeticPreviewProps = {
  assetKey: string;
  displayName: string;
  lod: "Safe" | "Ultra";
  schema?: "ice.cosmetic.v1";
  textureHeight?: number;
  textureSizeBytes?: number;
  textureWidth?: number;
};

function isLowMemoryBrowser() {
  const navigatorWithMemory = navigator as Navigator & { deviceMemory?: number };
  return typeof navigatorWithMemory.deviceMemory === "number"
    ? navigatorWithMemory.deviceMemory <= 2
    : false;
}

export function CosmeticPreview({
  assetKey,
  displayName,
  lod,
  schema = "ice.cosmetic.v1",
  textureHeight = 512,
  textureSizeBytes = 180000,
  textureWidth = 512
}: CosmeticPreviewProps) {
  const lowMemory = useMemo(
    () => typeof navigator !== "undefined" && isLowMemoryBrowser(),
    []
  );

  const heavyTexture =
    textureWidth >= 1024 || textureHeight >= 1024 || textureSizeBytes >= 1_500_000;

  if (lowMemory || heavyTexture) {
    return (
      <div className="cosmetic-preview low-memory-preview">
        <div>
          <p className="eyebrow">2D fallback</p>
          <h3>{displayName}</h3>
          <p>
            3D preview disabled to protect browser memory and keep ICE fast on
            mobile devices.
          </p>
        </div>
        <strong>LOD: {lod}</strong>
      </div>
    );
  }

  return (
    <CosmeticPreview3D
      assetKey={assetKey}
      displayName={displayName}
      lod={lod}
      schema={schema}
    />
  );
}
