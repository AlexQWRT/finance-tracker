import { createBrowserRouter, createHashRouter, Navigate } from "react-router-dom";
import { shouldUseHashRouter } from "./router-mode";
import App from "./App";
import AccountsPage from "@/pages/AccountsPage";
import CategoriesPage from "@/pages/CategoriesPage";
import DashboardPage from "@/pages/DashboardPage";
import SettingsPage from "@/pages/SettingsPage";
import TransactionsPage from "@/pages/TransactionsPage";
import FiltersPage from "@/pages/FiltersPage";
import TransactionEditPage from "@/pages/TransactionEditPage";
import RecurringPage from "@/pages/RecurringPage";

/**
 * Data-router configuration. The app uses a data router (rather than a plain
 * <BrowserRouter>) so pages can use `useBlocker` for unsaved-changes guards.
 *
 * The standalone single-file build is opened straight from disk (`file://`) or
 * served without an SPA history fallback, where `history.pushState` on path
 * changes breaks navigation. In that case we fall back to a hash router so all
 * navigation stays on the single `index.html` (e.g. `#/dashboard`).
 */
const routes = [
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: "dashboard", element: <DashboardPage /> },
      { path: "accounts", element: <AccountsPage /> },
      { path: "transactions", element: <TransactionsPage /> },
      { path: "transactions/filters", element: <FiltersPage /> },
      { path: "transactions/new", element: <TransactionEditPage /> },
      { path: "transactions/:id/edit", element: <TransactionEditPage /> },
      { path: "recurring", element: <RecurringPage /> },
      { path: "recurring/new", element: <TransactionEditPage /> },
      { path: "recurring/:id/edit", element: <TransactionEditPage /> },
      { path: "categories", element: <CategoriesPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <Navigate to="/dashboard" replace /> },
    ],
  },
];

const isStandalone = shouldUseHashRouter(
  import.meta.env.VITE_SINGLE_FILE,
  typeof window !== "undefined" ? window.location.protocol : ""
);

export const router = isStandalone
  ? createHashRouter(routes)
  : createBrowserRouter(routes);
