import { requireSession } from "@/lib/session";
import { TabBar } from "@/components/TabBar";

/**
 * Signed-in area. Each page renders its own <AppHeader> (so it can choose a
 * back link on phones); the phone tab bar is shared here.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireSession();
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <div className="page-frame">{children}</div>
      <TabBar />
    </div>
  );
}
