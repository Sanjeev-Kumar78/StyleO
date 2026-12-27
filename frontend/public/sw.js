// Caches the app shell so StyleO opens instantly, even while the server sleeps.
// API responses are never cached here: they live on another origin.
const CACHE = "styleo-shell-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add("/")));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("styleo-shell-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const put = async (request, response) => {
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Fresh page when online, saved shell when not.
    event.respondWith(
      fetch(request)
        .then((response) => (url.pathname === "/" ? put("/", response) : response))
        .catch(() => caches.match("/")),
    );
    return;
  }

  // Built files are content-hashed, so a cached copy is always correct.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches
        .match(request)
        .then((hit) => hit ?? fetch(request).then((response) => put(request, response))),
    );
  }
});
