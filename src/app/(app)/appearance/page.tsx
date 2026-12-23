import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { getLook, themeOf } from "@/lib/look/store";
import { Card, Notice, PageHeader, PanelSkeleton } from "@/components/ui";
import { Brand } from "./brand";
import { Designer } from "./designer";
import { ThemePicker } from "./picker";

export const metadata = { title: "Appearance" };

async function Body() {
  const u = await requireUser(), admin = u.role === "admin";
  const [w, mine] = await Promise.all([getLook(), themeOf(u.id)]);
  const themes = { themes: w.themes, fallback: w.fallback, choose: w.choose }, names = { appName: w.appName, labels: w.labels };
  return (
    <div className="space-y-6">
      {w.choose
        ? <Card title="Your theme" description="Only you see this choice. Light and dark mode work with each one."><ThemePicker themes={w.themes} fallback={w.fallback} mine={mine} /></Card>
        : <Notice>{admin ? "Everyone has the default theme now. To let people pick again, turn on \"People may pick a theme\" below." : "Your admin has set one theme for everyone. You can still switch between light and dark mode at the top of the page."}</Notice>}
      {admin && <Designer saved={themes} name={w.appName} />}
      {admin && <Brand saved={names} logo={w.logo} />}
    </div>
  );
}

export default function AppearancePage() {
  return (
    <>
      <PageHeader title="Appearance" description="Colours, fonts and the look of the side menu." />
      <Suspense fallback={<PanelSkeleton />}><Body /></Suspense>
    </>
  );
}
