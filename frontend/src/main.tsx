import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { makeQueryClient, Providers } from "./app/Providers";
import { router, routes } from "./app/router";
import { prepareFirst, prepareRest } from "./app/start";
import { watchErrors } from "./lib/monitor";
import "./styles.css";

watchErrors();
const client = makeQueryClient();
prepareFirst(client, routes, window.location.pathname);
prepareRest(client, routes);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Providers client={client}>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
