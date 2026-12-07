import { ListingPage, listingMetadata } from "@/components/Listing";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  return listingMetadata(undefined, await searchParams);
}

export default async function Page({ searchParams }: Props) {
  return <ListingPage searchParams={await searchParams} />;
}
