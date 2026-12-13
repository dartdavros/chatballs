import { describe, expect, it } from "vitest";

import { registrationBody, registrationFailure, registrationLink } from "./model";

// Ссылка из письма: #<registration_id>.<token>. Разбор важен на границе: ошибка
// здесь отправила бы в модуль регистрации мусор вместо ссылки, и человек увидел
// бы «ссылка не подходит» на действующем письме.
const TOKEN = "A".repeat(43);
const ID = "8f14e45f-ceea-467f-9ae1-6a2eb0d2a3d4";

describe("ссылка продолжения регистрации", () => {
  it("передаёт поля Link и Signup в формате API, включая пароль только при создании аккаунта", () => {
    const link = registrationLink(`#${ID}.${TOKEN}`)!;
    const expected = { registration_id: ID, token: TOKEN };
    expect(JSON.parse(registrationBody(link))).toStrictEqual(expected);
    expect(JSON.parse(registrationBody(link, "a b!"))).toStrictEqual({ ...expected, password: "a b!" });
  });

  it("читает идентификатор и секрет из хеша", () => {
    expect(registrationLink(`#${ID}.${TOKEN}`)).toEqual({ registrationId: ID, token: TOKEN });
  });

  it("принимает адрес без решётки и приводит идентификатор к нижнему регистру", () => {
    expect(registrationLink(`${ID.toUpperCase()}.${TOKEN}`)).toEqual({ registrationId: ID, token: TOKEN });
  });

  it("не принимает неполную, лишнюю и испорченную ссылку", () => {
    expect(registrationLink("")).toBeNull();
    expect(registrationLink("#")).toBeNull();
    expect(registrationLink(`#${ID}`)).toBeNull();
    expect(registrationLink(`#${ID}.${TOKEN}x`)).toBeNull();
    expect(registrationLink(`#${ID}.${TOKEN.slice(1)}`)).toBeNull();
    expect(registrationLink(`#${ID.slice(1)}.${TOKEN}`)).toBeNull();
    expect(registrationLink(`#${ID}.${TOKEN}!`)).toBeNull();
  });
});

describe("исход проверки ссылки", () => {
  it("истёкшую и использованную ссылку не различает", () => {
    expect(registrationFailure(404)).toBe("invalid");
  });

  it("чужую сессию называет отдельно: её лечит вход владельцем", () => {
    expect(registrationFailure(409)).toBe("signed_in_as_another");
  });

  it("сбой сервиса не выдаёт за негодную ссылку", () => {
    expect(registrationFailure(400)).toBe("unavailable");
    expect(registrationFailure(503)).toBe("unavailable");
    expect(registrationFailure(500)).toBe("unavailable");
    expect(registrationFailure(0)).toBe("unavailable");
  });
});
