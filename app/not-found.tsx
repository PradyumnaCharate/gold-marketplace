import Link from "next/link";

export const metadata = { title: "Page not found", robots: { index: false, follow: false } };

export default function NotFound() {
  return (
    <div className="wrap empty" style={{ padding: "90px 20px" }}>
      <h1 style={{ fontSize: "clamp(2rem,4vw,3rem)", marginBottom: 12, color: "var(--ink)" }}>We could not find that page</h1>
      <p>The piece or page you are looking for may have moved or is no longer available.</p>
      <div className="btns" style={{ justifyContent: "center", marginTop: 22 }}>
        <Link className="btn" href="/shop">
          Browse jewellery
        </Link>
        <Link className="btn alt" href="/">
          Back to home
        </Link>
      </div>
    </div>
  );
}
