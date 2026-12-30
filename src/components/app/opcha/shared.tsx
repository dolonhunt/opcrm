"use client";
// OP CHA — shared screen contract: every screen receives the signed-in user.
import type { PublicUser } from "@/lib/opcha/types";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/opcha/i18n";

export interface ScreenProps {
  user: PublicUser;
}

/** Temporary placeholder shown until a module agent delivers its screen. */
export function Placeholder({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <Card>
      <CardContent className="py-16 text-center text-sm text-muted-foreground">
        {label ?? t("c.loading")}
      </CardContent>
    </Card>
  );
}
