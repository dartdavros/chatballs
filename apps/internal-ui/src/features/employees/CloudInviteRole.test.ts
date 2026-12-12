import { describe, expect, it } from "vitest";
import { hasInviteSeat } from "./CloudInviteRole";

describe("Первый доступ в облаке", () => {
  it("закрывает рабочую роль без свободного места и до получения условий", () => {
    expect(hasInviteSeat("EMPLOYEE", null)).toBe(false);
    expect(hasInviteSeat("EMPLOYEE", 0)).toBe(false);
    expect(hasInviteSeat("EMPLOYEE", 1)).toBe(true);
  });

  it("не требует рабочего места для администратора", () => {
    expect(hasInviteSeat("ADMIN", 0)).toBe(true);
    expect(hasInviteSeat("ADMIN", null)).toBe(true);
  });
});
