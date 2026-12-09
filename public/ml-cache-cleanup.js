self.addEventListener("activate", event => {
  event.waitUntil(caches.delete("ml-assets"));
});
