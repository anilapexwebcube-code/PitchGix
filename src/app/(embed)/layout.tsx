// Pages shown inside a frame on other websites (the audit widget): no app menu, always light,
// transparent so the page around the frame shows through.
const LIGHT = `document.documentElement.classList.remove("dark");document.documentElement.style.background="transparent";`;

export default function EmbedLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LIGHT }} />
      <div className="bg-transparent p-1">{children}</div>
    </>
  );
}
