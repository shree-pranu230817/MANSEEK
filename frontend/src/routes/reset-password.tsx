import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { zodValidator } from "@tanstack/zod-adapter";
import hero from "@/assets/hero-1.jpg";
import { MSButton } from "@/components/ms/Button";

const searchSchema = z.object({
  token: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/reset-password")({
  validateSearch: zodValidator(searchSchema),
  head: () => ({ meta: [{ title: "Reset Password — ManSeek" }] }),
  component: ResetPassword,
});

function ResetPassword() {
  const { token } = Route.useSearch();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      toast.error("Invalid or missing recovery token.");
      return;
    }
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      const res = await fetch(`${import.meta.env.VITE_API_URL}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset password");
      toast.success(data.message || "Password reset successful. Please sign in.");
      router.navigate({ to: "/login" });
    } catch (err: any) {
      toast.error(err.message || "Invalid or expired reset link");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-4rem)] grid lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <img src={hero} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-br from-black/80 via-black/40 to-transparent" />
        <div className="absolute bottom-10 left-10 max-w-sm">
          <p className="font-accent italic text-lime text-xl">Set New Password</p>
          <p className="font-display text-5xl tracking-tight mt-2 leading-none">WEAR YOUR STORY.</p>
        </div>
      </div>
      <div className="grid place-items-center px-6 py-16">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4">
          <h1 className="font-display text-4xl tracking-tight">RESET PASSWORD</h1>
          {!token ? (
            <div className="p-4 bg-charcoal border border-danger/40 rounded-sm text-sm text-light-gray space-y-3">
              <p className="text-white">This password reset link is missing or invalid.</p>
              <Link to="/forgot-password" className="block text-lime hover:underline text-xs uppercase tracking-widest">
                Request a new reset link
              </Link>
            </div>
          ) : (
            <>
              <p className="text-light-gray text-sm">Enter a new password (minimum 6 characters).</p>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="New Password"
                className="w-full h-12 px-4 bg-charcoal border border-dark-gray rounded-sm focus:border-lime focus:outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm New Password"
                className="w-full h-12 px-4 bg-charcoal border border-dark-gray rounded-sm focus:border-lime focus:outline-none"
              />
              <MSButton type="submit" className="w-full" size="lg" disabled={loading}>
                {loading ? "Updating..." : "Update Password"}
              </MSButton>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
