import React from "react";
import { Badge } from "@/components/ui/badge";
import type { OrderResponse } from "@/lib/types";
import { orderStatusLabel } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

const VARIANTS = { PEND: "warning", PAID: "success", REFUND: "purple" } as const;

export function OrderStatusBadge({ status }: { status: OrderResponse["status"] }) {
  const { t } = useI18n();
  return <Badge variant={VARIANTS[status]}>{t(orderStatusLabel(status))}</Badge>;
}
