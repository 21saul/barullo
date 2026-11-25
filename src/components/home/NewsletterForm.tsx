"use client";

import { useActionState, useState } from "react";
import { subscribe, type FormState } from "@/app/actions";
import { Icon } from "@/components/ui/Icon";
import { Honeypot } from "@/components/forms/Honeypot";

type Props = {
  /** `id` del campo de correo (único en la página: hay dos maquetas). */
  inputId: string;
  formClassName: string;
  inputClassName: string;
  buttonClassName: string;
};

/**
 * Formulario del boletín con su respuesta. El correo es controlado: React 19
 * restablece los campos no controlados al terminar la acción, y un alta
 * fallida no debe borrar lo escrito. Solo se vacía si el alta fue bien.
 *
 * La acción de servidor se pasa tal cual a `useActionState` (sin envolverla en una función de cliente) para que el
 * formulario siga funcionando sin JavaScript, como los de contacto y propuesta.
 */
export function NewsletterForm({ inputId, formClassName, inputClassName, buttonClassName }: Props) {
  const [email, setEmail] = useState("");
  const [state, action, pending] = useActionState<FormState | null, FormData>(subscribe, null);
  // Al llegar una respuesta nueva, y solo si fue bien, se vacía el campo. Se ajusta durante el render, sin efecto.
  const [answered, setAnswered] = useState<FormState | null>(null);
  if (state !== answered) {
    setAnswered(state);
    if (state?.ok) setEmail("");
  }

  return (
    <>
      <form action={action} className={formClassName}>
        <Honeypot />
        <label htmlFor={inputId} className="sr-only">
          Tu correo electrónico
        </label>
        <input
          id={inputId}
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="tucorreo@ejemplo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`min-w-0 text-base font-semibold text-milk placeholder:text-ash ${inputClassName}`}
        />
        <button
          type="submit"
          disabled={pending}
          className={`inline-flex items-center justify-center gap-2 rounded-pill bg-milk px-6 text-base font-black text-void transition-colors hover:bg-void hover:text-milk ${buttonClassName}`}
        >
          {pending ? "Apuntando…" : "Apuntarme"}
          <Icon name="Send" size={17} />
        </button>
      </form>
      {state && (
        <p role={state.ok ? "status" : "alert"} className="mt-3 px-1 text-sm font-semibold text-void">
          {state.message}
        </p>
      )}
    </>
  );
}
