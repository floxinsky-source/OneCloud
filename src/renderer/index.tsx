// Точка входа renderer-а: шрифты Inter 400/600/800, глобальные стили, монтирование App.
// App обёрнут в ErrorBoundary: падение любого компонента — заглушка с кнопкой
// «Перезагрузить» вместо белого экрана.
import { createRoot } from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/800.css";
import "./global.css";
import "./interface.css";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useApp } from "./store";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
}

// отладка в dev-режиме: доступ к стору из консоли (__onecloud.getState()/setState)
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__onecloud = useApp;
}
