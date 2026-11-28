// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env["ACCESS_TEST_DB_URL"];
if (url) {
  const target = new URL(url);
  if (target.hostname !== "127.0.0.1" || target.port !== "55452" || target.pathname !== "/access_test") throw new Error("Access tests require the isolated access_test database.");
}
const db = postgres(url ?? "postgres://nobody@127.0.0.1:55452/access_test", { onnotice: () => {} });
const user = "00000000-0000-4000-8000-000000000001";
const otherAdmin = "00000000-0000-4000-8000-000000000002";
describe.skipIf(!url)("verified administrator feature access", () => {
  beforeAll(async () => {
    await db.unsafe(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, is_anonymous boolean, email_confirmed_at timestamptz, phone_confirmed_at timestamptz);
      CREATE TABLE public.user_roles(user_id uuid, role text);
      CREATE TABLE public.beta_members(user_id uuid);
      CREATE TABLE public.subscriptions(user_id uuid, price_id text, environment text, status text, current_period_end timestamptz);
      CREATE TABLE public.profiles(id uuid PRIMARY KEY);
      CREATE TABLE public.coin_prices(action text PRIMARY KEY, coins integer NOT NULL);
      CREATE TABLE public.coin_wallets(user_id uuid PRIMARY KEY, balance integer NOT NULL, plan_balance integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE public.coin_ledger(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, delta integer NOT NULL, kind text NOT NULL, action text, ref text, refunded boolean NOT NULL DEFAULT false);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      INSERT INTO auth.users VALUES ('${user}', false, now(), NULL), ('${otherAdmin}', false, now(), NULL);
      INSERT INTO public.profiles VALUES ('${user}'), ('${otherAdmin}');
      INSERT INTO public.user_roles VALUES ('${user}', 'admin'), ('${otherAdmin}', 'admin');
      INSERT INTO public.coin_prices VALUES ('quick', 2);
      INSERT INTO public.coin_wallets(user_id, balance) VALUES ('${user}', 0), ('${otherAdmin}', 0);`);
    await db.unsafe(readFileSync("drizzle/migrations/0032_administrator_feature_access.sql", "utf8"));
    await db.unsafe(readFileSync("drizzle/migrations/0033_account_specific_unlimited_coins.sql", "utf8"));
  });
  afterAll(() => db.end());
  it("grants all Guildhall features to a verified administrator without a subscription", async () => {
    expect((await db`SELECT owner_tier(${user}::uuid) AS tier`)[0]?.["tier"]).toBe(3);
    expect(await db`SELECT * FROM subscriptions`).toHaveLength(0);
  });
  it("does not grant administrator features to unverified accounts", async () => {
    await db.begin(async tx => {
      await tx`UPDATE auth.users SET email_confirmed_at = NULL WHERE id = ${user}`;
      expect((await tx`SELECT owner_tier(${user}::uuid) AS tier`)[0]?.["tier"]).toBe(0);
      throw new Error("rollback fixture");
    }).catch(error => { if (error.message !== "rollback fixture") throw error; });
  });
  it("does not grant administrator features to anonymous accounts", async () => {
    await db.begin(async tx => {
      await tx`UPDATE auth.users SET is_anonymous = true WHERE id = ${user}`;
      expect((await tx`SELECT owner_tier(${user}::uuid) AS tier`)[0]?.["tier"]).toBe(0);
      throw new Error("rollback fixture");
    }).catch(error => { if (error.message !== "rollback fixture") throw error; });
  });
  it("preserves ordinary paid and free account tiers", async () => {
    await db.begin(async tx => {
      await tx`DELETE FROM user_roles WHERE user_id = ${user}`;
      expect((await tx`SELECT owner_tier(${user}::uuid) AS tier`)[0]?.["tier"]).toBe(0);
      await tx`INSERT INTO subscriptions VALUES (${user}, 'smith_monthly', 'live', 'active', now() + interval '1 month')`;
      expect((await tx`SELECT owner_tier(${user}::uuid, 'live') AS tier`)[0]?.["tier"]).toBe(1);
      expect((await tx`SELECT owner_tier(${user}::uuid, 'sandbox') AS tier`)[0]?.["tier"]).toBe(0);
      throw new Error("rollback fixture");
    }).catch(error => { if (error.message !== "rollback fixture") throw error; });
  });
  it("keeps the internal tier function unavailable to browser callers", async () => {
    expect((await db`SELECT has_function_privilege('authenticated', 'public.owner_tier(uuid,text)', 'execute') AS allowed`)[0]?.["allowed"]).toBe(false);
    expect((await db`SELECT has_function_privilege('anon', 'public.owner_tier(uuid,text)', 'execute') AS allowed`)[0]?.["allowed"]).toBe(false);
    expect((await db`SELECT has_function_privilege('service_role', 'public.owner_tier(uuid,text)', 'execute') AS allowed`)[0]?.["allowed"]).toBe(true);
  });
  it("lets only the explicitly exempt account spend with an empty wallet", async () => {
    await db.begin(async tx => {
      await tx`INSERT INTO unlimited_coin_accounts(user_id) VALUES (${user})`;
      expect((await tx`SELECT spend_coins(${user}, 'quick', 'exempt-test') AS id`)[0]?.["id"]).toBe("00000000-0000-0000-0000-000000000000");
      expect((await tx`SELECT balance FROM coin_wallets WHERE user_id=${user}`)[0]?.["balance"]).toBe(0);
      expect((await tx`SELECT count(*)::int AS count FROM coin_ledger`)[0]?.["count"]).toBe(0);
      throw new Error("rollback fixture");
    }).catch(error => { if (error.message !== "rollback fixture") throw error; });
  });
  it("does not extend the exemption to another administrator", async () => {
    await db.begin(async tx => {
      await tx`INSERT INTO unlimited_coin_accounts(user_id) VALUES (${user})`;
      expect((await tx`SELECT spend_coins(${otherAdmin}, 'quick', 'other-admin') AS id`)[0]?.["id"]).toBeNull();
      throw new Error("rollback fixture");
    }).catch(error => { if (error.message !== "rollback fixture") throw error; });
  });
  it("continues to debit non-exempt accounts normally", async () => {
    await db.begin(async tx => {
      await tx`UPDATE coin_wallets SET balance=5 WHERE user_id=${otherAdmin}`;
      const id = (await tx`SELECT spend_coins(${otherAdmin}, 'quick', 'ordinary-spend') AS id`)[0]?.["id"];
      expect(id).not.toBeNull();
      expect(id).not.toBe("00000000-0000-0000-0000-000000000000");
      expect((await tx`SELECT balance FROM coin_wallets WHERE user_id=${otherAdmin}`)[0]?.["balance"]).toBe(3);
      throw new Error("rollback fixture");
    }).catch(error => { if (error.message !== "rollback fixture") throw error; });
  });
  it("reports only the signed-in account's exemption without exposing the list", async () => {
    await db.begin(async tx => {
      await tx`INSERT INTO unlimited_coin_accounts(user_id) VALUES (${user})`;
      await tx`SELECT set_config('request.jwt.claim.sub', ${user}, true)`;
      expect((await tx`SELECT has_unlimited_coins() AS unlimited`)[0]?.["unlimited"]).toBe(true);
      await tx`SELECT set_config('request.jwt.claim.sub', ${otherAdmin}, true)`;
      expect((await tx`SELECT has_unlimited_coins() AS unlimited`)[0]?.["unlimited"]).toBe(false);
      throw new Error("rollback fixture");
    }).catch(error => { if (error.message !== "rollback fixture") throw error; });
    expect((await db`SELECT has_table_privilege('authenticated', 'public.unlimited_coin_accounts', 'select') AS allowed`)[0]?.["allowed"]).toBe(false);
    expect((await db`SELECT has_table_privilege('anon', 'public.unlimited_coin_accounts', 'select') AS allowed`)[0]?.["allowed"]).toBe(false);
  });
});