import { Analytics } from "@/components/analytics";

// The home page (/home): Google Tag Manager, like the other public pages.
export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Analytics />
    </>
  );
}
