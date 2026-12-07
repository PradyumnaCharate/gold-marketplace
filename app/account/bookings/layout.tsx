import { AccountFrame, accountMetadata } from "@/components/account/AccountFrame";

export const metadata = accountMetadata;

// the flag check (notFound) must follow the shop settings at once: never cache this route
export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AccountFrame need="homeTry">{children}</AccountFrame>;
}
