import { describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { db } from "@/db/db";
import TransactionsPage from "./TransactionsPage";
import RecurringPage from "./RecurringPage";
import CategoriesPage from "./CategoriesPage";
import TransactionEditPage from "./TransactionEditPage";

const TS = "2024-01-01T00:00:00.000Z";

async function seedAccount(): Promise<void> {
  await db.accounts.add({
    id: "a1",
    name: "Checking",
    currency: "USD",
    kind: "bank",
    initialBalance: 0,
    archived: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

function renderPage(path: string, element: React.ReactNode) {
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: [path],
  });
  return render(<RouterProvider router={router} />);
}

describe("TransactionsPage delete confirmation", () => {
  it("asks for confirmation and only deletes on confirm", async () => {
    await seedAccount();
    await db.transactions.add({
      id: "t1",
      kind: "income",
      name: "Salary",
      accountId: "a1",
      amount: 100,
      date: "2024-01-01",
      createdAt: TS,
      updatedAt: TS,
    });

    const user = userEvent.setup();
    renderPage("/transactions", <TransactionsPage />);
    await screen.findByText("Salary");

    // Open the dialog; the row is still there.
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Delete transaction?")).toBeInTheDocument();
    expect(screen.getByText("Salary")).toBeInTheDocument();

    // Cancel keeps it.
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Salary")).toBeInTheDocument();

    // Confirm deletes it.
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog2 = await screen.findByRole("dialog");
    await user.click(within(dialog2).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(screen.queryByText("Salary")).not.toBeInTheDocument()
    );
  });
});

describe("RecurringPage delete confirmation", () => {
  it("asks for confirmation before deleting a recurring transaction", async () => {
    await seedAccount();
    await db.recurring.add({
      id: "r1",
      kind: "expense",
      name: "Rent",
      accountId: "a1",
      amount: 800,
      frequency: "monthly",
      interval: 1,
      startDate: "2024-01-01",
      active: true,
      createdAt: TS,
      updatedAt: TS,
    });

    const user = userEvent.setup();
    renderPage("/recurring", <RecurringPage />);
    await screen.findByText("Rent");

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Delete recurring transaction?")
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(screen.queryByText("Rent")).not.toBeInTheDocument()
    );
  });
});

describe("CategoriesPage subtype delete confirmation", () => {
  it("asks for confirmation before deleting a subtype", async () => {
    await db.categories.add({
      id: "c1",
      name: "Groceries",
      kind: "expense",
      sortOrder: 0,
      archived: false,
      createdAt: TS,
      updatedAt: TS,
    });
    await db.subtypes.add({
      id: "s1",
      categoryId: "c1",
      name: "Supermarket",
      sortOrder: 0,
      createdAt: TS,
      updatedAt: TS,
    });

    const user = userEvent.setup();
    renderPage("/categories", <CategoriesPage />);
    await screen.findByText("Supermarket");

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Delete category?")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(screen.queryByText("Supermarket")).not.toBeInTheDocument()
    );
  });
});

describe("TransactionEditPage unsaved-changes guard", () => {
  it("prompts before navigating away with unsaved changes", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: "/transactions", element: <div>transactions list</div> },
        { path: "/transactions/new", element: <TransactionEditPage /> },
      ],
      { initialEntries: ["/transactions", "/transactions/new"] }
    );
    render(<RouterProvider router={router} />);

    // Type into the name field to mark the form dirty.
    await user.type(await screen.findByLabelText("Name"), "Coffee");

    // Click the back button → navigation is blocked.
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(
      await screen.findByText("Discard unsaved changes?")
    ).toBeInTheDocument();

    // "Stay" keeps the form and its content.
    await user.click(screen.getByRole("button", { name: "Stay" }));
    expect(screen.queryByText("Discard unsaved changes?")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Coffee");

    // "Discard" leaves the form and navigates away.
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    await screen.findByText("transactions list");
  });

  it("does not prompt when there are no changes", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: "/transactions", element: <div>transactions list</div> },
        { path: "/transactions/new", element: <TransactionEditPage /> },
      ],
      { initialEntries: ["/transactions", "/transactions/new"] }
    );
    render(<RouterProvider router={router} />);

    await screen.findByLabelText("Name");

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByText("Discard unsaved changes?")).not.toBeInTheDocument();
    await screen.findByText("transactions list");
  });
});
