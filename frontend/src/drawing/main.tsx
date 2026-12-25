import "hadi-ui/fonts.css";
import "hadi-ui/styles.css";
import "../app.css";
import "../mark.css";
import "../menu.css";
import "../chooser.css";
import "./dash.css";
import "./second.css";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { pretend, type Scene } from "../made/server";
import { DrawingBar, start } from "./bar";
import { Voice } from "./Voice";

const q = new URLSearchParams(location.search);
window.fetch = pretend(...((q.get("scene")?.split(",") ?? []) as Scene[]));
const { App } = await import("../App");
createRoot(document.getElementById("root")!).render(
  <MemoryRouter initialEntries={[start]}><App drawing={<DrawingBar />} panel={q.has("voice") ? <Voice stage={q.get("voice")!} /> : undefined} /></MemoryRouter>,
);
