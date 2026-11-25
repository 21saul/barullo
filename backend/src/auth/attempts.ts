// Límite de intentos fallidos por clave, en memoria del proceso: en el inicio de sesión, el correo normalizado junto con la IP (nunca la cuenta entera); en el
// cambio de contraseña, el id del usuario.
// Ventana deslizante: una clave está bloqueada mientras tenga `max` fallos con menos de `windowMs` de antigüedad.
// El reloj lo pone quien llama (`now`), para que las pruebas puedan moverlo.

export type AttemptLimiter = {
  isBlocked(key: string, now: Date): boolean;
  fail(key: string, now: Date): void;
  reset(key: string): void;
};

const DEFAULT_MAX_KEYS = 10_000;

export function createAttemptLimiter(options: { max: number; windowMs: number; maxKeys?: number }): AttemptLimiter {
  const { max, windowMs, maxKeys = DEFAULT_MAX_KEYS } = options;
  if (!Number.isInteger(max) || max < 1) throw new RangeError("createAttemptLimiter: max tiene que ser un entero mayor que 0.");
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new RangeError("createAttemptLimiter: windowMs tiene que ser mayor que 0.");
  if (!Number.isInteger(maxKeys) || maxKeys < 1) throw new RangeError("createAttemptLimiter: maxKeys tiene que ser un entero mayor que 0.");

  /** Por clave, los instantes (ms) de sus últimos fallos, del más antiguo al más reciente. El Map va por antigüedad de uso. */
  const failures = new Map<string, number[]>();
  let lastSweepMs = Number.NEGATIVE_INFINITY;

  const recent = (times: readonly number[], nowMs: number): number[] => times.filter((time) => nowMs - time < windowMs);

  /** Quita los fallos caducados y las claves que se quedan sin ninguno. */
  function sweep(nowMs: number): void {
    for (const [key, times] of failures) {
      const kept = recent(times, nowMs);
      if (kept.length === 0) failures.delete(key);
      else failures.set(key, kept);
    }
    lastSweepMs = nowMs;
  }

  return {
    isBlocked(key, now) {
      const times = failures.get(key);
      return times !== undefined && recent(times, now.getTime()).length >= max;
    },

    fail(key, now) {
      const nowMs = now.getTime();
      if (nowMs - lastSweepMs >= windowMs) sweep(nowMs);
      const times = [...recent(failures.get(key) ?? [], nowMs), nowMs].slice(-max);
      // Se vuelve a insertar al final: el primero del Map es siempre el que lleva más tiempo sin fallar.
      failures.delete(key);
      if (failures.size >= maxKeys) sweep(nowMs);
      while (failures.size >= maxKeys) {
        const oldest = failures.keys().next();
        if (oldest.done) break;
        failures.delete(oldest.value);
      }
      failures.set(key, times);
    },

    reset(key) {
      failures.delete(key);
    },
  };
}
