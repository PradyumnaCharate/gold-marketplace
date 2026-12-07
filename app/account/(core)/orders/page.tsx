import { Suspense } from "react";
import { OrdersList } from "@/components/account/OrdersList";

export default function Page() {
  return (
    <Suspense>
      <OrdersList />
    </Suspense>
  );
}
