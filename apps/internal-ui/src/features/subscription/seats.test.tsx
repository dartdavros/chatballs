import { setCurrentLanguage } from "@chatballs/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";

import type { SeatOccupant } from "../../types";
import { SeatSelection } from "./SeatSelection";

// Кадр 22 «Кому сохранить места»: выбранным места остаются, остальные названы
// поимённо, свободные места посчитаны (seats.css макета).
const PEOPLE: SeatOccupant[] = [
  { membership_id: 11, name: "Дмитрий Орлов", role: "EMPLOYEE", status: "active" },
  { membership_id: 12, name: "Сергей Крылов", role: "EMPLOYEE", status: "active" },
  { membership_id: 13, name: "Ольга Титова", role: "EMPLOYEE", status: "invited" },
  { membership_id: 14, name: "Павел Зайцев", role: "SUPERVISOR", status: "blocked" },
];

function render(chosen: number[], seats: number): string {
  return renderToStaticMarkup(<SeatSelection occupants={PEOPLE} seats={seats} chosen={chosen}
    effectiveOn="2027-01-03T12:00:00Z" onToggle={() => undefined} />);
}

describe("выбор сохраняемых мест", () => {
  beforeEach(() => setCurrentLanguage("ru"));

  it("показывает счётчик, кто остаётся без места и свободные места", () => {
    const markup = render([11], 3);
    expect(markup).toContain("Кому сохранить места");
    expect(markup).toContain("Выбрано 1 из 3");
    expect(markup).toContain("Без места с этой даты: Сергей Крылов, Ольга Титова, Павел Зайцев.");
    expect(markup).toContain("Свободных мест после изменения: 2.");
  });

  it("называет статус каждого сотрудника, включая приглашённого и заблокированного", () => {
    const markup = render([11, 12, 13], 3);
    expect(markup).toContain("Активен");
    expect(markup).toContain("Приглашён");
    expect(markup).toContain("Заблокирован");
  });

  it("запрещает добавлять места сверх нового количества", () => {
    const markup = render([11, 12, 13], 3);
    expect(markup.match(/ant-checkbox-wrapper-disabled/g)?.length).toBe(1);
    expect(markup).toContain("Павел Зайцев");
  });

  it("не показывает свободные места, когда выбраны все", () => {
    expect(render([11, 12], 2)).not.toContain("Свободных мест после изменения");
  });
});
