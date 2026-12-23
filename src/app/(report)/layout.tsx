import { LookStyle } from "@/components/look/look-style";
import { getLook } from "@/lib/look/store";

export async function generateMetadata() {
  const { appName } = await getLook();
  return { title: { default: appName, template: `%s · ${appName}` } };
}

// Pages a client opens from a shared link: no sign-in, no app menu, prints cleanly.
export default function ReportLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-canvas print:bg-white"><LookStyle show="default" />{children}</div>;
}
