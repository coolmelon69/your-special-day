import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { captureArrival } from "./utils/arrival";
import { keepReaderPlace } from "./utils/readerPlace";

captureArrival();
keepReaderPlace();

createRoot(document.getElementById("root")!).render(<App />);

// The service worker only shows diary notifications; it caches nothing.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.warn("Service worker not registered:", err));
  });
}
