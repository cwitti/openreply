import CampaignBuilder from "@/components/campaign-builder";

export default async function NewCampaignPage({ searchParams }: {
  searchParams: Promise<{ post?: string; account?: string }>;
}) {
  const { post, account } = await searchParams;
  const shortcode = typeof post === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(post) ? post : undefined;
  return <CampaignBuilder mode="new" suggestedPost={shortcode}
    suggestedAccount={shortcode && typeof account === "string" ? account : undefined} />;
}
