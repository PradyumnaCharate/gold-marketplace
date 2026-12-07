import { GridSkeleton } from "@/components/Skeletons";

export default function Loading() {
  return (
    <div className="wrap" style={{ paddingBottom: 70 }}>
      <div className="crumb">
        <div className="sk line" style={{ width: 160 }} />
      </div>
      <div className="sk line" style={{ height: 40, width: 280, marginBottom: 20 }} />
      <GridSkeleton n={8} />
    </div>
  );
}
