import { createBrowserRouter, Navigate } from "react-router-dom";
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
 */
export const router = createBrowserRouter([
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
]);
