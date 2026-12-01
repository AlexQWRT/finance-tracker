import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { format, startOfMonth, startOfWeek, startOfYear } from "date-fns";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { db } from "@/db/db";
import { useAccounts } from "@/hooks/useAccounts";
import { useCategories } from "@/hooks/useCategories";
import { useBaseCurrency } from "@/hooks/useBaseCurrency";
import { computeBalanceSeries, computeTotals, convertTo } from "@/services/balance";
import { formatDate, formatMoney } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Period = "week" | "month" | "year" | "all" | "custom";

const PALETTE = [
  "#0ea5e9",
  "#8b5cf6",
  "#f59e0b",
  "#10b981",
  "#ef4444",
  "#6366f1",
  "#ec4899",
  "#14b8a6",
];

export default function DashboardPage() {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const { allAccounts } = useAccounts();
  const { byId: categoryById } = useCategories();
  const base = useBaseCurrency();

  const transactions = useLiveQuery(() => db.transactions.toArray(), []);
  const parts = useLiveQuery(() => db.splitParts.toArray(), []);

  const [period, setPeriod] = useState<Period>("month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const today = new Date().toISOString().slice(0, 10);
  const { from, to } = useMemo(() => {
    switch (period) {
      case "week":
        return { from: format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd"), to: today };
      case "month":
        return { from: format(startOfMonth(new Date()), "yyyy-MM-dd"), to: today };
      case "year":
        return { from: format(startOfYear(new Date()), "yyyy-MM-dd"), to: today };
      case "custom":
        return { from: customFrom, to: customTo };
      case "all":
      default:
        return { from: "", to: "" };
    }
  }, [period, customFrom, customTo, today]);

  const currencyOf = (id?: string) =>
    allAccounts.find((a) => a.id === id)?.currency ?? base;

  const totals = useLiveQuery(
    () => computeTotals(allAccounts, { baseCurrency: base, from, to }),
    [allAccounts, base, from, to]
  );

  const series = useLiveQuery(
    () => computeBalanceSeries(allAccounts, base),
    [allAccounts, base]
  );

  const spending = useLiveQuery(async () => {
    const txns = transactions ?? [];
    const prts = parts ?? [];
    const map = new Map<string, number>();

    const inWindow = (date: string) =>
      (!from || date >= from) && (!to || date <= to);

    for (const tx of txns) {
      if (tx.deleted || tx.kind !== "expense" || !tx.categoryId) continue;
      if (!inWindow(tx.date)) continue;
      const c = await convertTo(tx.amount ?? 0, currencyOf(tx.accountId), base);
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + c.value);
    }

    const txById = new Map(txns.map((tx) => [tx.id, tx]));
    for (const p of prts) {
      if (p.deleted || p.kind !== "expense" || !p.categoryId) continue;
      const parent = txById.get(p.parentId);
      if (!parent || parent.deleted || !inWindow(parent.date)) continue;
      const c = await convertTo(p.amount, currencyOf(p.accountId), base);
      map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + c.value);
    }

    return [...map.entries()]
      .map(([categoryId, value]) => ({
        name: categoryById(categoryId)?.name ?? t("common.uncategorized"),
        value: Math.round(value * 100) / 100,
        color: categoryById(categoryId)?.color ?? PALETTE[0],
      }))
      .sort((a, b) => b.value - a.value);
  }, [transactions, parts, from, to, base, categoryById, t]);

  const monthly = useLiveQuery(async () => {
    const txns = transactions ?? [];
    const prts = parts ?? [];
    const map = new Map<string, { month: string; income: number; expense: number }>();

    const add = async (
      date: string,
      kind: "income" | "expense",
      amount: number,
      currency: string
    ) => {
      if ((from && date < from) || (to && date > to)) return;
      const key = date.slice(0, 7);
      const bucket = map.get(key) ?? { month: key, income: 0, expense: 0 };
      const c = await convertTo(amount, currency, base);
      bucket[kind] += c.value;
      map.set(key, bucket);
    };

    for (const tx of txns) {
      if (tx.deleted) continue;
      if (tx.kind === "income") await add(tx.date, "income", tx.amount ?? 0, currencyOf(tx.accountId));
      else if (tx.kind === "expense") await add(tx.date, "expense", tx.amount ?? 0, currencyOf(tx.accountId));
    }

    const txById = new Map(txns.map((tx) => [tx.id, tx]));
    for (const p of prts) {
      if (p.deleted) continue;
      const parent = txById.get(p.parentId);
      if (!parent || parent.deleted) continue;
      await add(parent.date, p.kind, p.amount, currencyOf(p.accountId));
    }

    return [...map.values()]
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((b) => ({
        ...b,
        month: formatDate(`${b.month}-01`, lng, "MMM yy"),
        income: Math.round(b.income * 100) / 100,
        expense: Math.round(b.expense * 100) / 100,
      }));
  }, [transactions, parts, from, to, base, lng]);

  const stats = [
    { label: t("dashboard.totalBalance"), value: totals ? formatMoney(totals.balance, base, lng) : "—" },
    { label: t("dashboard.income"), value: totals ? formatMoney(totals.income, base, lng) : "—" },
    { label: t("dashboard.expense"), value: totals ? formatMoney(totals.expense, base, lng) : "—" },
    { label: t("dashboard.net"), value: totals ? formatMoney(totals.net, base, lng) : "—" },
  ];

  const PERIODS: { key: Period; label: string }[] = [
    { key: "week", label: t("dashboard.period.week") },
    { key: "month", label: t("dashboard.period.month") },
    { key: "year", label: t("dashboard.period.year") },
    { key: "all", label: t("dashboard.period.all") },
    { key: "custom", label: t("dashboard.period.custom") },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("pages.dashboard.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("pages.dashboard.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {PERIODS.map((p) => (
            <Button
              key={p.key}
              size="sm"
              variant={period === p.key ? "default" : "outline"}
              onClick={() => setPeriod(p.key)}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      {period === "custom" && (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 pt-4">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">{t("dashboard.from")}</span>
              <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">{t("dashboard.to")}</span>
              <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {s.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{s.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {totals?.incomplete && (
        <p className="text-xs text-muted-foreground">{t("dashboard.unconverted")}</p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.balanceOverTime")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series ?? []} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="balanceFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.5} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} tickFormatter={(v) => formatDate(v, lng, "MMM d")} />
                  <YAxis tick={{ fontSize: 12 }} width={70} tickFormatter={(v) => formatMoney(v, base, lng)} />
                  <Tooltip
                    formatter={(value) => formatMoney(Number(value), base, lng)}
                    labelFormatter={(label) => formatDate(String(label), lng)}
                  />
                  <Area type="monotone" dataKey="balance" stroke="#0ea5e9" fill="url(#balanceFill)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.incomeVsExpense")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly ?? []} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} width={70} tickFormatter={(v) => formatMoney(v, base, lng)} />
                  <Tooltip formatter={(value) => formatMoney(Number(value), base, lng)} />
                  <Legend />
                  <Bar dataKey="income" name={t("dashboard.income")} fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name={t("dashboard.expense")} fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("dashboard.spendingByCategory")}</CardTitle>
        </CardHeader>
        <CardContent>
          {(spending ?? []).length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              {t("dashboard.noExpenses")}
            </div>
          ) : (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={spending ?? []}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={60}
                    outerRadius={110}
                    paddingAngle={2}
                  >
                    {(spending ?? []).map((entry, i) => (
                      <Cell key={i} fill={entry.color || PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatMoney(Number(value), base, lng)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
