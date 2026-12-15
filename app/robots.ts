import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";

// Public pages can be indexed; member, team and one-time-link pages can't.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/auth/", "/learn", "/login", "/logout", "/onboarding", "/pay/"] },
    host: appUrl(),
  };
}
