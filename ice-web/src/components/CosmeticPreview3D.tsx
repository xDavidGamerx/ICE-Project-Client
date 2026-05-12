type CosmeticPreview3DProps = {
  assetKey: string;
  displayName: string;
  lod: "Safe" | "Ultra";
  schema: "ice.cosmetic.v1";
};

export default function CosmeticPreview3D({
  assetKey,
  displayName,
  lod,
  schema
}: CosmeticPreview3DProps) {
  const isLegacySafe = lod === "Safe";

  return (
    <div className="cosmetic-preview" data-schema={schema}>
      <div className="preview-stage" role="img" aria-label={`${displayName} preview`}>
        <div className={isLegacySafe ? "cosmetic-model legacy" : "cosmetic-model"}>
          <span className="model-head" />
          <span className="model-body" />
          <span className="model-wing left" />
          <span className="model-wing right" />
        </div>
      </div>
      <div className="preview-meta">
        <span>{assetKey}</span>
        <strong>LOD: {lod}</strong>
      </div>
    </div>
  );
}
