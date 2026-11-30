import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { TEST_NOTE, at, cleanup, equipmentId, range, signInAs, sql, sqlNoTriggers, userId } from "./helpers";

const SUZUKI = "s.takahashi@mse.hokuto-u.ac.jp"; // test accounts, not the demo ones
const SATO = "p.nair@mse.hokuto-u.ac.jp";
const ADMIN = "t.hayashi@mse.hokuto-u.ac.jp";
const ADMIN2 = "y.yamamoto@mse.hokuto-u.ac.jp";

let suzuki: SupabaseClient<Database>;
let sato: SupabaseClient<Database>;
let admin: SupabaseClient<Database>;
let xrd: string;
let ids: Record<string, string>;

// Day 6 is past the seeded bookings and within every instrument's advance window.
const D = 6;

beforeAll(async () => {
  [suzuki, sato, admin] = await Promise.all([signInAs(SUZUKI), signInAs(SATO), signInAs(ADMIN)]);
  xrd = await equipmentId("XRD"); // 30-minute steps, 30 min – 3 h
  ids = { suzuki: await userId(SUZUKI), sato: await userId(SATO), admin: await userId(ADMIN), admin2: await userId(ADMIN2) };
});
afterEach(cleanup);
afterAll(cleanup);

function book(c: SupabaseClient<Database>, uid: string, eq: string, s: Date, e: Date) {
  return c.from("bookings").insert({ equipment_id: eq, user_id: uid, lab_id: "00000000-0000-0000-0000-000000000000", time_range: range(s, e), purpose_note: TEST_NOTE }).select("id").single();
}

describe("double-booking prevention (FR-4.4, NFR-7)", () => {
  it("two simultaneous requests for the same slot produce exactly one booking", async () => {
    for (let round = 0; round < 10; round++) {
      const s = at(D, 9 * 60 + round * 60);
      const e = at(D, 9 * 60 + round * 60 + 60);
      const results = await Promise.all([book(suzuki, ids.suzuki, xrd, s, e), book(sato, ids.sato, xrd, s, e)]);
      const ok = results.filter((r) => !r.error);
      const failed = results.filter((r) => r.error);
      expect(ok).toHaveLength(1);
      // Exclusion violation, or (under true concurrency) a deadlock abort of the loser.
      // Either way exactly one booking exists; the API retries deadlocks and answers 409.
      expect(["23P01", "40P01"]).toContain(failed[0].error?.code);
    }
    const [{ n }] = await sql<{ n: string }>(
      "select count(*) n from public.bookings where equipment_id = $1 and purpose_note = $2 and status = 'confirmed'", [xrd, TEST_NOTE]);
    expect(Number(n)).toBe(10);
  }, 30_000); // a deadlock abort waits for Postgres' deadlock_timeout (1 s) before resolving

  it("allows back-to-back bookings (half-open ranges)", async () => {
    expect((await book(suzuki, ids.suzuki, xrd, at(D, 600), at(D, 660))).error).toBeNull();
    expect((await book(sato, ids.sato, xrd, at(D, 660), at(D, 720))).error).toBeNull();
  });

  it("frees the slot immediately when a booking is cancelled (FR-4.5)", async () => {
    const { data } = await book(suzuki, ids.suzuki, xrd, at(D, 600), at(D, 660));
    expect((await book(sato, ids.sato, xrd, at(D, 600), at(D, 660))).error?.code).toBe("23P01");
    const { error } = await suzuki.from("bookings").update({ status: "cancelled" }).eq("id", data!.id);
    expect(error).toBeNull();
    expect((await book(sato, ids.sato, xrd, at(D, 600), at(D, 660))).error).toBeNull();
  });
});

describe("booking rules in the database (FR-4.3)", () => {
  it.each([
    ["shorter than the minimum", 600, 615, "BOOKING_TOO_SHORT"],
    ["longer than the maximum", 600, 600 + 210, "BOOKING_TOO_LONG"],
    ["off the slot step", 615, 675, "BOOKING_MISALIGNED"],
  ])("rejects a booking %s", async (_n, s, e, code) => {
    const { error } = await book(suzuki, ids.suzuki, xrd, at(D, s), at(D, e));
    expect(error?.code).toBe("P0001");
    expect(error?.message).toBe(code);
  });

  it("rejects a booking below the minimum length", async () => {
    const tube = await equipmentId("TF-1"); // 60-minute minimum
    const { error } = await book(suzuki, ids.suzuki, tube, at(D, 600), at(D, 630));
    expect(error?.message).toBe("BOOKING_TOO_SHORT");
    const tga = await equipmentId("TG-DSC"); // 30-min steps, 30-min minimum
    await sql("update public.equipment set min_slot_minutes = 60 where id = $1", [tga]);
    try {
      expect((await book(suzuki, ids.suzuki, tga, at(D, 600), at(D, 630))).error?.message).toBe("BOOKING_TOO_SHORT");
    } finally {
      await sql("update public.equipment set min_slot_minutes = 30 where id = $1", [tga]);
    }
  });

  it("rejects bookings in the past", async () => {
    const { error } = await book(suzuki, ids.suzuki, xrd, at(-1, 600), at(-1, 660));
    expect(error?.message).toBe("BOOKING_IN_PAST");
  });

  it("rejects equipment under maintenance and inactive equipment", async () => {
    const icp = await equipmentId("ICP-OES");
    const [before] = await sql<{ status: string; maintenance_until: Date | null }>(
      "select status, maintenance_until from public.equipment where id = $1", [icp]);
    await sql("update public.equipment set status = 'maintenance', maintenance_until = $2 where id = $1", [icp, at(3, 9 * 60)]);
    try {
      expect((await book(suzuki, ids.suzuki, icp, at(1, 600), at(1, 660))).error?.message).toBe("EQUIPMENT_MAINTENANCE");
      expect((await book(suzuki, ids.suzuki, icp, at(D, 600), at(D, 660))).error).toBeNull(); // after it ends
    } finally {
      await sql("update public.equipment set status = $2, maintenance_until = $3 where id = $1", [icp, before.status, before.maintenance_until]);
    }
    const spin = await equipmentId("SC-1");
    expect((await book(suzuki, ids.suzuki, spin, at(D, 600), at(D, 630))).error?.message).toBe("EQUIPMENT_INACTIVE");
  });

  it("rejects bookings further ahead than the instrument allows", async () => {
    const glove = await equipmentId("GB-1"); // 7 days ahead
    expect((await book(suzuki, ids.suzuki, glove, at(9, 600), at(9, 660))).error?.message).toBe("BOOKING_TOO_FAR_AHEAD");
  });
});

