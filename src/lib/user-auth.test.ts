// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { hashPassword, isHashed } from "./auth/password";
import { loginUser, logoutUser, passwordCandidates, registerUser } from "./user-auth";

const USERS = "setchi_users_v1";
const stored = () => JSON.parse(localStorage.getItem(USERS)!) as { username: string; password: string }[];

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("one password policy for register and login (exact as typed)", () => {
  it("passwordCandidates: exact first, trimmed only as the legacy fallback", () => {
    expect(passwordCandidates("abc123")).toEqual(["abc123"]);
    expect(passwordCandidates(" abc123 ")).toEqual([" abc123 ", "abc123"]);
  });
  it("a password with surrounding spaces registers and logs in with the SAME value", async () => {
    expect((await registerUser("ali", " secret1 ")).ok).toBe(true);
    logoutUser();
    expect((await loginUser("ali", " secret1 ")).ok).toBe(true);
    expect((await loginUser("ali", "wrong-pass")).ok).toBe(false);
  });
  it("a password that is only whitespace, or shorter than the minimum, is rejected", async () => {
    expect((await registerUser("bob", "        ")).ok).toBe(false);
    expect((await registerUser("bob", "abc")).ok).toBe(false);
    expect(localStorage.getItem(USERS)).toBeNull();
  });
  it("BACKWARD COMPATIBLE: an account created by the old code (trimmed hash) still logs in with the original padded input", async () => {
    localStorage.setItem(USERS, JSON.stringify([{ username: "old", password: await hashPassword("legacy123"), displayName: "Old", createdAt: 1 }]));
    expect((await loginUser("old", "legacy123")).ok).toBe(true);
    expect((await loginUser("old", "legacy123 ")).ok).toBe(true); // mobile keyboard trailing space
    expect((await loginUser("old", "Legacy123")).ok).toBe(false); // nothing looser than trimming
  });
  it("legacy plaintext accounts are upgraded to a hash of the value that matched", async () => {
    localStorage.setItem(USERS, JSON.stringify([{ username: "plain", password: "plain123", displayName: "P", createdAt: 1 }]));
    expect((await loginUser("plain", "plain123 ")).ok).toBe(true);
    expect(isHashed(stored()[0].password)).toBe(true);
    expect((await loginUser("plain", "plain123")).ok).toBe(true);
  });
  it("username normalisation is the same on both sides (@, case, spaces) and duplicates are refused", async () => {
    expect((await registerUser(" @Sara ", "secret1")).ok).toBe(true);
    expect((await registerUser("sara", "secret2")).ok).toBe(false);
    expect((await loginUser("SARA", "secret1")).ok).toBe(true);
  });
});
