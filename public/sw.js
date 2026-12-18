/**
 * Payflow App Shell Service Worker
 *
 * Caches static assets for the app shell in static export mode.
 * CRITICAL: Under no circumstances does this cache Soroban RPC or indexer API responses.
 */

const CACHE_NAME = "payflow-app-shell-v1";

// ---------------------------------------------------------------------------
// Plan catalogue offline cache (issue #536)
// ---------------------------------------------------------------------------
// A separate cache for the plan-browsing routes so subscribers can read the
// plan catalogue when offline. The strategy is stale-while-revalidate:
// the cached page is served immediately and refreshed in the background.

const PLAN_CACHE_NAME = "payflow-plan-catalogue-v1";

/** Paths that belong to the plan catalogue experience. */
function isPlanCataloguePath(pathname) {
  return (
    pathname === "/" ||
    pathname.endsWith("/") &&
      (pathname.startsWith("/subscribe") ||
        pathname.startsWith("/plans") ||
        pathname.startsWith("/m"))
  );
}

/** Pre-populate the plan catalogue cache on the first SW install. */
const PLAN_SHELL_URLS = ["/", "/subscribe/", "/m/"];

function precachePlanShell() {
  return caches.open(PLAN_CACHE_NAME).then((cache) =>
    Promise.allSettled(
      PLAN_SHELL_URLS.map((url) =>
        fetch(url, { credentials: "same-origin" }).then((res) => {
          if (res && res.status === 200) cache.put(url, res);
        }),
      ),
    ),
  );
}

/**
 * Checks whether a request belongs to the static app shell.
 * RPC and API endpoints are strictly rejected from the cache.
 */
function isShellAsset(request) {
  if (request.method !== "GET") return false;

  const url = new URL(request.url);

  // Cross-origin requests (e.g. RPC servers, Horizon, third-party APIs) are never cached.
  if (url.origin !== self.location.origin) return false;

  const path = url.pathname.toLowerCase();

  // Explicitly deny RPC, Horizon, and Backend API routes
  if (
    path.includes("/rpc") ||
    path.includes("/soroban") ||
    path.includes("/horizon") ||
    path.includes("/api") ||
    url.searchParams.has("account") ||
    url.searchParams.has("address")
  ) {
    return false;
  }

  // Cache static assets and HTML pages
  return (
    path.endsWith(".js") ||
    path.endsWith(".css") ||
    path.endsWith(".png") ||
    path.endsWith(".svg") ||
    path.endsWith(".ico") ||
    path.endsWith(".webmanifest") ||
    path.endsWith(".woff2") ||
    path.endsWith(".woff") ||
    path.endsWith(".html") ||
    path.endsWith("/") ||
    !path.includes(".") // clean Next.js export routes like /merchant/ or /account/
  );
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // Warm the plan catalogue cache immediately so the first offline visit works.
  event.waitUntil(precachePlanShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== PLAN_CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept or cache non-shell requests (RPC, Horizon, API, non-GET)
  if (!isShellAsset(request)) {
    return;
  }

  // Plan catalogue paths get stale-while-revalidate from their own cache so
  // offline browsing is possible immediately after the first visit.
  const url = new URL(request.url);
  if (isPlanCataloguePath(url.pathname)) {
    event.respondWith(
      caches.open(PLAN_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkUpdate = fetch(request)
            .then((res) => {
              if (res && res.status === 200) cache.put(request, res.clone());
              return res;
            })
            .catch(() => null);
          // Serve cached immediately; refresh silently in the background.
          return cached || networkUpdate;
        }),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      // Respect Save-Data: return cached assets without background revalidation.
      if (cachedResponse && request.headers.get("save-data") === "on") {
        return cachedResponse;
      }

      // Fetch in background to update cache (stale-while-revalidate for static assets)
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    }),
  );
});

// ---------------------------------------------------------------------------
// Charge reminders (issue #174)
// ---------------------------------------------------------------------------

/**
 * The account page computes the reminder schedule from mandate state and sends
 * it here after an explicit "Remind me" click. Where the browser implements
 * Notification Triggers, `showTrigger` lets the OS wake the installed app at
 * the requested time. Otherwise the page keeps the timers while it is open,
 * and this worker is only the delivery channel — there is no background timer
 * that could survive the worker being stopped.
 */
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "payflow-reminders-sync") return;

  const reminders = Array.isArray(data.reminders) ? data.reminders : [];
  const activeTags = new Set(
    reminders.map((reminder) => reminder && reminder.tag).filter(Boolean),
  );

  // Drop any Payflow notification whose mandate is no longer in the active
  // set. This is what makes opt-out and a ended mandate visible immediately,
  // rather than waiting for the old trigger to fire.
  const cleanup =
    typeof self.registration.getNotifications === "function"
      ? self.registration.getNotifications().then((notifications) => {
          for (const notification of notifications) {
            if (
              notification.tag &&
              notification.tag.startsWith("payflow-mandate-") &&
              !activeTags.has(notification.tag)
            ) {
              notification.close();
            }
          }
        })
      : Promise.resolve();

  // Notification Triggers are the only API that survives the page and worker
  // being suspended. Feature-detect rather than assume: on unsupported
  // browsers the page's timers are the whole mechanism.
  if (typeof self.TimestampTrigger !== "function") {
    event.waitUntil(cleanup);
    return;
  }

  const scheduled = [];
  for (const reminder of reminders) {
    if (!reminder || typeof reminder.at !== "number" || typeof reminder.tag !== "string") {
      continue;
    }
    if (reminder.at <= Date.now()) {
      // Already due: the page timer shows it immediately without duplicating.
      continue;
    }
    try {
      scheduled.push(
        self.registration
          .showNotification(reminder.title, {
            body: reminder.body,
            tag: reminder.tag,
            icon: `${self.registration.scope}icon-192.png`,
            data: { url: `${self.registration.scope}account/` },
            showTrigger: new self.TimestampTrigger(reminder.at),
          })
          .catch(() => {}),
      );
    } catch {
      // The page's fallback timer still covers this reminder.
    }
  }
  event.waitUntil(Promise.all([cleanup, ...scheduled]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) ||
    `${self.registration.scope}account/`;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url.startsWith(self.registration.scope)) {
            return client.focus();
          }
        }
        return self.clients.openWindow(target);
      }),
  );
});
