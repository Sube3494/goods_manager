self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const action = event.action || "open";
  const data = notification.data || {};
  notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      const targetUrl = data.url || "/orders";

      if (action === "self_delivery" && data.orderId) {
        if (clientList.length > 0) {
          const client = clientList[0];
          client.postMessage({
            type: "PICKNOTE_SELF_DELIVERY",
            orderId: data.orderId,
            orderNo: data.orderNo || "",
            isTest: Boolean(data.isTest),
          });
          if (typeof client.focus === "function") {
            return client.focus();
          }
          return;
        }
        return self.clients.openWindow(targetUrl);
      }

      for (const client of clientList) {
        if (typeof client.focus === "function") {
          return client.focus().then(() => {
            if ("navigate" in client && typeof client.navigate === "function" && new URL(client.url).pathname !== targetUrl) {
              return client.navigate(targetUrl);
            }
          });
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
