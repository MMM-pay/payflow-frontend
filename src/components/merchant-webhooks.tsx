import React, { useState, useEffect } from "react";
import { api, ApiWebhook, checkWebhookUrl } from "../lib/api";

const AVAILABLE_EVENTS = [
  "mandate.subscribed",
  "mandate.charged",
  "mandate.paused",
  "mandate.cancelled",
  "mandate.completed",
];

interface MerchantWebhooksProps {
  merchantAddress: string;
}

export function MerchantWebhooks({ merchantAddress }: MerchantWebhooksProps) {
  const [webhooks, setWebhooks] = useState<ApiWebhook[]>([]);
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(["mandate.charged"]);
  const [secret, setSecret] = useState("whsec_" + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15));
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadWebhooks = async () => {
    setLoading(true);
    const list = await api.webhooks(merchantAddress);
    if (list) {
      setWebhooks(list);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadWebhooks();
  }, [merchantAddress]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const urlCheck = checkWebhookUrl(url);
    if (!urlCheck.ok) {
      setError(urlCheck.message);
      return;
    }

    if (selectedEvents.length === 0) {
      setError("Select at least one event type.");
      return;
    }

    const created = await api.addWebhook(merchantAddress, {
      url: urlCheck.url,
      events: selectedEvents,
    });

    if (created) {
      setSuccessMessage("Webhook endpoint created successfully.");
      setUrl("");
      setSecret(created.secret || secret);
      loadWebhooks();
    } else {
      setError("Failed to create webhook endpoint.");
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    const ok = await api.deleteWebhook(merchantAddress, id);
    if (ok) {
      setSuccessMessage("Webhook deleted.");
      loadWebhooks();
    } else {
      setError("Failed to delete webhook.");
    }
  };

  const handleTest = async (id: string) => {
    setError(null);
    setSuccessMessage(null);
    const res = await api.testWebhook(merchantAddress, id);
    if (res) {
      setSuccessMessage("Test event sent successfully.");
    } else {
      setError("Failed to send test event.");
    }
  };

  const toggleEvent = (ev: string) => {
    if (selectedEvents.includes(ev)) {
      setSelectedEvents(selectedEvents.filter((e) => e !== ev));
    } else {
      setSelectedEvents([...selectedEvents, ev]);
    }
  };

  const copySecret = () => {
    navigator.clipboard.writeText(secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="bg-panel shadow rounded-lg p-6 border border-edge text-fg">
        <h3 className="text-lg font-medium text-fg mb-4">Add Webhook Endpoint</h3>
        {error && <div className="mb-4 p-3 bg-danger/10 text-danger text-sm rounded">{error}</div>}
        {successMessage && <div className="mb-4 p-3 bg-accent/10 text-accent text-sm rounded">{successMessage}</div>}

        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label htmlFor="webhook-url" className="block text-sm font-medium text-muted">Endpoint URL</label>
            <input
              id="webhook-url"
              type="url"
              required
              placeholder="https://example.com/webhook"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="mt-1 block w-full border border-edge rounded-md shadow-sm p-2 text-sm bg-panel text-fg"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-muted mb-2">Event Types (Multi-select)</span>
            <div className="space-y-2">
              {AVAILABLE_EVENTS.map((ev) => (
                <label key={ev} className="flex items-center space-x-2 text-sm text-fg">
                  <input
                    type="checkbox"
                    checked={selectedEvents.includes(ev)}
                    onChange={() => toggleEvent(ev)}
                    className="h-4 w-4 text-accent border-edge rounded"
                  />
                  <span>{ev}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="signing-secret" className="block text-sm font-medium text-muted">Signing Secret</label>
            <div className="mt-1 flex rounded-md shadow-sm">
              <input
                id="signing-secret"
                type="text"
                readOnly
                value={secret}
                className="flex-1 border border-edge rounded-l-md bg-panel text-muted p-2 text-sm font-mono"
              />
              <button
                type="button"
                onClick={copySecret}
                className="inline-flex items-center px-4 py-2 border border-l-0 border-edge text-sm font-medium rounded-r-md text-fg bg-panel hover:opacity-80"
              >
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
            <p className="mt-1 text-xs text-muted">Auto-generated signing secret for verification.</p>
          </div>

          <button
            type="submit"
            className="inline-flex justify-center py-2 px-4 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-accent hover:opacity-90"
          >
            Add Endpoint
          </button>
        </form>
      </div>

      <div className="bg-panel shadow rounded-lg p-6 border border-edge text-fg">
        <h3 className="text-lg font-medium text-fg mb-4">Configured Endpoints</h3>
        {loading ? (
          <p className="text-sm text-muted">Loading webhooks...</p>
        ) : webhooks.length === 0 ? (
          <p className="text-sm text-muted">No webhook endpoints configured.</p>
        ) : (
          <ul className="divide-y divide-edge">
            {webhooks.map((wh) => (
              <li key={wh.id} className="py-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-fg">{wh.url}</p>
                  <p className="text-xs text-muted">Events: {wh.events.join(", ")}</p>
                </div>
                <div className="flex space-x-2">
                  <button
                    type="button"
                    onClick={() => handleTest(wh.id)}
                    className="inline-flex items-center px-3 py-1.5 border border-edge shadow-sm text-xs font-medium rounded text-fg bg-panel hover:opacity-80"
                  >
                    Test
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(wh.id)}
                    className="inline-flex items-center px-3 py-1.5 border border-transparent shadow-sm text-xs font-medium rounded text-white bg-danger hover:opacity-90"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
