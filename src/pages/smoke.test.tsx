import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import DashboardPage from "./DashboardPage";
import AccountsPage from "./AccountsPage";
import TransactionsPage from "./TransactionsPage";
import CategoriesPage from "./CategoriesPage";
import SettingsPage from "./SettingsPage";
import RecurringPage from "./RecurringPage";
import FiltersPage from "./FiltersPage";
import TransactionEditPage from "./TransactionEditPage";

/**
 * Smoke tests: each routed page mounts without throwing and renders its
 * primary heading. The domain logic behind these pages is covered in
 * src/services/*.test.ts; these tests guard against render-time crashes
 * (which is exactly what the ErrorBoundary would otherwise have to catch).
 *
 * Pages are rendered through a memory *data* router so components that use
 * `useBlocker` (the transaction form's unsaved-changes guard) work.
 */
function renderAt(path: string, element: React.ReactNode) {
  const router = createMemoryRouter(
    [{ path: "*", element }],
    { initialEntries: [path] }
  );
  return render(<RouterProvider router={router} />);
}

const heading = (text: string) => screen.getByRole("heading", { level: 1, name: text });

describe("page smoke tests", () => {
  it("renders DashboardPage", () => {
    renderAt("/dashboard", <DashboardPage />);
    expect(heading("Dashboard")).toBeInTheDocument();
  });

  it("renders AccountsPage", () => {
    renderAt("/accounts", <AccountsPage />);
    expect(heading("Accounts")).toBeInTheDocument();
  });

  it("renders TransactionsPage", () => {
    renderAt("/transactions", <TransactionsPage />);
    expect(heading("Transactions")).toBeInTheDocument();
  });

  it("renders CategoriesPage", () => {
    renderAt("/categories", <CategoriesPage />);
    expect(heading("Categories")).toBeInTheDocument();
  });

  it("renders SettingsPage", () => {
    renderAt("/settings", <SettingsPage />);
    expect(heading("Settings")).toBeInTheDocument();
  });

  it("renders RecurringPage", () => {
    renderAt("/recurring", <RecurringPage />);
    expect(heading("Repeating transactions")).toBeInTheDocument();
  });

  it("renders FiltersPage", () => {
    renderAt("/transactions/filters", <FiltersPage />);
    expect(heading("Filters")).toBeInTheDocument();
  });

  it("renders the new-transaction form", () => {
    renderAt("/transactions/new", <TransactionEditPage />);
    expect(heading("New transaction")).toBeInTheDocument();
  });
});
