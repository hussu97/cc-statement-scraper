import { useState } from "react";
import { Bot, Check, Copy, History } from "lucide-react";
import { MCP_URL, useDisconnectMcp, useMcpConnections, type McpConnection } from "@/data/mcp";
import { formatDate, formatRelative } from "@/lib/dates";
import { toolLabel } from "@/lib/mcp";
import { Badge, Card, CardHeader } from "@/components/ui/display";
import { Button } from "@/components/ui/button";
import { EmptyState, QueryView } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/rules/shared";

/** AI apps signed in as you (docs/mcp.md): how to connect one, the ones connected, what they changed. */
export function AppsTab() {
  const apps = useMcpConnections();
  const disconnect = useDisconnectMcp();
  const toast = useToast();
  const [ending, setEnding] = useState<McpConnection | null>(null);
  const [copied, setCopied] = useState(false);

  const copy = () =>
    void navigator.clipboard.writeText(MCP_URL).then(
      () => setCopied(true),
      () => toast({ title: "Couldn't copy. Select the address instead.", tone: "danger" }),
    );

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Bot className="size-4 text-muted" aria-hidden /> Connected AI apps
            </span>
          }
        />
        <p className="-mt-1 px-5 text-[13px] text-muted">
          Let Claude, ChatGPT or Muse answer questions about your ledger, and change it if you allow that. Add a custom connector with this address, then sign in here when it asks.
        </p>
        <div className="flex items-center gap-2 px-5 py-3">
          <code className="min-w-0 flex-1 rounded-sm bg-surface-2 px-3 py-2 font-mono text-[12px] text-ink [overflow-wrap:anywhere]">{MCP_URL}</code>
          <Button size="sm" onClick={copy} icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}>
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <QueryView
          query={apps}
          isEmpty={(d) => d.connections.length === 0}
          empty={
            <EmptyState title="No apps connected" className="border-t border-border">
              {apps.data?.enabled === false
                ? "Your account isn't set up to connect AI apps."
                : "An app never sees bank logins, passwords or whole card numbers, and can't move money."}
            </EmptyState>
          }
        >
          {(d) => (
            <ul className="divide-y divide-border border-t border-border">
              {d.connections.map((c) => (
                <li key={c.connection_code} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
                      <span className="font-medium break-words">{c.client_name}</span>
                      <Badge tone={c.can_write ? "warn" : "neutral"}>{c.can_write ? "can make changes" : "read only"}</Badge>
                      {c.local && <Badge>on a computer</Badge>}
                    </p>
                    <p className="mt-1 text-[12px] text-muted">
                      {c.ledger_name} · connected {formatDate(c.created_at)} · {c.last_used_at ? `used ${formatRelative(c.last_used_at)}` : "not used yet"} · ends {formatDate(c.expires_at)}
                    </p>
                  </div>
                  <Button size="sm" variant="danger" onClick={() => setEnding(c)}>
                    Disconnect
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      </Card>

      {!!apps.data?.recent_changes.length && (
        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <History className="size-4 text-muted" aria-hidden /> Changes made by AI apps
              </span>
            }
          />
          <ul className="divide-y divide-border border-t border-border">
            {apps.data.recent_changes.map((x) => (
              <li key={x.call_code} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 text-ink">
                  {toolLabel(x.tool)} <span className="text-muted">· {x.client_name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-[12px] text-muted">
                  {x.outcome === "error" && <Badge tone="danger">failed</Badge>}
                  {formatRelative(x.at)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={!!ending}
        onOpenChange={(o) => {
          if (!o) {
            setEnding(null);
            disconnect.reset();
          }
        }}
        title={`Disconnect ${ending?.client_name ?? "this app"}?`}
        confirmLabel="Disconnect"
        pending={disconnect.isPending}
        error={disconnect.error}
        onConfirm={() =>
          ending &&
          disconnect.mutate(ending.connection_code, {
            onSuccess: () => {
              toast({ title: "App disconnected", tone: "positive" });
              setEnding(null);
            },
          })
        }
      >
        It stops working on its next request. You can connect it again later.
      </ConfirmDialog>
    </div>
  );
}
