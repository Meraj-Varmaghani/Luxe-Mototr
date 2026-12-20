"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { faNumber, formatPrice } from "@/lib/format";

export type BrandTotal = { brand: string; value: number; count: number };

export function InventoryChart({ data }: { data: BrandTotal[] }) {
  return (
    <div className="h-[280px] w-full" dir="rtl">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 26, left: 8 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis
            dataKey="brand"
            reversed
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#a1a1aa", fontSize: 11 }}
            interval={0}
            height={40}
          />
          <YAxis
            orientation="right"
            axisLine={false}
            tickLine={false}
            width={84}
            tick={{ fill: "#71717a", fontSize: 10 }}
            tickFormatter={(value: number) => `${faNumber(value / 1000)} هزار`}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{
              background: "#1a1a1e",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 12,
              direction: "rtl",
              fontFamily: "inherit",
              fontSize: 12,
            }}
            labelStyle={{ color: "#f5f5f7", fontWeight: 700 }}
            formatter={(value) => [formatPrice(Number(value)), "ارزش موجودی"]}
          />
          <Bar dataKey="value" fill="#d4af37" radius={[6, 6, 0, 0]} maxBarSize={56} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
