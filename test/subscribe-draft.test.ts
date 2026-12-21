import { describe, expect, it, beforeEach } from "vitest";
import {
  getSubscribeDraft,
  saveSubscribeDraft,
  clearSubscribeDraft,
} from "@/app/subscribe/SubscribeCardFlow";

describe("subscribe draft storage", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("saves and restores plan ID, deposit amount, and referral code", () => {
    saveSubscribeDraft({
      planId: 1,
      depositAmount: "25.5",
      referralCode: "REF123",
    });

    const draft = getSubscribeDraft(1);
    expect(draft).toEqual({
      planId: 1,
      depositAmount: "25.5",
      referralCode: "REF123",
    });
  });

  it("clears the draft on explicit discard or successful subscription", () => {
    saveSubscribeDraft({
      planId: 1,
      depositAmount: "10",
      referralCode: "DISCOUNT",
    });

    expect(getSubscribeDraft(1)).not.toBeNull();
    clearSubscribeDraft(1);
    expect(getSubscribeDraft(1)).toBeNull();
  });

  it("does not include or store wallet address", () => {
    saveSubscribeDraft({
      planId: 1,
      depositAmount: "10",
      referralCode: "",
    });

    const raw = sessionStorage.getItem("payflow_subscribe_draft_1");
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw as string);
    expect(parsed).not.toHaveProperty("walletAddress");
    expect(parsed).not.toHaveProperty("address");
  });
});
