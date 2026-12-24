import { Skeleton } from "../components/ui";

export { More as MorePage } from "../components/hall/plan/More";

export function ListSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12" />
      ))}
    </div>
  );
}
