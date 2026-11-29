import { redirect } from "next/navigation";
import { isLoggedIn } from "@/lib/auth";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await isLoggedIn()) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold">MurgiRates AI Studio</h1>
        <p className="mb-6 mt-1 text-sm text-zinc-600">Sign in to manage videos and publishing.</p>
        <LoginForm />
      </div>
    </main>
  );
}
