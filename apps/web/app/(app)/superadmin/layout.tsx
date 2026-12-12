import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-session";

export default async function SuperadminLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!session.platformAdmin) redirect("/");
  return <>{children}</>;
}
