import type { D1Database } from "@cloudflare/workers-types";
import { z } from "zod";

const projection = z.object({ profile: z.object({
  businessName: z.string(),
  contact: z.object({ phone: z.string(), email: z.string().optional() }),
}) });

export async function getPublishedContact(db: D1Database, slug: string) {
  const row = await db.prepare(`SELECT pub.snapshot_json FROM slug_registry s
    JOIN business_pages p ON p.id = s.page_id
    JOIN businesses b ON b.id = p.business_id AND b.status = 'active'
    JOIN page_publications pub ON pub.id = p.published_publication_id AND pub.page_id = p.id
    WHERE s.slug = ? AND p.deleted_at IS NULL AND p.availability_state = 'available'`)
    .bind(slug).first<{ snapshot_json: string }>();
  if (!row) return null;
  const values = projection.parse(JSON.parse(row.snapshot_json)).profile;
  return { name: values.businessName, phone: values.contact.phone, email: values.contact.email };
}

export function escapeVCard(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/[;,]/g, "\\$&");
}

export function foldVCard(line: string): string {
  const encoder = new TextEncoder();
  let result = "";
  let length = 0;
  for (const character of line) {
    const size = encoder.encode(character).byteLength;
    if (length + size > 75) {
      result += "\r\n ";
      length = 1;
    }
    result += character;
    length += size;
  }
  return result;
}

export function contactFileResponse(contact: { name: string; phone: string; email?: string | undefined } | null): Response {
  if (!contact) return Response.json({ error: "contact_not_found" }, { status: 404 });
  const name = escapeVCard(contact.name);
  const fields = ["BEGIN:VCARD", "VERSION:3.0", `FN:${name}`, `N:;${name};;;`];
  if (contact.phone) fields.push(`TEL;TYPE=WORK:${escapeVCard(contact.phone)}`);
  if (contact.email) fields.push(`EMAIL;TYPE=WORK:${escapeVCard(contact.email)}`);
  fields.push("END:VCARD", "");
  return new Response(fields.map(foldVCard).join("\r\n"), { headers: {
    "content-type": "text/vcard; charset=utf-8",
    "content-disposition": 'attachment; filename="contact.vcf"',
    "cache-control": "no-store",
  } });
}
