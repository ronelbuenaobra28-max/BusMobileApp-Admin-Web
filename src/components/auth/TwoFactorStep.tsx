import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { mfaErrorMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

const FRIENDLY_NAME = "SeatPass Admin";

interface Setup {
  qrCode: string;
  secret: string;
}

/** Splits a TOTP secret into groups of four so it's easier to type. */
function groupSecret(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(" ") ?? secret;
}

/** Enrolls a new TOTP factor, retrying with a suffix if the name is taken. */
async function enrollTotp() {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const friendlyName =
      attempt === 0 ? FRIENDLY_NAME : `${FRIENDLY_NAME} ${Math.random().toString(36).slice(2, 6)}`;
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName });
    if (!error) return data;
    lastError = error;
    if (error.code !== "mfa_factor_name_conflict") break;
  }
  throw lastError;
}

/** Second sign-in step for SeatPass staff: a 6-digit code from an
 *  authenticator app (Supabase MFA, TOTP). Sets the app up first if this
 *  account has no authenticator yet. */
export function TwoFactorStep({ enrolled }: { enrolled: boolean }) {
  const { refreshProfile, logout } = useAuth();
  // Starts from what the API said, then follows what Supabase actually has.
  const [mode, setMode] = useState<"setup" | "verify">(enrolled ? "verify" : "setup");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [preparing, setPreparing] = useState(true);
  const [prepareError, setPrepareError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  const prepare = async () => {
    setPreparing(true);
    setPrepareError(null);
    try {
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) throw listError;
      const verified = factors.totp[0];
      if (verified) {
        setMode("verify");
        setFactorId(verified.id);
        return;
      }
      // Clear half-finished setups from earlier visits so enrolling again works.
      for (const factor of factors.all) {
        if (factor.factor_type === "totp" && factor.status === "unverified") {
          const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
          if (unenrollError) throw unenrollError;
        }
      }
      const data = await enrollTotp();
      setMode("setup");
      setFactorId(data.id);
      setSetup({ qrCode: data.totp.qr_code, secret: data.totp.secret });
    } catch (err) {
      setPrepareError(mfaErrorMessage(err));
    } finally {
      setPreparing(false);
    }
  };

  // Enroll once (StrictMode mounts twice in development).
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void prepare();
  }, []);

  const copySecret = async () => {
    if (!setup) return;
    try {
      await navigator.clipboard.writeText(setup.secret);
      setCopied(true);
    } catch {
      setError("Couldn't copy the key. Select it and copy it instead.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    if (code.length !== 6) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setVerifying(true);
    setError(null);
    try {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (verifyError) throw verifyError;
      // Supabase also fires onAuthStateChange, which reloads the profile;
      // load it here too so the next screen doesn't wait on that event.
      await refreshProfile();
    } catch (err) {
      setError(mfaErrorMessage(err));
      setCode("");
    } finally {
      setVerifying(false);
    }
  };

  const codeForm = (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="totp-code">6-digit code</Label>
        <Input
          id="totp-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          placeholder="000000"
          className="h-12 bg-white text-center font-mono text-xl tracking-[0.5em]"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />
      </div>
      <Button type="submit" className="h-11 w-full text-sm" disabled={verifying || !factorId || code.length !== 6}>
        {verifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {verifying ? "Checking..." : mode === "setup" ? "Turn on and sign in" : "Verify and sign in"}
      </Button>
    </form>
  );

  return (
    <div>
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
        <ShieldCheck className="h-5 w-5" />
      </div>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">
        {mode === "setup" ? "Set up two-factor sign-in" : "Enter the code from your authenticator app"}
      </h1>
      <p className="mt-1.5 text-sm text-slate-600">
        {mode === "setup"
          ? "SeatPass staff accounts need a code from an authenticator app each time they sign in. This takes about a minute."
          : "Open your authenticator app and enter the 6-digit code shown for SeatPass."}
      </p>

      <div className="mt-8">
        {prepareError ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {prepareError}
            </div>
            <Button type="button" variant="outline" className="w-full" onClick={() => void prepare()} disabled={preparing}>
              {preparing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Try again
            </Button>
          </div>
        ) : mode === "setup" ? (
          <ol className="space-y-6 text-sm text-slate-700">
            <li className="flex gap-3">
              <StepNumber n={1} />
              <p>
                Install an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator,
                Authy or 1Password.
              </p>
            </li>
            <li className="flex gap-3">
              <StepNumber n={2} />
              <div className="min-w-0 flex-1 space-y-3">
                <p>Scan this QR code with the app, or enter the setup key instead.</p>
                {preparing || !setup ? (
                  <Skeleton className="h-44 w-44" />
                ) : (
                  <>
                    <img
                      src={setup.qrCode}
                      alt="QR code for adding SeatPass to your authenticator app"
                      className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-2"
                    />
                    <div>
                      <p className="text-xs text-slate-500">Setup key</p>
                      <div className="mt-1 flex items-center gap-2">
                        <code className="break-all rounded-md bg-slate-100 px-2 py-1 font-mono text-sm text-slate-900">
                          {groupSecret(setup.secret)}
                        </code>
                        <Button type="button" variant="outline" size="sm" onClick={() => void copySecret()}>
                          {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
                          {copied ? "Copied" : "Copy"}
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </li>
            <li className="flex gap-3">
              <StepNumber n={3} />
              <div className="min-w-0 flex-1 space-y-3">
                <p>Enter the 6-digit code the app shows for SeatPass.</p>
                {codeForm}
              </div>
            </li>
          </ol>
        ) : preparing ? (
          <Skeleton className="h-28 w-full" />
        ) : (
          <>
            {codeForm}
            <p className="mt-4 text-sm text-slate-500">Lost your phone? Ask a SeatPass admin to reset your two-factor.</p>
          </>
        )}
      </div>

      <div className="mt-5 flex justify-end text-sm">
        <button type="button" className="text-slate-600 hover:underline" onClick={() => void logout()}>
          Use another account
        </button>
      </div>
    </div>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-semibold text-primary-700"
    >
      {n}
    </span>
  );
}
