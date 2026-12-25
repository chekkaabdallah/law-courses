// Records an anonymous page view. The country and city are worked out on the server.
(function () {
  // The home page loads the first lecture by itself; that is not a separate view.
  if (new URLSearchParams(location.search).has("auto")) return;
  var name = location.pathname.split("/").pop().replace(/\.html$/, "");
  var page = !name || name === "index" ? "home" : name;
  fetch("/api/track", { method: "POST", body: page, keepalive: true }).catch(function () {});
})();
