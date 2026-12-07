import { ListingPage, listingMetadata } from "@/components/Listing";

type Props = { params: Promise<{ category: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props) {
  return listingMetadata((await params).category, await searchParams);
}

export default async function Page({ params, searchParams }: Props) {
  return <ListingPage categorySlug={(await params).category} searchParams={await searchParams} />;
}
