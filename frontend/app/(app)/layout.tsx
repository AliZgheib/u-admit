import Shell from "@/components/Shell";

// One shell for every signed-in page. It stays mounted while people move between pages, so the top bar
// does not reload and flicker on each navigation.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>;
}
