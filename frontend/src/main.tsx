import "hadi-ui/fonts.css";
import "hadi-ui/styles.css";
import "./app.css";
import "./ask.css";
import "./mark.css";
import "./menu.css";
import "./strip.css";
import "./plans.css";
import "./screen.css";
import "./size.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { begin } from "./api/start";
import { App } from "./App";
import { fetchPage } from "./pages";

// The page of the address comes along with who is signed in, and not after it.
begin();
fetchPage(location.pathname);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
