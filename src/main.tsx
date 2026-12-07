import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { installPreloadErrorHandler } from "./lib/chunkReload";

installPreloadErrorHandler();
createRoot(document.getElementById("root")!).render(<App />);
