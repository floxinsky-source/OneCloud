// Мерцающие скелетоны вместо пустоты при загрузке (красно-серые).
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`skeleton rounded-xl ${className}`}
    />
  );
}

/** Сетка скелетонов под карточки треков/плейлистов. */
export function SkeletonGrid({ rows = 6 }: { rows?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="glass p-3 flex items-center gap-3" style={{ opacity: 1 - i * 0.09 }}>
          <Skeleton className="w-16 h-16 rounded-xl shrink-0" />
          <div className="flex-1 flex flex-col gap-2">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-2.5 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
