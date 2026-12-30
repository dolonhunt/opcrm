"use client";
// OP CHA — the PUBLIC online lead form (replaces the Google Form that fed the
// "Leads from Online" sheet). Self-contained: its own tiny EN/BN dictionary
// (the public BD audience does not have the CRM i18n provider), honeypot, and
// POST /api/opcha/public/lead. No auth, no PII beyond what the sales team
// already collected in the sheet.
import { useState } from "react";
import { CheckCircle2, Loader2, MapPin, Phone, User, Briefcase, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Pub = "en" | "bn";

const DICT = {
  en: {
    brand: "OP CHA",
    heading: "Become a franchise partner",
    sub: "Leave your details — our BD team will call you within one working day.",
    name: "Full name",
    namePh: "e.g. Ashraful Hasan",
    phone: "Phone / WhatsApp",
    phonePh: "01XXXXXXXXX",
    location: "Interested city / area (optional)",
    locationPh: "e.g. Hatibandha, Jamalpur…",
    occupation: "Occupation (optional)",
    occupationPh: "e.g. Business, Service…",
    submit: "Submit",
    submitting: "Submitting…",
    thanksTitle: "Thank you! We received your details.",
    thanksBody: "Our BD team will call you within one working day. Please keep your phone reachable.",
    dupTitle: "You are already registered",
    dupBody: "This phone number is already on our call list — our team will reach you soon.",
    errInvalidPhone: "Please enter a valid Bangladeshi mobile number (01XXXXXXXXX).",
    errGeneric: "Could not submit. Please check your details and try again.",
    errRate: "Too many submissions. Please try again later.",
    required: "required",
    langSwitch: "বাংলা",
  },
  bn: {
    brand: "OP CHA",
    heading: "ফ্র্যাঞ্চাইজি পার্টনার হোন",
    sub: "আপনার তথ্য দিন — আমাদের বিডি টিম এক কর্মদিবসের মধ্যে আপনাকে কল করবে।",
    name: "পূর্ণ নাম",
    namePh: "যেমন আশরাফুল হাসান",
    phone: "ফোন / হোয়াটসঅ্যাপ",
    phonePh: "01XXXXXXXXX",
    location: "পছন্দের শহর / এলাকা (ঐচ্ছিক)",
    locationPh: "যেমন হাটিবান্ধা, জামালপুর…",
    occupation: "পেশা (ঐচ্ছিক)",
    occupationPh: "যেমন ব্যবসা, চাকরি…",
    submit: "সাবমিট করুন",
    submitting: "জমা হচ্ছে…",
    thanksTitle: "ধন্যবাদ! আপনার তথ্য আমরা পেয়েছি।",
    thanksBody: "আমাদের বিডি টিম এক কর্মদিবসের মধ্যে আপনাকে কল করবে। ফোন চালু রাখুন।",
    dupTitle: "আপনি ইতিমধ্যে নিবন্ধিত",
    dupBody: "এই নম্বরটি ইতিমধ্যে আমাদের কল তালিকায় আছে — আমাদের টিম শীঘ্রই যোগাযোগ করবে।",
    errInvalidPhone: "সঠিক বাংলাদেশি মোবাইল নম্বর দিন (01XXXXXXXXX)।",
    errGeneric: "জমা দেওয়া যায়নি। তথ্য দেখে আবার চেষ্টা করুন।",
    errRate: "অনেকবার সাবমিট হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।",
    required: "আবশ্যক",
    langSwitch: "English",
  },
} as const;

type Status = { kind: "idle" } | { kind: "error"; msg: string } | { kind: "ok"; dup: boolean };

export function PublicLeadForm() {
  const [pub, setPub] = useState<Pub>("en");
  const t = DICT[pub];
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [occupation, setOccupation] = useState("");
  const [honey, setHoney] = useState(""); // honeypot — humans never fill this
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [saving, setSaving] = useState(false);

  const done = status.kind === "ok";

  async function submit() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/opcha/public/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          phone,
          location: location || undefined,
          occupation: occupation || undefined,
          company: honey || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { duplicate?: boolean; error?: string }
        | null;
      if (res.status === 200) {
        setStatus({ kind: "ok", dup: Boolean(data?.duplicate) });
      } else if (data?.error === "invalid_phone") {
        setStatus({ kind: "error", msg: t.errInvalidPhone });
      } else if (res.status === 429) {
        setStatus({ kind: "error", msg: t.errRate });
      } else {
        setStatus({ kind: "error", msg: t.errGeneric });
      }
    } catch {
      setStatus({ kind: "error", msg: t.errGeneric });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      {/* language toggle */}
      <div className="flex items-center justify-end px-4 pt-3">
        <button
          type="button"
          onClick={() => setPub(pub === "en" ? "bn" : "en")}
          className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted"
        >
          {t.langSwitch}
        </button>
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-6">
        {/* brand */}
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-2xl font-bold text-white shadow-sm">
            OP
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{t.brand}</h1>
        </div>

        <Card>
          <CardContent className="p-5">
            {done ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                {status.kind === "ok" && status.dup ? (
                  <CheckCircle2 className="h-12 w-12 text-teal-600" aria-hidden />
                ) : (
                  <CheckCircle2 className="h-12 w-12 text-emerald-600" aria-hidden />
                )}
                <p className="text-lg font-semibold">
                  {status.kind === "ok" && status.dup ? t.dupTitle : t.thanksTitle}
                </p>
                <p className="max-w-xs text-sm text-muted-foreground">
                  {status.kind === "ok" && status.dup ? t.dupBody : t.thanksBody}
                </p>
                <Button
                  variant="outline"
                  className="mt-2"
                  onClick={() => {
                    setStatus({ kind: "idle" });
                    setName("");
                    setPhone("");
                    setLocation("");
                    setOccupation("");
                  }}
                >
                  {t.brand}
                </Button>
              </div>
            ) : (
              <>
                <h2 className="text-lg font-semibold leading-tight">{t.heading}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t.sub}</p>

                <form
                  className="mt-5 space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit();
                  }}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="pf-name">
                      {t.name} <span className="text-rose-600">*</span>
                    </Label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        id="pf-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t.namePh}
                        maxLength={80}
                        required
                        minLength={2}
                        className="h-12 pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="pf-phone">
                      {t.phone} <span className="text-rose-600">*</span>
                    </Label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        id="pf-phone"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t.phonePh}
                        inputMode="tel"
                        maxLength={40}
                        required
                        className="h-12 pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="pf-location">{t.location}</Label>
                    <div className="relative">
                      <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        id="pf-location"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder={t.locationPh}
                        maxLength={80}
                        className="h-12 pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="pf-occupation">{t.occupation}</Label>
                    <div className="relative">
                      <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        id="pf-occupation"
                        value={occupation}
                        onChange={(e) => setOccupation(e.target.value)}
                        placeholder={t.occupationPh}
                        maxLength={80}
                        className="h-12 pl-9"
                      />
                    </div>
                  </div>

                  {/* honeypot — visually hidden, aria-hidden */}
                  <input
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    name="company"
                    value={honey}
                    onChange={(e) => setHoney(e.target.value)}
                    className="absolute left-[-9999px] h-0 w-0 opacity-0"
                  />

                  {status.kind === "error" ? (
                    <p className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      {status.msg}
                    </p>
                  ) : null}

                  <Button type="submit" className="h-12 w-full text-base" disabled={saving}>
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        {t.submitting}
                      </>
                    ) : (
                      t.submit
                    )}
                  </Button>
                </form>
              </>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground/70">
          OP CHA · Cha Town Franchise · Dhaka HQ
        </p>
      </div>
    </div>
  );
}
