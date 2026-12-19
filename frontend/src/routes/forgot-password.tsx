import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import hero from "@/assets/hero-1.jpg";
import { MSButton } from "@/components/ms/Button";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [{ title: "Forgot Password — ManSeek" }] }),
  component: ForgotPassword,
});

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      setLoading(true);
      const res = await fetch(`${import.meta.env.VITE_API_URL}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to process request");
      setSent(true);
      toast.success(data.message || "Reset link sent if account exists.");
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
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
          <p className="font-accent italic text-lime text-xl">Account Recovery</p>
          <p className="font-display text-5xl tracking-tight mt-2 leading-none">WEAR YOUR STORY.</p>
        </div>
      </div>
      <div className="grid place-items-center px-6 py-16">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4">
          <h1 className="font-display text-4xl tracking-tight">FORGOT PASSWORD</h1>
          <p className="text-light-gray text-sm">
            Enter your registered email and we will send you a password reset link.
          </p>
          {sent ? (
            <div className="p-4 bg-charcoal border border-lime/40 rounded-sm text-sm text-light-gray space-y-3">
              <p className="text-white">
                If an account with <span className="text-lime">{email}</span> exists, a password reset link has been sent.
              </p>
              <Link to="/login" className="block text-lime hover:underline text-xs uppercase tracking-widest">
                Back to Sign In
              </Link>
            </div>
          ) : (
            <>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full h-12 px-4 bg-charcoal border border-dark-gray rounded-sm focus:border-lime focus:outline-none"
              />
              <MSButton type="submit" className="w-full" size="lg" disabled={loading}>
                {loading ? "Sending..." : "Send Reset Link"}
              </MSButton>
              <p className="text-center text-xs text-light-gray pt-2">
                Remembered your password?{" "}
                <Link to="/login" className="text-lime hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
