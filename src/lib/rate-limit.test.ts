import { describe, expect, it } from "vitest";
import { clientIp, rateKey, retryAfter } from "@/lib/rate-limit";

const IP = "203.0.113.42";

describe("rateKey", () => {
  it("gives the same key for the same IP", () => {
    expect(rateKey("login", IP, "salt")).toBe(rateKey("login", IP, "salt"));
  });

  it("never contains the IP", () => {
    const key = rateKey("login", IP, "salt");
    expect(key).not.toContain(IP);
    expect(key).not.toContain("203.0.113");
    expect(key).toMatch(/^login:[0-9a-f]{64}$/);
  });

  it("differs by IP, by name and by salt", () => {
    const key = rateKey("login", IP, "salt");
    expect(rateKey("login", "203.0.113.43", "salt")).not.toBe(key);
    expect(rateKey("signup", IP, "salt")).not.toBe(key);
    expect(rateKey("login", IP, "other salt")).not.toBe(key);
  });
});

describe("clientIp", () => {
  it("takes the first address of x-forwarded-for, else x-real-ip", () => {
    expect(
      clientIp(new Headers({ "x-forwarded-for": `${IP}, 10.0.0.1` })),
    ).toBe(IP);
    expect(clientIp(new Headers({ "x-real-ip": IP }))).toBe(IP);
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("retryAfter", () => {
  it("is the time left in the window", () => {
    expect(retryAfter(600, 1_000_000 * 1000)).toBe(600 - (1_000_000 % 600));
    expect(retryAfter(3600, 3600 * 1000)).toBe(3600);
  });
});
