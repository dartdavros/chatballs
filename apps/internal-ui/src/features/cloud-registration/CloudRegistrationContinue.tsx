// Кадр 07 набора «Регистрация и письмо»: адрес и аккаунт подтверждены,
// приложение ждёт готовности рабочего пространства и уводит на его страницу.
//
// Подтверждение делает служебный модуль регистрации. Пока он не вернул
// маршрут, показывается ожидание: повторно открывать письмо не нужно.
import { useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { confirmRegistration, registrationFailure, type RegistrationLink, resumeRegistration } from "./model";
import { RegistrationChecking, RegistrationRefusal, RegistrationWaiting } from "./RegistrationFrames";

/** Как часто перепроверяем готовность рабочего пространства. */
const WAIT_INTERVAL_MS = 2000;

type Status = "checking" | "invalid" | "unavailable" | "waiting";

export function CloudRegistrationContinue({ link, alreadyConfirmed, onSignIn, onFinished }: {
  link: RegistrationLink;
  /** Пароль уже задан на этом экране: повторное подтверждение не требуется. */
  alreadyConfirmed?: boolean;
  /** Сессия принадлежит другому аккаунту: выйти и войти владельцем. */
  onSignIn: () => void;
  onFinished: (nextPath: string) => void;
}) {
  const [status, setStatus] = useState<Status>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    setStatus("checking");

    const fail = (caught: unknown) => {
      if (!active) return;
      const failure = registrationFailure(caught instanceof ApiError ? caught.status : 0);
      // Чужой аккаунт в сессии подтвердить регистрацию не может: экран отказа
      // предлагает войти владельцем.
      setStatus(failure === "unavailable" ? "unavailable" : "invalid");
    };

    const wait = () => {
      setStatus("waiting");
      const poll = async () => {
        try {
          const step = await resumeRegistration(link.registrationId);
          if (!active) return;
          if (step.nextPath) { onFinished(step.nextPath); return; }
          timer = window.setTimeout(() => void poll(), WAIT_INTERVAL_MS);
        } catch (caught: unknown) {
          if (!active) return;
          // Кратковременный сбой службы регистрации не отменяет ожидание:
          // ссылка уже подтверждена, и готовность обязательно придёт.
          if (registrationFailure(caught instanceof ApiError ? caught.status : 0) === "unavailable") {
            timer = window.setTimeout(() => void poll(), WAIT_INTERVAL_MS);
            return;
          }
          fail(caught);
        }
      };
      timer = window.setTimeout(() => void poll(), WAIT_INTERVAL_MS);
    };

    const start = async () => {
      if (alreadyConfirmed) { wait(); return; }
      try {
        const step = await confirmRegistration(link);
        if (!active) return;
        if (step.nextPath) { onFinished(step.nextPath); return; }
        wait();
      } catch (caught: unknown) {
        // Ссылка уже погашена — это не отказ: продолжение берётся из сессии.
        if (caught instanceof ApiError && caught.status === 404) { wait(); return; }
        fail(caught);
      }
    };

    void start();
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, [link, alreadyConfirmed, attempt, onFinished]);

  if (status === "checking") return <RegistrationChecking />;
  if (status === "waiting") return <RegistrationWaiting />;
  return (
    <RegistrationRefusal
      kind={status}
      onRetry={() => setAttempt((value) => value + 1)}
      onSignIn={status === "invalid" ? onSignIn : undefined}
    />
  );
}
