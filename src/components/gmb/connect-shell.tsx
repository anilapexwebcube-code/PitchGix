// The plain frame of the client pages behind a Business Profile invite link: who sent it, and the content.
export function ConnectShell({ agency, children }: { agency: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <span className="truncate text-sm font-semibold text-slate-900">{agency}</span>
          <span className="ml-auto whitespace-nowrap text-xs text-slate-500">Google Business Profile</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-10 sm:py-16">{children}</main>
    </div>
  );
}
