import { OpchaApp } from "@/components/app/opcha/opcha-app";

/**
 * OP CHA — Franchise Operations CRM (per OP_CHA_Final_Build_Spec v1.0).
 * Standalone deployment: the CRM is the root app ("/"). It owns its data
 * (Op* tables), APIs (/api/opcha) and UI (components/app/opcha).
 */
export default function Home() {
  return <OpchaApp />;
}
