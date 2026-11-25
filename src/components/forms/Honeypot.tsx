/**
 * Campo trampa de los formularios. Una persona no lo ve ni llega a él con el teclado o con un lector de pantalla;
 * un robot que rellena todo lo que encuentra, sí. Si llega con contenido, la API guarda el envío como spam y
 * responde como si todo hubiera ido bien.
 *
 * Se saca de la pantalla en vez de usar `hidden` o `display: none`, que los robots ya saben saltarse.
 */
export function Honeypot() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -left-[9999px] size-px overflow-hidden">
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        defaultValue=""
        data-1p-ignore=""
        data-lpignore="true"
      />
    </div>
  );
}
