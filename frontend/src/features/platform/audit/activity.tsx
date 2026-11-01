import React from "react";
import { humanize, permissionLabel } from "../admins/permission-labels";
const names: Record<string, string> = {
  PLATFORM_LOGIN: "Signed in",
  PLATFORM_LOGOUT: "Signed out",
  PLATFORM_ADMIN_CREATED: "Admin account created",
  PLATFORM_ADMIN_UPDATED: "Admin account updated",
  PLATFORM_ADMIN_PERMISSIONS_UPDATED: "Admin permissions updated",
  ORGANISATION_CREATED: "Organization created",
  ORGANISATION_UPDATED: "Organization updated",
  ORGANISATION_VERIFICATION_APPROVE: "Organization verified",
  ORGANISATION_VERIFIED: "Organization verified",
  ORGANISATION_VERIFICATION_REJECT: "Verification rejected",
  ORGANISATION_VERIFICATION_REJECTED: "Verification rejected",
  ORGANISATION_VERIFICATION_REQUEST_INFO: "More information requested",
  ORGANISATION_VERIFICATION_INFORMATION_REQUESTED: "More information requested",
  ORGANISATION_SUSPENDED: "Organization suspended",
  ORGANISATION_REACTIVATED: "Organization reactivated",
};
export const activityLabel = (action: string) =>
  names[action] ||
  humanize(action || "Activity").replace(/organisation/gi, "organization");
export const actorLabel = (row: any) =>
  [row.actor?.firstName, row.actor?.lastName].filter(Boolean).join(" ") ||
  row.actor?.email ||
  humanize(row.actorRole || "System");
export const targetLabel = (row: any) =>
  row.organisation?.name ||
  row.metadata?.name ||
  row.metadata?.email ||
  humanize(row.entityType || "Platform");
export function ReadableValue({
  value,
  name = "",
}: {
  value: any;
  name?: string;
}) {
  if (value == null || value === "")
    return <span className="text-muted">Not provided</span>;
  if (typeof value === "boolean") return <span>{value ? "Yes" : "No"}</span>;
  if (Array.isArray(value))
    return value.length ? (
      <ul className="audit-values">
        {value.map((item, i) => (
          <li key={i}>
            <ReadableValue value={item} name={name} />
          </li>
        ))}
      </ul>
    ) : (
      <span>None</span>
    );
  if (typeof value === "object")
    return (
      <dl className="audit-details">
        {Object.entries(value).map(([key, item]) => (
          <div key={key}>
            <dt>{humanize(key)}</dt>
            <dd>
              <ReadableValue value={item} name={key} />
            </dd>
          </div>
        ))}
      </dl>
    );
  const text = String(value);
  return (
    <span>
      {text.startsWith("platform.")
        ? permissionLabel(text)
        : /^[A-Z][A-Z_]+$/.test(text)
          ? humanize(text)
          : text}
    </span>
  );
}

export const FIELD_LABELS: Record<string, string> = {
  priceCents: "Price",
  tokenAmount: "Token amount",
  billingCycle: "Billing cycle",
  isActive: "Active",
  name: "Plan name",
  description: "Description",
  currency: "Currency",
  features: "Features",
  sortOrder: "Sort order",
};

export function formatChangeValue(key: string, val: any, currency = "USD"): string {
  if (val == null || val === "") return "None";
  if (key === "priceCents") {
    const num = Number(val);
    if (!isNaN(num)) {
      try {
        return new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: String(currency || "USD").toUpperCase(),
        }).format(num / 100);
      } catch {
        return `$${(num / 100).toFixed(2)}`;
      }
    }
  }
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (Array.isArray(val)) {
    if (!val.length) return "None";
    return val.join(", ");
  }
  if (key === "billingCycle" && typeof val === "string") {
    return humanize(val);
  }
  return String(val);
}

export function AuditChangesList({
  changes,
  currency = "USD",
}: {
  changes: Record<string, { from: any; to: any }>;
  currency?: string;
}) {
  const entries = Object.entries(changes || {});
  if (!entries.length) {
    return <p className="text-muted">No fields were modified.</p>;
  }

  return (
    <dl className="audit-details">
      {entries.map(([key, change]) => {
        const label = FIELD_LABELS[key] || humanize(key);
        const fromStr = formatChangeValue(key, change?.from, currency);
        const toStr = formatChangeValue(key, change?.to, currency);
        return (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              <span className="text-muted">{fromStr}</span>
              <span className="mx-2 text-muted" aria-hidden="true">→</span>
              <span className="font-semibold text-ink">{toStr}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
