import Link from "next/link";
import { RandomMedal } from "@/components/home/RandomMedal";
import { NewsletterForm } from "@/components/home/NewsletterForm";
import { blocksOf, customText, getPage } from "@/lib/pages";

const TITLE = "La agenda, antes que nadie";
const LEAD = "Un correo a la semana con los line-ups y las preventas. Te das de baja con un clic.";

/**
 * Captación de correo: el único canal que no depende del algoritmo de
 * Instagram. Es la banda roja que abre el pie, con la medalla girando.
 *
 * Dos maquetas que comparten piezas, y el CSS enseña una u otra según el
 * ancho (sin JS, sin parpadeo): en móvil, título con la medalla a su derecha
 * y el formulario en columna; desde `md`, texto a la izquierda y medalla
 * grande a la derecha. Server Action; sólo la medalla usa JS en cliente.
 */
export async function Newsletter() {
  const block = blocksOf(await getPage("global"), "newsletter")[0];
  const title = customText(block?.title, TITLE);
  const lead = block?.text ?? LEAD;

  return (
    <>
      {/* Móvil */}
      <div className="bg-acid px-5 pb-8 pt-7 text-void md:hidden">
        <div className="flex items-center gap-3">
          <Title text={title} className="min-w-0 flex-1 text-[2.6rem]" />
          <Medal className="size-[6.5rem] shrink-0" sizes="104px" />
        </div>
        <Lead text={lead} className="mt-4 text-base" />
        <NewsletterForm
          inputId="newsletter-email-m"
          formClassName="mt-5 flex flex-col gap-2"
          inputClassName="min-h-14 rounded-pill bg-void px-5"
          buttonClassName="min-h-14 w-full"
        />
        <Privacy />
      </div>

      {/* Ordenador y tableta */}
      <div className="hidden grid-cols-2 items-center gap-10 bg-acid px-10 py-12 text-void md:grid lg:px-16 lg:py-14">
        <div className="min-w-0">
          <Title text={title} className="text-[clamp(3rem,6vw,5rem)]" />
          <Lead text={lead} className="mt-4 max-w-md text-lg" />
          <NewsletterForm
            inputId="newsletter-email"
            formClassName="mt-6 flex max-w-lg gap-1.5 rounded-pill bg-void p-1.5"
            inputClassName="min-h-12 flex-1 rounded-pill bg-transparent px-4"
            buttonClassName="min-h-12 shrink-0"
          />
          <Privacy />
        </div>
        <Medal className="size-[240px] justify-self-center lg:size-[320px]" sizes="(min-width: 1024px) 320px, 240px" />
      </div>
    </>
  );
}

/** `text` null: el título de siempre, con su salto de línea. */
function Title({ text, className }: { text: string | null; className: string }) {
  return (
    <h2 className={`wide uppercase leading-none ${className}`}>
      {text ?? (
        <>
          La agenda,
          <br />
          antes que nadie
        </>
      )}
    </h2>
  );
}

function Lead({ text, className }: { text: string; className: string }) {
  return <p className={`font-bold leading-snug ${className}`}>{text}</p>;
}

function Privacy() {
  return (
    <p className="mt-3 px-1 text-sm font-semibold">
      Al apuntarte aceptas la{" "}
      <Link href="/legal/privacidad" className="font-extrabold underline underline-offset-2 hover:text-milk">
        política de privacidad
      </Link>
      .
    </p>
  );
}

/** Una medalla al azar en cada recarga, girando (quieta con «reducir movimiento»). */
function Medal({ className, sizes }: { className: string; sizes: string }) {
  return <RandomMedal className={`pointer-events-none relative ${className}`} sizes={sizes} />;
}