describe("started bookings (FR-4.6)", () => {
  async function startedBooking() {
    // Seed a running booking directly (the trigger would reject a past start).
    const now = Date.now();
    const s = new Date(Math.floor(now / 1_800_000) * 1_800_000 - 1_800_000);
    const e = new Date(s.getTime() + 3 * 3_600_000);
    const sem = await equipmentId("MF-1");
    const [r] = await sqlNoTriggers<{ id: string }>(
      `insert into public.bookings (lab_id, equipment_id, user_id, time_range, purpose_note)
       select lab_id, $1, $2, tstzrange($3, $4, '[)'), $5 from public.equipment where id = $1
       on conflict do nothing returning id`, [sem, ids.suzuki, s, e, TEST_NOTE]);
    return { id: r.id, s, e };
  }

  it("can be ended early but not moved or cancelled", async () => {
    const b = await startedBooking();
    const moved = await suzuki.from("bookings").update({ time_range: range(new Date(b.s.getTime() + 1_800_000), b.e) }).eq("id", b.id);
    expect(moved.error?.message).toBe("BOOKING_STARTED");
    const cancelled = await suzuki.from("bookings").update({ status: "cancelled" }).eq("id", b.id);
    expect(cancelled.error?.message).toBe("BOOKING_STARTED");
    const ended = await suzuki.from("bookings").update({ time_range: range(b.s, new Date()) }).eq("id", b.id).select("ends_at").single();
    expect(ended.error).toBeNull();
    expect(new Date(ended.data!.ends_at!).getTime()).toBeLessThan(b.e.getTime());
  });
});

describe("authorization (FR-1.3, NFR-4)", () => {
  it("members cannot change other members' bookings", async () => {
    const { data } = await book(sato, ids.sato, xrd, at(D, 600), at(D, 660));
    const { data: updated } = await suzuki.from("bookings").update({ status: "cancelled" }).eq("id", data!.id).select("id");
    expect(updated).toEqual([]); // RLS: invisible to the update
    const [row] = await sql<{ status: string }>("select status from public.bookings where id = $1", [data!.id]);
    expect(row.status).toBe("confirmed");
  });

  it("members cannot book on someone else's behalf; admins can cancel any booking", async () => {
    expect((await book(suzuki, ids.sato, xrd, at(D, 600), at(D, 660))).error?.code).toBe("42501");
    const { data } = await book(sato, ids.sato, xrd, at(D, 600), at(D, 660));
    const { error } = await admin.from("bookings").update({ status: "cancelled" }).eq("id", data!.id);
    expect(error).toBeNull();
  });

  it("members cannot add equipment or change their own role", async () => {
    const { error } = await suzuki.from("equipment").insert({ lab_id: (await sql("select id from public.labs"))[0].id, code: "X", name: { en: "X" } });
    expect(error?.code).toBe("42501");
    const role = await suzuki.from("users").update({ role: "admin" }).eq("id", ids.suzuki);
    expect(role.error?.message).toBe("FORBIDDEN");
    const lang = await suzuki.from("users").update({ preferred_language: "en" }).eq("id", ids.suzuki);
    expect(lang.error).toBeNull();
    await sql("update public.users set preferred_language = 'ja' where id = $1", [ids.suzuki]);
  });
});

describe("last admin (FR-6.4)", () => {
  it("cannot demote or deactivate the last active admin", async () => {
    try {
      expect((await admin.from("users").update({ role: "member" }).eq("id", ids.admin2)).error).toBeNull();
      const demote = await admin.from("users").update({ role: "member" }).eq("id", ids.admin);
      expect(demote.error?.message).toBe("LAST_ADMIN");
      const deactivate = await admin.from("users").update({ is_active: false }).eq("id", ids.admin);
      expect(deactivate.error?.message).toBe("LAST_ADMIN");
    } finally {
      await sql("update public.users set role = 'admin', is_active = true where id = any($1)", [[ids.admin, ids.admin2]]);
    }
  });
});
