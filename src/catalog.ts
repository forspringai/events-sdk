// The first event types (DESIGN.md §2). A field is added, never renamed or removed; a breaking change is a
// new type version. Private fields carry a PrivateRef in `data`, so their schema is the ref's.
import type { EventType } from "./types.js";

const str = { type: "string", minLength: 1, maxLength: 500 } as const;
const optStr = { type: "string", maxLength: 500 } as const;
const privateRef = {
  type: "object",
  properties: { ref: { type: "string", minLength: 1, maxLength: 2000 }, expires: { type: "string", minLength: 1 } },
  required: ["ref", "expires"],
  additionalProperties: false,
} as const;

const object = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });

// A DataSpring watch that fired or cleared (hub read 14 Dec, fault 8l7): ids and counts only. The metric's VALUE
// and its previous value never travel in the org-wide log: each is an optional PrivateRef that resolves at DataSpring
// for a reader who may see the metric. (Nothing publishes this type yet, so the earlier shape with `value` as a
// required number is replaced, not versioned.)
const watch = object(
  {
    watch: str,
    title: optStr,
    metric: optStr,
    level: optStr,
    window: optStr,
    grain: optStr,
    board_id: optStr,
    run_id: optStr,
    row: optStr,
    count: { type: "integer", minimum: 0 },
    link: { type: "string", maxLength: 2000 },
    value: privateRef,
    previous: privateRef,
  },
  ["watch"],
);

// A new mail in a connected Microsoft 365 mailbox (the m365-intake connector). The body and the attachments' contents
// never travel: the body is a PrivateRef, and each attachment has a ref (or null when too large to store).
const nullableRef = { ...privateRef, type: ["object", "null"] } as const;
const m365Mail = object(
  {
    mailbox: str,
    from_address: optStr,
    from_domain: optStr,
    has_attachment: { type: "boolean" },
    subject: optStr,
    received_at: str,
    message_id_hash: { type: "string", minLength: 1, maxLength: 128 },
    attachments: {
      type: "array",
      maxItems: 100,
      items: object({ name: optStr, size: { type: "number", minimum: 0 }, sha256: { type: ["string", "null"], maxLength: 64 }, ref: nullableRef }, ["name", "size", "sha256", "ref"]),
    },
    body: privateRef,
  },
  ["mailbox", "from_address", "from_domain", "has_attachment", "received_at", "message_id_hash", "attachments", "body"],
);

// A mail kept by mail-in (inbound mail as a platform feature: <name>.<org>@in.forspring.ai, catch-all). Everything a
// person wrote is private: the subject, the body, the raw .eml and the attachments (one ref to a JSON manifest of
// {name, size, sha256, content_type, ref}, since names can be personal). Only routing facts stay public.
const mailReceived = object(
  {
    address: str,
    from_address: optStr,
    from_domain: optStr,
    has_attachment: { type: "boolean" },
    attachment_count: { type: "integer", minimum: 0, maximum: 100 },
    received_at: str,
    message_id_hash: { type: "string", minLength: 1, maxLength: 128 },
    // 0.4.0: false when the sender is not on the address's allow-list but the mail was kept via one of the customer's
    // open inboxes (e.g. orders@): flag it, never auto-process; its from_* fields are then unverified. Optional:
    // 0.3.0 events lack it.
    sender_known: { type: "boolean" },
    subject: privateRef,
    body: privateRef,
    eml: privateRef,
    attachments: privateRef,
  },
  ["address", "from_address", "from_domain", "has_attachment", "attachment_count", "received_at", "message_id_hash", "subject", "body", "eml", "attachments"],
);

export const CATALOG: readonly EventType[] = [
  {
    type: "sitespring.form.submitted",
    source: "sitespring",
    schema: object({ site: str, form: str, submission: str, fields: privateRef, consent: object({ given: { type: "boolean" }, version: str, at: str }, ["given"]) }, ["site", "form", "submission", "fields"]),
    filterable: ["site", "form"],
    private: ["fields"],
  },
  {
    type: "appspring.record.changed",
    source: "appspring",
    schema: object(
      {
        object: str,
        id: str,
        change: { type: "string", enum: ["created", "updated", "transitioned", "deleted"] },
        fieldNames: { type: "array", items: str, maxItems: 500 },
        from: optStr,
        to: optStr,
      },
      ["object", "id", "change"],
    ),
    filterable: ["object", "change", "from", "to"],
    private: [],
  },
  {
    type: "appspring.approval.decided",
    source: "appspring",
    schema: object(
      { object: str, record: str, action: str, decision: { type: "string", enum: ["approved", "rejected"] }, request: str },
      ["object", "record", "action", "decision", "request"],
    ),
    filterable: ["object", "action", "decision"],
    private: [],
  },
  {
    type: "dataspring.watch.fired",
    source: "dataspring",
    schema: watch,
    filterable: ["watch", "grain"],
    private: ["value", "previous"],
  },
  {
    type: "dataspring.watch.cleared",
    source: "dataspring",
    schema: watch,
    filterable: ["watch", "grain"],
    private: ["value", "previous"],
  },
  {
    type: "m365.mail.received",
    source: "connector:m365",
    schema: m365Mail,
    filterable: ["mailbox", "from_address", "from_domain", "has_attachment"],
    private: ["body"],
  },
  {
    type: "mail.received",
    source: "mail-in",
    schema: mailReceived,
    filterable: ["address", "from_address", "from_domain", "has_attachment", "sender_known"],
    private: ["subject", "body", "eml", "attachments"],
  },
];

export function eventType(name: string): EventType | undefined {
  return CATALOG.find((t) => t.type === name);
}
