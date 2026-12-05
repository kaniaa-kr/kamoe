"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

export const CashFlowChart = dynamic(
  () => import("./cash-flow-chart").then((module) => module.CashFlowChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[300px] w-full sm:h-[340px]" />,
  },
);

export const StatisticDonut = dynamic(
  () => import("./statistic-donut").then((module) => module.StatisticDonut),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[340px] w-full" />,
  },
);
