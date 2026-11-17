// Shimmer placeholders shown instead of spinners. The shapes match a real card so nothing jumps.

export function Skeleton({ className = '' }) {
  return <div className={`sk ${className}`} aria-hidden="true" />
}

export function PostCardSkeleton() {
  return (
    <div className="lp-card p-5" aria-hidden="true">
      <div className="flex items-center gap-2">
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-5 w-28" />
        <Skeleton className="ml-auto h-6 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-4 h-4 w-24" />
      <Skeleton className="mt-4 h-4 w-full" />
      <Skeleton className="mt-2 h-4 w-11/12" />
      <Skeleton className="mt-2 h-4 w-2/3" />
      <div className="mt-5 flex items-center gap-2 border-t border-[#efe9db] pt-3">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="ml-auto h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-20 rounded-full" />
      </div>
    </div>
  )
}

export function FeedSkeleton({ count = 4 }) {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading feedback">
      {Array.from({ length: count }, (_, index) => (
        <PostCardSkeleton key={index} />
      ))}
    </div>
  )
}