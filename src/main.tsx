import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import "./i18n";
import "./index.css";
import { seedIfEmpty } from "./db/seed";
import { generateRecurring } from "./services/recurring";

// Seed default categories and auto-generate due recurring transactions on
// first launch (fire-and-forget; non-blocking).
void seedIfEmpty().then(() => generateRecurring());

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
