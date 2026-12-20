import { describe, expect, it } from "vitest";
import { scoreContent, SPAM_THRESHOLD } from "../spam";

const cleanMessage = "سلام، برای تست درایو خودرو وقت دارید؟ فردا صبح آزادم و می‌توانم بیایم.";

describe("scoreContent", () => {
  it("scores a normal enquiry as zero", () => {
    expect(scoreContent({ name: "مریم", email: "maryam@example.com", message: cleanMessage })).toEqual(
      { score: 0, reasons: [], isSpam: false },
    );
  });

  it("adds three points for three or more links", () => {
    const result = scoreContent({
      name: "a",
      email: "a@b.co",
      message: "http://a.co http://b.co http://c.co توضیح",
    });
    expect(result.score).toBe(3);
    expect(result.reasons).toContain("links");
  });

  it("adds one point for two links and none for a single link", () => {
    expect(
      scoreContent({ name: "a", email: "a@b.co", message: "http://a.co http://b.co توضیح کامل" }).score,
    ).toBe(1);
    expect(
      scoreContent({ name: "a", email: "a@b.co", message: "http://a.co توضیح کامل درباره خودرو" })
        .reasons,
    ).not.toContain("links");
  });

  it("adds two points per suspicious term in the message", () => {
    const result = scoreContent({
      name: "a",
      email: "a@b.co",
      message: "We offer casino bonus to everyone in the city.",
    });
    expect(result.score).toBe(2);
    expect(result.reasons).toContain("suspicious-terms");
  });

  it("also scans the subject line", () => {
    const result = scoreContent({
      name: "a",
      email: "a@b.co",
      subject: "SEO service",
      message: cleanMessage,
    });
    expect(result.score).toBe(2);
  });

  it("caps the suspicious-term score at six", () => {
    const result = scoreContent({
      name: "a",
      email: "a@b.co",
      message: "casino crypto bitcoin viagra loan",
    });
    expect(result.score).toBe(6);
    expect(result.isSpam).toBe(true);
  });

  it("counts Persian suspicious terms", () => {
    expect(
      scoreContent({ name: "a", email: "a@b.co", message: "کازینو و شرط‌بندی برای همه" }).score,
    ).toBe(4);
  });

  it("adds two points for two or more email addresses in the message", () => {
    expect(
      scoreContent({
        name: "a",
        email: "a@b.co",
        message: "Write to a@b.co or b@c.co for the full price list today.",
      }).score,
    ).toBe(2);
  });

  it("adds two points for shouting in Latin script", () => {
    const result = scoreContent({
      name: "a",
      email: "a@b.co",
      message: "THIS IS A VERY LOUD MESSAGE THAT SHOUTS AT EVERYONE IN CAPS",
    });
    expect(result.score).toBe(2);
    expect(result.reasons).toContain("uppercase");
  });

  it("ignores mixed case when most letters are lowercase", () => {
    expect(
      scoreContent({
        name: "a",
        email: "a@b.co",
        message: "THIS IS a very mixed message with enough lower case letters",
      }).score,
    ).toBe(0);
  });

  it("adds one point for ten or more identical characters in a row", () => {
    expect(
      scoreContent({ name: "a", email: "a@b.co", message: "aaaaaaaaaa hello there friend of mine" })
        .reasons,
    ).toContain("repeated-chars");
  });

  it("adds one point when the email local part has a six-digit run", () => {
    expect(
      scoreContent({ name: "a", email: "user123456@example.com", message: cleanMessage }).reasons,
    ).toContain("numeric-email");
  });

  it("adds one point for a message shorter than twenty-five characters", () => {
    expect(scoreContent({ name: "a", email: "a@b.co", message: "کوتاه" }).reasons).toContain(
      "short-message",
    );
  });

  it("marks spam exactly at the threshold", () => {
    const result = scoreContent({
      name: "a",
      email: "user123456@example.com",
      message: "http://a.co http://b.co http://c.co کازینو",
    });
    expect(SPAM_THRESHOLD).toBe(6);
    expect(result.score).toBe(6);
    expect(result.isSpam).toBe(true);
  });
});
