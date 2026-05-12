export function CosmeticPreviewSkeleton() {
  return (
    <div className="cosmetic-preview preview-skeleton" aria-hidden="true">
      <div className="preview-stage">
        <div className="skeleton-model" />
      </div>
      <div className="preview-meta">
        <span />
        <span />
      </div>
    </div>
  );
}
