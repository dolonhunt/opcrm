// OP CHA — meetings list + create (org module, task 2-c).
// GET  /api/opcha/meetings?page=1  → Paged<Meeting & { attendeeNames }> (any signed-in user)
// POST /api/opcha/meetings          → create (admin) + audit log.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { fail, ok, readJson } from "@/lib/opcha/http";
import { z } from "zod";
import { PAGE_SIZE, type ActionItem, type Meeting } from "@/lib/opcha/types";

type MeetingRow = NonNullable<Awaited<ReturnType<typeof db.opMeeting.findUnique>>>;

/** Row → Meeting DTO (dates to ISO, JSON columns parsed). */
function toMeeting(m: MeetingRow): Meeting {
  return {
    id: m.id,
    title: m.title,
    date: m.date.toISOString(),
    attendees: parseJsonArray(m.attendees),
    agenda: m.agenda,
    notes: m.notes,
    decisions: m.decisions,
    actionItems: parseActionItems(m.actionItems),
    createdById: m.createdById,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

function parseJsonArray(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function parseActionItems(raw: string): ActionItem[] {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.map((it) => ({
      text: typeof it?.text === "string" ? it.text : "",
      ownerId: typeof it?.ownerId === "string" ? it.ownerId : null,
      due: typeof it?.due === "string" ? it.due : null,
      taskId: typeof it?.taskId === "string" ? it.taskId : null,
    }));
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  try {
    await requireUser();
    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const [rows, total, lite] = await Promise.all([
      db.opMeeting.findMany({
        orderBy: { date: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      db.opMeeting.count(),
      usersLite(),
    ]);
    const items = rows.map((m) => ({
      ...toMeeting(m),
      attendeeNames: parseJsonArray(m.attendees).map((id) => lite.get(id)?.name ?? "—"),
    }));
    return ok({ items, total, page, pageSize: PAGE_SIZE });
  } catch (e) {
    return fail(e);
  }
}

const CreateBody = z.object({
  title: z.string().trim().min(2).max(120),
  date: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "invalid date"),
  attendees: z.array(z.string().min(1)).max(50).default([]),
  agenda: z.string().max(2000).nullish(),
});

export async function POST(req: Request) {
  try {
    const me = await requireUser(["admin"]);
    const body = CreateBody.parse(await readJson(req));
    const lite = await usersLite();
    // only known active users can be attendees; dedupe
    const attendees = [...new Set(body.attendees.filter((id) => lite.has(id)))];
    const meeting = await db.opMeeting.create({
      data: {
        title: body.title,
        date: new Date(body.date),
        attendees: JSON.stringify(attendees),
        agenda: body.agenda ? body.agenda : null,
        notes: null,
        decisions: null,
        actionItems: "[]",
        createdById: me.id,
      },
    });
    await db.opAuditLog.create({
      data: {
        entity: "meeting",
        entityId: meeting.id,
        action: "create",
        byId: me.id,
        diff: JSON.stringify([
          { field: "title", from: null, to: meeting.title },
          { field: "attendees", from: null, to: attendees.length },
        ]),
      },
    });
    return ok({
      meeting: {
        ...toMeeting(meeting),
        attendeeNames: attendees.map((id) => lite.get(id)?.name ?? "—"),
      },
    });
  } catch (e) {
    return fail(e);
  }
}
