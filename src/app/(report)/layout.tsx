// Pages a client opens from a shared link: no sign-in, no app menu, prints cleanly.
export default function ReportLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-canvas print:bg-white">{children}</div>;
}
