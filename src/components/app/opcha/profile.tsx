"use client";
// OP CHA — profile: language preference, contact info, password change.
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { PublicUser } from "@/lib/opcha/types";
import { ScreenProps } from "./shared";

export function ProfileScreen({ user }: ScreenProps) {
  const { t, lang, setLang } = useI18n();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [saving, setSaving] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  async function saveProfile() {
    setSaving(true);
    try {
      const res = await api<{ user: PublicUser }>("/profile", {
        method: "PATCH",
        json: { name, phone: phone || null },
      });
      toast.success(t("c.saved"));
      return res.user;
    } catch {
      toast.error(t("c.error"));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function changePw() {
    setPwBusy(true);
    try {
      await api("/profile/password", { method: "POST", json: { current: curPw, next: newPw } });
      toast.success(t("profile.pwUpdated"));
      setCurPw("");
      setNewPw("");
    } catch {
      toast.error(t("profile.wrongPw"));
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("profile.title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-100">
              {user.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="text-sm">
              <p className="font-semibold">{user.name}</p>
              <p className="text-muted-foreground">
                {user.email} · {t(`role.${user.role}`)}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{t("profile.language")}</Label>
            <div className="grid grid-cols-3 gap-2">
              {(["en", "bn", "zh"] as const).map((l) => (
                <Button
                  key={l}
                  variant={lang === l ? "default" : "outline"}
                  className="h-11"
                  onClick={() => setLang(l)}
                >
                  {lang === l ? <Check className="h-4 w-4" /> : null}
                  {l === "en" ? "English" : l === "bn" ? "বাংলা" : "中文"}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pf-name">{t("c.name")}</Label>
              <Input id="pf-name" className="h-11" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pf-phone">{t("c.phone")}</Label>
              <Input id="pf-phone" className="h-11" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <Button className="h-11" disabled={saving || (name === user.name && phone === (user.phone ?? ""))} onClick={() => void saveProfile()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("profile.update")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("profile.changePw")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="pf-cur">{t("profile.currentPw")}</Label>
            <Input id="pf-cur" type="password" className="h-11" value={curPw} onChange={(e) => setCurPw(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-new">{t("profile.newPw")}</Label>
            <Input id="pf-new" type="password" className="h-11" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          </div>
          <Button
            variant="outline"
            className="h-11"
            disabled={pwBusy || curPw.length < 1 || newPw.length < 8}
            onClick={() => void changePw()}
          >
            {pwBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("profile.update")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
