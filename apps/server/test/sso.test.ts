import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { loadAccount, moodleTokenViaSso, saveAccount } from "../src/services/sso.js";

const M = "https://moodle.example.org";
const CAS = "https://sso.example.org";
const IDP = "https://idp.example.org";
const USER = ["me", "students.example.org"].join("@");
const TOKEN = "0123456789abcdef0123456789abcdef";

/** Moodle → CAS chooser → SAML auto-post → IdP login form → SAML response → CAS → Moodle → launch. */
function fakeSso(log: string[]) {
  const html = (body: string, cookie?: string) =>
    new Response(`<html><body>${body}</body></html>`, { headers: { "content-type": "text/html", ...(cookie ? { "set-cookie": cookie } : {}) } });
  const go = (to: string, cookie?: string) => new Response(null, { status: 302, headers: { location: to, ...(cookie ? { "set-cookie": cookie } : {}) } });
  return (async (input: string | URL, init?: RequestInit) => {
    const u = new URL(String(input));
    const cookie = new Headers(init?.headers).get("cookie") ?? "";
    const body = init?.body ? new URLSearchParams(String(init.body)) : null;
    log.push(`${init?.method ?? "GET"} ${u.host}${u.pathname}`);
    if (u.href === `${M}/login/index.php?authCAS=CAS`) return go(`${CAS}/login?service=${encodeURIComponent(`${M}/login/index.php?authCAS=CAS`)}`);
    if (u.origin === CAS && u.pathname === "/login" && body?.get("SAMLResponse") === "ok")
      return go(`${M}/login/index.php?authCAS=CAS&ticket=ST-1`, "TGC=yes; Path=/");
    if (u.origin === CAS && u.pathname === "/login" && u.searchParams.get("client_name") === "Students")
      return html(
        `<form action="${IDP}/ls/" method="post"><input type="hidden" name="SAMLRequest" value="req"/><input type="hidden" name="RelayState" value="x"/><input type="submit" value="Continue"/></form>`,
      );
    if (u.origin === CAS && u.pathname === "/login")
      return html(`<input id="login" type="text"/>
        <a href="${CAS}/login?client_name=Staff" idpMailPattern="^.+@staff\\.example\\.org$">Staff</a>
        <a href="${CAS}/login?client_name=Students"
           idpMailPattern="^.+@(students\\.example\\.org)$">Students</a>`);
    if (u.origin === IDP && body?.get("SAMLRequest"))
      return html(
        `<form method="post" action="/ls/?id=1"><input id="u" name="UserName" type="email"/><input name="Password" type="password"/><input type="hidden" name="AuthMethod" value="FormsAuthentication"/><input type="checkbox" name="Kmsi" value="true"/></form>`,
      );
    if (u.origin === IDP && body?.has("Password")) {
      assert.equal(body.get("AuthMethod"), "FormsAuthentication");
      assert.equal(body.has("Kmsi"), false);
      if (body.get("UserName") !== USER || body.get("Password") !== "secret")
        return html(`<form method="post" action="/ls/?id=1"><input name="UserName" type="email"/><input name="Password" type="password"/></form>`);
      return html(`<form method="POST" action="${CAS}/login?client_name=Students"><input type="hidden" name="SAMLResponse" value="ok"/></form>`);
    }
    if (u.href === `${M}/login/index.php?authCAS=CAS&ticket=ST-1`) return go(`${M}/my/`, "MoodleSession=abc; Path=/; HttpOnly");
    if (u.href === `${M}/my/`) return html("dashboard");
    if (u.pathname === "/admin/tool/mobile/launch.php") {
      if (!cookie.includes("MoodleSession=abc")) return go(`${M}/login/index.php`);
      return go(`moodlemobile://token=${Buffer.from(`sig:::${TOKEN}:::priv`).toString("base64")}`);
    }
    return html("not found");
  }) as typeof fetch;
}

test("school login: chooser by e-mail, SAML forms, login form, then the Moodle app key", async () => {
  const log: string[] = [];
  const loc = await moodleTokenViaSso(M, { username: USER, password: "secret" }, fakeSso(log));
  assert.match(loc, /^moodlemobile:\/\/token=/);
  assert.ok(log.includes("POST idp.example.org/ls/"));
  await assert.rejects(moodleTokenViaSso(M, { username: USER, password: "wrong" }, fakeSso([])), /refused/);
});

test("school account is stored encrypted", () => {
  const db = openDatabase(":memory:");
  const dir = mkdtempSync(join(tmpdir(), "nocturne-sso-"));
  saveAccount(db, dir, { username: "me", password: "p@ss" });
  const raw = (db.prepare("SELECT value FROM app_state WHERE key = 'sso.account'").get() as { value: string }).value;
  assert.ok(!raw.includes("p@ss"));
  assert.deepEqual(loadAccount(db, dir), { username: "me", password: "p@ss" });
  saveAccount(db, dir, null);
  assert.equal(loadAccount(db, dir), null);
});
