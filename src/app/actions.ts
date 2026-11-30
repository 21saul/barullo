"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { ApiError, apiEnabled, apiPost, errorBodyOf } from "@/lib/api/client";
import { getSite } from "@/lib/site";

/**
 * Server Actions de los formularios. Validan aquí y, con API, envían a la bandeja del backend. Sin API solo validan:
 * no se guarda nada. En el registro nunca va un dato de quien envía (correo, nombre, mensaje, IP).
 */

const emailSchema = z.object({
  email: z.email({ message: "Revisa el correo: no parece válido." }),
});

const contactSchema = z.object({
  nombre: z.string().min(2, "Dinos cómo te llamas."),
  email: z.email("Revisa el correo: no parece válido."),
  asunto: z.string().min(1),
  mensaje: z.string().min(10, "Cuéntanos un poco más (mínimo 10 caracteres)."),
});

const bookingSchema = z.object({
  nombre: z.string().min(2, "Dinos cómo te llamas."),
  email: z.email("Revisa el correo: no parece válido."),
  telefono: z.string().min(9, "Necesitamos un teléfono de contacto."),
  fecha: z.string().min(1, "Elige una fecha."),
  personas: z.coerce.number().int().min(1).max(500),
  tipo: z.string().min(1),
  mensaje: z.string().optional(),
});

export type FormState = {
  ok: boolean;
  message: string;
  errors?: Record<string, string[]>;
};

function fail(parsed: z.ZodError): FormState {
  return {
    ok: false,
    message: "Falta algún dato. Revisa lo marcado y vuelve a enviar.",
    errors: z.flattenError(parsed).fieldErrors as Record<string, string[]>,
  };
}

/** El campo trampa, oculto: se reenvía tal cual si vino en el formulario. */
function trapOf(formData: FormData): { website?: string } {
  const website = formData.get("website");
  return typeof website === "string" ? { website } : {};
}

async function failureMessage(): Promise<string> {
  const base = "No hemos podido enviarlo. Inténtalo de nuevo en unos minutos";
  try {
    const site = await getSite();
    return site.email ? `${base} o escríbenos a ${site.email}.` : `${base}.`;
  } catch {
    return `${base}.`;
  }
}

/** Envía un formulario a la API y traduce su respuesta a `FormState`. `label` solo sirve para el registro. */
async function submit(label: string, path: string, payload: Record<string, unknown>): Promise<FormState> {
  const forwardedFor = (await headers()).get("x-forwarded-for");
  let status: number | null = null;
  try {
    const response = await apiPost(path, payload, forwardedFor ? { "x-forwarded-for": forwardedFor } : {});
    status = response.status;
    const body = response.body;
    if (status === 200 && typeof body === "object" && body !== null && "message" in body) {
      const message = (body as { message: unknown }).message;
      if (typeof message === "string") return { ok: true, message };
    }
    const error = errorBodyOf(body);
    if (status === 400 && error?.fields) {
      return { ok: false, message: "Falta algún dato. Revisa lo marcado y vuelve a enviar.", errors: error.fields };
    }
    if (status === 429 && typeof error?.message === "string") return { ok: false, message: error.message };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
  }
  console.error(`[${label}] la API no ha aceptado el envío (${status === null ? "sin respuesta" : `HTTP ${status}`}).`);
  return { ok: false, message: await failureMessage() };
}

export async function subscribe(
  _prev: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const parsed = emailSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Revisa el correo: no parece válido." };
  if (!apiEnabled()) {
    console.info("[newsletter] alta validada; sin API configurada no se guarda");
    return { ok: true, message: "Apuntado. Un correo a la semana, y te das de baja con un clic." };
  }
  return submit("newsletter", "/subscribe", { email: parsed.data.email, ...trapOf(formData) });
}

export async function sendContact(
  _prev: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const parsed = contactSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error);
  if (apiEnabled()) {
    const { nombre, email, asunto, mensaje } = parsed.data;
    return submit("contacto", "/contact", { nombre, email, asunto, mensaje, ...trapOf(formData) });
  }
  console.info("[contacto] mensaje validado; sin API configurada no se guarda");
  return { ok: true, message: "Mensaje enviado. Te respondemos en 24-48 h." };
}

export async function requestBooking(
  _prev: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error);
  if (apiEnabled()) {
    const { nombre, email, telefono, fecha, personas, tipo, mensaje } = parsed.data;
    return submit("reserva", "/booking", {
      nombre,
      email,
      telefono,
      fecha,
      personas,
      tipo,
      ...(mensaje !== undefined && { mensaje }),
      ...trapOf(formData),
    });
  }
  console.info("[reserva] solicitud validada; sin API configurada no se guarda");
  return {
    ok: true,
    message: "Solicitud recibida. Te confirmamos disponibilidad por teléfono o correo.",
  };
}
