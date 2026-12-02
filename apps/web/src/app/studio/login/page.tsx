import { redirect } from "next/navigation";
import { LoginScreen } from "@/components/login-screen";
import { currentSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function StudioLoginPage() {
  const session = await currentSession();
  if (session) redirect("/studio");
  return <LoginScreen />;
}
