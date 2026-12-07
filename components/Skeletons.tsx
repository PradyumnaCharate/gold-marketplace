export function GridSkeleton({ n = 8 }: { n?: number }) {
  return (
    <div className="grid" aria-busy="true" aria-label="Loading products">
      {Array.from({ length: n }, (_, i) => (
        <div className="card" key={i}>
          <div className="sk sq" />
          <div className="info">
            <div className="sk line" style={{ width: "70%" }} />
            <div className="sk line" style={{ width: "40%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProductSkeleton() {
  return (
    <div className="wrap" aria-busy="true" aria-label="Loading product">
      <div className="crumb">
        <div className="sk line" style={{ width: 220 }} />
      </div>
      <div className="pd">
        <div>
          <div className="sk sq" style={{ borderRadius: 12 }} />
          <div className="thumbs">
            {[0, 1, 2, 3].map((i) => (
              <div className="sk sq" key={i} style={{ borderRadius: 6 }} />
            ))}
          </div>
        </div>
        <div>
          <div className="sk line" style={{ height: 44, width: "70%" }} />
          <div className="sk line" style={{ width: "40%" }} />
          <div className="sk line" style={{ height: 36, width: "30%", marginTop: 18 }} />
          <div className="sk line" style={{ height: 150, marginTop: 18 }} />
          <div className="sk line" style={{ height: 48, borderRadius: 999, marginTop: 18 }} />
        </div>
      </div>
    </div>
  );
}
