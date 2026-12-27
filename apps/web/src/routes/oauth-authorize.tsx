// Where Claude or ChatGPT sends someone to connect their ledger (docs/mcp.md). They sign in, pick the
// ledger, choose whether changes are allowed, and approve: the app gets a one-time code. The server
// decides who may do this and checks every value again.
import { useState } from "react";
import { Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { Bot, ShieldCheck, TriangleAlert } from "lucide-react";
import { AuthFrame } from "@/components/auth-frame";
import { Splash } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/primitives";
import { errorMessage } from "@/data/api";
import { useAuth } from "@/data/auth";
import { MCP_URL, signOutHere, useAuthorizationDetails, useAuthorize } from "@/data/mcp";
import { answerUrl, describeRedirect, parseAuthorizeRequest, unpackRequest } from "@/lib/mcp";
import { signInSearch } from "@/lib/redirect";

function Problem({ title, children }: { title: string; children: string }) {
  return (
    <AuthFrame>
      <h1 className="font-display text-[30px] leading-[1.1] tracking-[-0.015em] text-ink">{title}</h1>
      <p role="alert" className="mt-3 text-sm text-muted">
        {children}
      </p>
    </AuthFrame>
  );
}

export function OAuthAuthorizePage() {
  const { r } = useSearch({ from: "/oauth/authorize" });
  const { session, userId, email, loading } = useAuth();
  const navigate = useNavigate();
  const req = parseAuthorizeRequest(unpackRequest(r), MCP_URL);
  const details = useAuthorizationDetails(req, userId);
  const authorize = useAuthorize();
  const [ledger, setLedger] = useState<string | null>(null);
  const [changes, setChanges] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const signIn = signInSearch(`/oauth/authorize?r=${r ?? ""}`);

  if (!req) return <Problem title="This link isn't complete">Start the connection again from your AI app. Nothing was connected.</Problem>;
  if (loading || leaving) return <Splash />;
  if (!session) return <Navigate to="/signin" search={signIn} replace />;
  if (details.isPending) return <Splash />;
  if (details.isError) return <Problem title="Can't connect this app">{errorMessage(details.error)}</Problem>;

  const d = details.data;
  const again = async () => {
    setLeaving(true);
    await signOutHere();
    void navigate({ to: "/signin", search: signIn, replace: true });
  };
  const leave = (answer: { code: string } | { error: "access_denied" }) => {
    setLeaving(true);
    window.location.assign(answerUrl(req, window.location.origin, answer));
  };
  const chosen = d.ledgers.find((l) => l.profile_code === ledger) ?? d.ledgers[0];
  const mayChange = d.can_write && req.wantsWrite && chosen?.role === "owner";
  const to = describeRedirect(req.redirectUri);

  if (!d.enabled || !chosen) {
    return (
      <AuthFrame>
        <h1 className="font-display text-[30px] leading-[1.1] tracking-[-0.015em] text-ink">Not set up for AI apps</h1>
        <p className="mt-3 text-sm text-muted">
          <span className="font-medium text-ink [overflow-wrap:anywhere]">{email}</span> can't connect AI apps to Bank Ledger. Nothing was connected.
        </p>
        <Button className="mt-6" onClick={() => void again()}>
          Use a different account
        </Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <span className="mb-5 inline-flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent" aria-hidden>
        <Bot className="size-6" />
      </span>
      <h1 className="font-display text-[30px] leading-[1.1] tracking-[-0.015em] text-ink">Connect {d.client_name}?</h1>
      <p className="mt-2 text-sm text-muted">
        It will see this ledger as <span className="font-medium text-ink [overflow-wrap:anywhere]">{email}</span>.{" "}
        <Button variant="link" className="text-sm" onClick={() => void again()}>
          Not you?
        </Button>
      </p>

      <div className="mt-6 flex flex-col gap-5">
        {d.ledgers.length > 1 && (
          <Field label="Ledger" hint="A connection reaches one ledger only.">
            {(id, hint) => (
              <NativeSelect id={id} aria-describedby={hint} value={chosen.profile_code} onChange={(e) => setLedger(e.target.value)}>
                {d.ledgers.map((l) => (
                  <option key={l.profile_code} value={l.profile_code}>
                    {l.name}
                    {l.role === "viewer" ? " (view only)" : ""}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        )}
        {d.ledgers.length === 1 && (
          <p className="text-sm text-muted">
            Ledger: <span className="font-medium text-ink">{chosen.name}</span>
          </p>
        )}

        <label className="flex items-start gap-3 rounded-md border border-border p-3 text-sm">
          <Checkbox className="mt-0.5" checked={mayChange && changes} disabled={!mayChange} onCheckedChange={(v) => setChanges(v === true)} />
          <span>
            <span className="font-medium text-ink">Allow changes</span>
            <span className="mt-0.5 block text-[13px] text-muted">
              {mayChange
                ? "Categories, notes, budgets, rules, investments and reviews. Off means it can only read."
                : "This connection can only read."}
            </span>
          </span>
        </label>

        <div className="flex items-start gap-3 text-[13px] text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
          <p>
            It never gets bank logins, passwords, message texts or statement files. Card and account numbers show their last four digits only. It can't move money. What it reads goes to
            the company that makes the app.
          </p>
        </div>

        <div className="flex items-start gap-3 rounded-md bg-surface-2 p-3 text-[13px] text-muted">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Access goes to <span className="font-mono text-ink">{to.host}</span>
            {to.local ? ", a program on this computer. " : ". "}
            Only allow it if you just started this yourself.
          </p>
        </div>

        {authorize.error && (
          <p role="alert" className="text-sm text-danger">
            {errorMessage(authorize.error)}
          </p>
        )}

        {d.recent_sign_in ? (
          <div className="flex gap-3">
            <Button className="flex-1 justify-center" disabled={authorize.isPending} onClick={() => leave({ error: "access_denied" })}>
              Don't allow
            </Button>
            <Button
              variant="primary"
              className="flex-1 justify-center"
              loading={authorize.isPending}
              onClick={() =>
                authorize.mutate(
                  { req, profileCode: chosen.profile_code, canWrite: mayChange && changes },
                  { onSuccess: (code) => leave({ code }), onError: () => void details.refetch() },
                )
              }
            >
              Allow
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted">You signed in a while ago. Confirm it's you before connecting an app to your money data.</p>
            <Button variant="primary" className="w-full justify-center" onClick={() => void again()}>
              Sign in again to continue
            </Button>
            <Button variant="ghost" className="w-full justify-center" onClick={() => leave({ error: "access_denied" })}>
              Don't allow
            </Button>
          </div>
        )}
      </div>
    </AuthFrame>
  );
}
