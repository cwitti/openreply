import type { SocialAccount } from "@/api/social"

/** Each network's logo. Its own module, so the landing page draws them without loading the app. */
export const SocialPlatformLogos: Record<SocialAccount["platform"], string> = {
  instagram: "/planner-ui/logos/instagram.png",
  facebook: "/planner-ui/logos/facebook.svg",
  linkedin: "/planner-ui/logos/linkedin.svg",
  threads: "/planner-ui/logos/threads.svg",
  tiktok: "/planner-ui/logos/tiktok.svg",
  youtube: "/planner-ui/logos/youtube.svg",
  googlebusiness: "/planner-ui/logos/gbusinessprofile.svg",
}
