"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createPortal, flushSync } from "react-dom";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { HERO_RIAD, RIAD_STAGE_WIDTH } from "@/content/brand";
import { RIAD_TRAVEL } from "@/content/travel";
import { HeroVeils } from "@/components/ui/PageHero";
import { cn } from "@/lib/utils";

/**
 * Un clip de viaje. Los de ahora (`-v2`) van en AV1 de 10 bits para quien lo decodifica con fluidez y por hardware, y
 * en H.264 para el resto (Safari, móviles sin AV1), los dos con la matriz BT.709 etiquetada: sin ella el navegador los
 * pintaba más verdes que los fijos (+8 niveles al aterrizar, un salto de color al cambiar el vídeo por la imagen). Los
 * de antes traen VP9 (`webm`) en lugar de `av1`.
 */
export type Clip = { av1?: string; webm?: string; mp4: string };

export type Travel = Clip & {
  /** El mismo clip al revés (del héroe a la home), para el viaje de vuelta desde el logo. */
  back: Clip;
  /** Tamaño del clip: su proporción es la de la vista de la home en ese formato (2,4:1 apaisado, 4:5 vertical). */
  width: number;
  height: number;
  /** El fijo del héroe de destino, con la proporción y el foco con que StillHero lo recorta: el clip es su banda central. */
  still: { width: number; height: number; focus: string };
  /** Clases de la caja del héroe de destino (HERO_BOX de PageHero): una sonda con ellas mide esa caja en este viewport. */
  box: string;
  /** Imagen del héroe de destino (AVIF a varios anchos): se pide al armar, para que al aterrizar ya esté en caché. */
  image?: { avif: string; widths: number[] };
};

type Rect = { l: number; t: number; w: number; h: number };
/** Lo que se ve (`clip`, la ventana) y dónde se pinta el clip entero (`video`), en píxeles del viewport. */
type Geo = { clip: Rect; video: Rect };
/** Lo que la caja de un héroe asoma por encima y por debajo de la ventana del vídeo (px). */
type Strips = { top: number; bottom: number };

/** Caja que ocupa una imagen de proporción `ar` al cubrir `box` con su foco (fracciones), como object-fit: cover. */
function cover(box: Rect, ar: number, fx: number, fy: number): Rect {
  const w = Math.max(box.w, box.h * ar);
  const h = w / ar;
  return { l: box.l + (box.w - w) * fx, t: box.t + (box.h - h) * fy, w, h };
}

/** Dónde cae el clip (la banda central del fijo) cuando el fijo cubre `box` con su foco. */
function band(box: Rect, travel: Travel): Rect {
  const clipAr = travel.width / travel.height;
  const [fx, fy] = travel.still.focus.split(" ").map((p) => parseFloat(p) / 100);
  const still = cover(box, travel.still.width / travel.still.height, fx, fy);
  const h = still.w / clipAr;
  return { l: still.l, t: still.t + (still.h - h) / 2, w: still.w, h };
}

/** La parte de `r` que cae dentro de `box`. */
function within(r: Rect, box: Rect): Rect {
  const l = Math.max(r.l, box.l);
  const t = Math.max(r.t, box.t);
  const right = Math.min(r.l + r.w, box.l + box.w);
  const bottom = Math.min(r.t + r.h, box.t + box.h);
  return { l, t, w: Math.max(0, right - l), h: Math.max(0, bottom - t) };
}

const stripsOf = (box: Rect, win: Rect): Strips => ({
  top: Math.max(0, win.t - box.t),
  bottom: Math.max(0, box.t + box.h - (win.t + win.h)),
});

/** La imagen del héroe de destino, a la caché: con un <img> en memoria y no con <link rel="preload">, que avisaba en
 *  consola de una precarga «sin usar» (el héroe tarda segundos en pedirla). El navegador elige el mismo candidato
 *  (srcset/sizes) que StillHero. */
const preloadImage = (image: Travel["image"]) => {
  if (!image) return;
  const img = new Image();
  img.sizes = "100vw";
  img.srcset = image.widths.map((w) => `${image.avif.replace("{w}", String(w))} ${w}w`).join(", ");
  img.src = image.avif.replace("{w}", String(image.widths.at(-1)));
};

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** ¿Decodifica este navegador AV1 de 10 bits a 60 fps con fluidez y por hardware? Se pregunta una vez por página. */
let av1Smooth: Promise<boolean> | undefined;
const av1 = () =>
  (av1Smooth ??=
    navigator.mediaCapabilities
      ?.decodingInfo({ type: "file", video: { contentType: 'video/webm; codecs="av01.0.08M.10"', width: 1920, height: 1080, bitrate: 8e6, framerate: 60 } })
      .then((i) => i.supported && i.smooth && i.powerEfficient)
      .catch(() => false) ?? Promise.resolve(false));
/** La versión del clip que este navegador reproduce mejor. */
const pickSource = async (clip: Clip) =>
  clip.av1 && (await av1()) ? clip.av1 : clip.webm && document.createElement("video").canPlayType('video/webm; codecs="vp9"') ? clip.webm : clip.mp4;
/** El clip está entero en memoria: se reproduce de corrido sin pararse a cargar. Un `blob:` lo está por construcción y
 *  basta con tener los metadatos (Safari en iOS no pasa de ahí hasta reproducir, por mucho preload="auto"); si el fetch
 *  falló y el vídeo lee la URL normal, hace falta un solo tramo de principio a fin. */
const whole = (v: HTMLVideoElement) =>
  v.src.startsWith("blob:")
    ? v.readyState >= 1 && v.duration > 0
    : v.readyState >= 3 && v.duration > 0 && v.buffered.length === 1 && v.buffered.start(0) < 0.05 && v.buffered.end(0) >= v.duration - 0.05;
/** Lo que un clip que no había llegado puede tardar en llegar tras el clic antes de navegar sin viaje (mientras, el
 *  contenido ya se está apagando: el clic responde). */
const WAIT = 1000;
const plainClick = (e: MouseEvent) => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
/** La conexión pide ahorrar datos: el ajuste explícito del usuario, o una red de 2G de verdad. No «3g»: Chrome lo
 *  deduce de la latencia HTTP, y cualquier servidor lento (next dev, un túnel, una VPN) o un 4G con 300 ms de ida y
 *  vuelta cae ahí con ancho de banda de sobra; con esa regla los viajes no se armaban nunca en el móvil. */
const saveData = () => {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c?.saveData || /^(slow-)?2g$/.test(c?.effectiveType ?? "");
};

const mainEl = () => document.getElementById("contenido");
const noSub = () => () => {};
/** true sólo tras hidratar: los portales no se hidratan, así que en el servidor y en el primer render son false. */
const useMounted = () => useSyncExternalStore(noSub, () => true, () => false);
const WIDE_MQ = "(min-width: 640px)";
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
/** Formato del riad y de los clips: apaisado desde 640 px, vertical debajo. */
const useFormat = () => useSyncExternalStore<"wide" | "narrow">(subscribeWide, () => (window.matchMedia(WIDE_MQ).matches ? "wide" : "narrow"), () => "wide");
const viewportWidth = () => document.documentElement.clientWidth;
/** `scroll-padding-top` del html en px: Next deja el scroll quieto al navegar si el héroe nuevo empieza por debajo de ese valor. */
const scrollPadding = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
/** Dónde empezará `main` en el viewport con la página nueva: donde está ahora si Next no va a mover el scroll; si no, arriba del todo. */
const landingTop = () => {
  const t = document.querySelector("main")?.getBoundingClientRect().top ?? 0;
  return t >= scrollPadding() ? t : t + window.scrollY;
};
/** Las franjas que el fondo del héroe abre al llegar (main.arrive) o cierra al salir (main.depart), en globals.css. */
const setStrips = (s: Strips) => {
  const m = mainEl();
  m?.style.setProperty("--strip-top", `${s.top}px`);
  m?.style.setProperty("--strip-bottom", `${s.bottom}px`);
};
const norm = (p: string) => p.replace(/\/+$/, "") || "/";

// ---------------------------------------------------------------------------------------------------------------
// Los clips armados, compartidos por todos los enlaces y por la capa. Armar un punto baja el clip entero con `fetch` y
// el vídeo lo lee de memoria (`blob:`): con preload="auto" Chrome deja de cargar cuando cree que tiene bastante y el
// viaje se paraba a mitad (medido: dos esperas, 32 fotogramas perdidos). Se guardan mientras dure la página: volver a
// la home no vuelve a bajarlos.
const clipKey = (c: Clip) => c.mp4;
const clipSrc = new Map<string, string>();
const queued = new Set<string>();
const started = new Set<string>();
let clipsSnapshot: Record<string, string> = {};
const NO_CLIPS: Record<string, string> = {};
const clipSubs = new Set<() => void>();
const subscribeClips = (f: () => void) => {
  clipSubs.add(f);
  return () => {
    clipSubs.delete(f);
  };
};
const useClips = () => useSyncExternalStore(subscribeClips, () => clipsSnapshot, () => NO_CLIPS);

// Un clip armado está en memoria pero su <video> sólo lee la cabecera (preload="metadata"): decodificar los primeros
// fotogramas de cuatro clips de 1920×800 a la vez dejaba la home a 27 fps durante dos segundos (medido con GPU el
// 05-11-2026). El clip se «calienta» (preload="auto") al pasar el ratón, enfocar o tocar su punto, y al pulsar.
const hotKeys = new Set<string>();
let hotSnapshot: Record<string, true> = {};
const NO_HOT: Record<string, true> = {};
const hotSubs = new Set<() => void>();
const subscribeHot = (f: () => void) => {
  hotSubs.add(f);
  return () => {
    hotSubs.delete(f);
  };
};
const useHot = () => useSyncExternalStore(subscribeHot, () => hotSnapshot, () => NO_HOT);
function warmClip(clip: Clip) {
  const k = clipKey(clip);
  if (hotKeys.has(k)) return;
  hotKeys.add(k);
  hotSnapshot = Object.fromEntries([...hotKeys].map((x) => [x, true as const]));
  hotSubs.forEach((f) => f());
}

/** Baja un clip entero a memoria y lo publica para la capa. Con prioridad baja: no compite con las imágenes de la página. */
function fetchClip(clip: Clip, urgent: boolean) {
  const k = clipKey(clip);
  if (started.has(k)) return Promise.resolve();
  started.add(k);
  return pickSource(clip)
    .then((url) =>
      fetch(url, { priority: urgent ? "high" : "low" } as RequestInit)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then((b) => URL.createObjectURL(b))
        .catch(() => url),
    )
    .then(
      (src) =>
        new Promise<void>((done) => {
          // El <video> del clip se crea cuando el hilo principal está libre, no en cuanto llega el blob.
          const publish = () => {
            clipSrc.set(k, src);
            clipsSnapshot = Object.fromEntries(clipSrc);
            clipSubs.forEach((f) => f());
            done();
          };
          if (urgent || !("requestIdleCallback" in window)) publish();
          else window.requestIdleCallback(publish, { timeout: 1500 });
        }),
    );
}

// Las bajadas automáticas van en fila: el primer clip llega entero cuanto antes en vez de repartirse la conexión
// entre cuatro. Un clic (`urgent`) salta la fila y baja el suyo en el acto.
let queue: Promise<unknown> = Promise.resolve();
function armClip(clip: Clip, urgent = false) {
  const k = clipKey(clip);
  if (clipSrc.has(k) || started.has(k)) return;
  if (urgent) {
    void fetchClip(clip, true);
    return;
  }
  if (queued.has(k)) return;
  queued.add(k);
  // Y con una pausa entre clip y clip: el trabajo de cada llegada (blob, <video>) no se amontona en un par de segundos.
  queue = queue
    .then(() => fetchClip(clip, false))
    .then(() => new Promise((r) => setTimeout(r, 1000)))
    .catch(() => undefined);
}

// ---------------------------------------------------------------------------------------------------------------
type TravelRequest = {
  clip: Clip;
  /** Ruta de destino (ya con su idioma) a la que la capa navega nada más arrancar el vídeo. */
  href: string;
  /** `out`: de la home a una sección; `back`: de una sección a la home, con el clip al revés. */
  dir: "out" | "back";
  from: Geo;
  to: Geo;
  /** La caja del héroe de sección, para sus velos: la de llegada en la ida, la de salida en la vuelta. */
  box: Rect;
  /** El marco del riad, para los bordes fundidos de la home: el de salida en la ida, el de llegada en la vuelta. */
  stage: Rect;
  /** Lo que tarda la capa en ser opaca al arrancar. */
  fadeIn: number;
  /** Navegación sin viaje, si el vídeo no arranca. */
  onFail: () => void;
};

type LayerApi = {
  travel: (r: TravelRequest) => boolean;
  committed: (pathname: string) => boolean;
  active: () => boolean;
};
const layerRef: { current: LayerApi | null } = { current: null };
/** La capa montada se registra aquí para los enlaces (una por web; el registro va en una función y no en el efecto por el linter de React). */
function registerLayer(api: LayerApi | null) {
  layerRef.current = api;
}

/** Mientras viaja la cámara, la rueda y el dedo no mueven la página: la ventana aterriza donde se midió. */
const stop = (e: Event) => e.preventDefault();
const SCROLL_KEYS = new Set([" ", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"]);
const stopKeys = (e: KeyboardEvent) => {
  if (SCROLL_KEYS.has(e.key)) e.preventDefault();
};
const lockScroll = () => {
  addEventListener("wheel", stop, { passive: false });
  addEventListener("touchmove", stop, { passive: false });
  addEventListener("keydown", stopKeys);
};
const unlockScroll = () => {
  removeEventListener("wheel", stop);
  removeEventListener("touchmove", stop);
  removeEventListener("keydown", stopKeys);
};

/**
 * La capa del viaje, una para toda la web (va en el layout: no se desmonta al navegar). Es un vídeo en un portal que
 * al pulsar un enlace con viaje se pinta donde está el plano de salida y durante el viaje se desliza hasta el de
 * llegada. Sólo se animan `transform` (el clip), `clip-path` (la ventana) y `opacity`: todo en el compositor, sin
 * relayout por fotograma. El paso a la postura de llegada se aplica con `flushSync` (no con requestAnimationFrame,
 * que Chrome retrasa más de un segundo con la ventana tapada).
 *
 * Nada más arrancar el vídeo se navega: la página nueva se monta bajo la capa mientras dura el viaje (`<Arrival/>`
 * la deja a oscuras, `main.landing`) y, cuando el vídeo acaba, en el mismo cuadro la capa se retira y la página
 * aparece (`main.arrive`). Así la espera de la página nueva queda escondida dentro del viaje y el aterrizaje no
 * tiene ningún cuadro negro.
 *
 * La ventana es la banda del clip dentro de la caja del héroe, no la caja entera: en pantallas más altas que 2,4:1
 * la caja asoma por encima y por debajo de la banda, y esas franjas eran negro durante el viaje y aparecían de golpe
 * al cambiar de página. Ahora al aterrizar el fondo del héroe se abre desde la banda hasta la caja (main.arrive),
 * y al salir se cierra (main.depart). Y la capa lleva los mismos velos que el héroe de sección (HeroVeils) y los
 * mismos bordes fundidos que el riad de la home: se encienden y apagan con el viaje, para que ni el borde del
 * vídeo sea un corte sobre el negro ni el cambio de página cambie nada a la vista.
 */
export function TravelLayer() {
  const router = useRouter();
  const clips = useClips();
  const hot = useHot();
  const mounted = useMounted();
  const root = useRef<HTMLDivElement>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const [show, setShow] = useState<(TravelRequest & { view: Rect }) | null>(null);
  const [run, setRun] = useState<{ seconds: number } | null>(null);
  const st = useRef<{
    req: TravelRequest | null;
    running: boolean;
    ended: boolean;
    committed: boolean;
    finishing: boolean;
    decoded?: Promise<unknown>;
    timer?: ReturnType<typeof setTimeout>;
    hold?: ReturnType<typeof setTimeout>;
    arrive?: ReturnType<typeof setTimeout>;
    paused: HTMLVideoElement[];
  }>({ req: null, running: false, ended: false, committed: false, finishing: false, paused: [] });

  useEffect(() => {
    const s = st.current;
    return () => {
      clearTimeout(s.timer);
      clearTimeout(s.hold);
      clearTimeout(s.arrive);
      unlockScroll();
    };
  }, []);

  const isActive = (k: string) => {
    const r = st.current.req;
    return !!r && clipKey(r.clip) === k;
  };
  const video = () => {
    const r = st.current.req;
    return r ? videos.current.get(clipKey(r.clip)) : undefined;
  };

  /** Los demás vídeos de la página (el bucle «disco» del riad, los de los héroes) se paran: dejan el decodificador y
   *  la GPU para el viaje (con ellos en marcha se colaban esperas de 20-120 ms). Siguen al acabar. */
  const pauseOthers = () => {
    const s = st.current;
    document.querySelectorAll<HTMLVideoElement>("video").forEach((v) => {
      if (v.closest("[data-travel-layer]") || s.paused.includes(v)) return;
      if (v.autoplay || !v.paused) {
        v.autoplay = false;
        v.pause();
        s.paused.push(v);
      }
    });
  };

  /** Vuelve al reposo: la capa se retira (en el acto, si `sync`) y los vídeos parados siguen. */
  const reset = (sync = false) => {
    const s = st.current;
    clearTimeout(s.timer);
    clearTimeout(s.hold);
    video()?.pause();
    s.req = null;
    s.running = s.ended = s.committed = s.finishing = false;
    s.decoded = undefined;
    s.paused.forEach((v) => {
      v.autoplay = true;
      void v.play().catch(() => undefined);
    });
    s.paused = [];
    unlockScroll();
    const clear = () => {
      setShow(null);
      setRun(null);
    };
    if (sync) flushSync(clear);
    else clear();
  };
  /** La página se queda como siempre (sin apagados ni aterrizaje pendiente). */
  const clearClasses = () => mainEl()?.classList.remove("travel", "depart", "landing", "arrive");
  /** El vídeo no arranca (formato sin soporte, decodificador ocupado) o falla: enlace normal. */
  const bail = () => {
    const s = st.current;
    const req = s.req;
    const wasRunning = s.running;
    clearClasses();
    reset();
    if (!wasRunning) req?.onFail();
  };
  /** Otra navegación en mitad del viaje (el menú): la capa se va y la página nueva se ve como siempre. */
  const abort = () => {
    clearClasses();
    reset();
  };

  /**
   * Arranca el viaje de `from` a `to` (píxeles del viewport). false si la capa no está montada o hay otro viaje en
   * marcha: enlace normal. Solo arranca con el clip entero en memoria (un viaje que se para a cargar se ve a
   * trompicones): si al pulsar aún no ha llegado, espera hasta WAIT ms y, si sigue sin estar, navega sin viaje.
   */
  const travel = (req: TravelRequest) => {
    const o = root.current;
    if (!o || st.current.req) return false;
    const s = st.current;
    s.req = req;
    s.running = s.ended = s.committed = s.finishing = false;
    const view = { l: 0, t: 0, w: o.clientWidth, h: o.clientHeight };
    const start = () => {
      const v = video();
      if (!v) return bail();
      pauseOthers();
      setRun(null);
      setShow({ ...req, view });
      s.timer = setTimeout(bail, 600);
      v.currentTime = 0;
      v.play().catch(bail);
    };
    warmClip(req.clip);
    let tries = 0;
    const wait = () => {
      const v = video();
      if (v && whole(v)) start();
      else if (++tries * 40 > WAIT) bail();
      else {
        // Con preload="metadata" el vídeo no sigue cargando solo si cambiar el atributo no le despierta: un load().
        if (v && tries === 8 && v.readyState < 2) v.load();
        s.timer = setTimeout(wait, 40);
      }
    };
    wait();
    return true;
  };

  const onPlaying = (k: string) => {
    const s = st.current;
    const req = s.req;
    if (!req || clipKey(req.clip) !== k || s.running) return;
    s.running = true;
    clearTimeout(s.timer);
    // La capa ya tapa el plano de salida: lo que de ese plano asome fuera de la ventana (globals.css: main.travel) se apaga.
    mainEl()?.classList.add("travel");
    const seconds = video()?.duration || 2.5;
    // Por si el navegador no llega a disparar `ended`.
    s.timer = setTimeout(ended, (seconds + 0.6) * 1000);
    void root.current?.getBoundingClientRect();
    flushSync(() => setRun({ seconds }));
    lockScroll();
    // Navegar ya: la página nueva se monta bajo la capa mientras dura el viaje (<Arrival/> la deja a oscuras hasta
    // que el vídeo acaba), así su espera queda escondida dentro del viaje.
    router.push(req.href);
  };

  const ended = () => {
    const s = st.current;
    if (!s.req || s.ended) return;
    s.ended = true;
    clearTimeout(s.timer);
    // Si la página nueva no llega (red caída), la capa no se queda para siempre.
    s.hold = setTimeout(abort, 8000);
    tryFinish();
  };

  /** La página nueva, alineada con la ventana: Next deja el scroll quieto si el héroe cabe bajo la cabecera y si no lo
   *  sube arriba del todo; aquí se corrige lo que quede (el héroe tiene que estar donde el vídeo va a acabar). */
  const align = (req: TravelRequest) => {
    const hero = document.querySelector("main > section")?.getBoundingClientRect();
    if (!hero) return;
    const delta = hero.top - (req.dir === "out" ? req.box : req.stage).t;
    if (Math.abs(delta) < 0.5) return;
    const top = window.scrollY + delta;
    if (top >= 0) window.scrollTo({ top, behavior: "instant" });
  };

  /** Las imágenes del héroe nuevo decodifican mientras el vídeo acaba: al aparecer no hay un cuadro sin ellas. Solo las
   *  que se ven y no son perezosas: una `loading="lazy"` escondida (el formato que no toca) nunca carga y su decode()
   *  no vuelve. */
  const decodeHero = () => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>("main > section:first-of-type img")).filter(
      (i) => i.loading !== "lazy" && i.getClientRects().length > 0,
    );
    const all = Promise.all(imgs.map((i) => i.decode().catch(() => undefined)));
    return Promise.race([all, new Promise((r) => setTimeout(r, 1000))]);
  };

  /** <Arrival/> al montar una página: true si es el destino de un viaje en marcha (la deja a oscuras). */
  const committed = (pathname: string) => {
    const s = st.current;
    const req = s.req;
    if (!req || !s.running) {
      if (req) abort();
      return false;
    }
    if (norm(pathname) !== norm(req.href)) {
      abort();
      return false;
    }
    s.committed = true;
    align(req);
    s.decoded = decodeHero();
    pauseOthers();
    // Fuera del efecto de layout que nos llama: acabar usa flushSync.
    queueMicrotask(tryFinish);
    return true;
  };

  const tryFinish = () => {
    const s = st.current;
    if (!s.req || !s.ended || !s.committed || s.finishing) return;
    s.finishing = true;
    void (s.decoded ?? Promise.resolve()).then(finish);
  };

  /** El vídeo ha acabado y la página nueva está montada: en el mismo cuadro, la capa se va y la página aparece. */
  const finish = () => {
    const s = st.current;
    const req = s.req;
    if (!req) return;
    const m = mainEl();
    setStrips(stripsOf(req.dir === "out" ? req.box : req.stage, req.to.clip));
    m?.classList.remove("landing");
    m?.classList.add("arrive");
    clearTimeout(s.arrive);
    s.arrive = setTimeout(() => m?.classList.remove("arrive"), 1600);
    reset(true);
  };

  useEffect(() => {
    registerLayer({ travel, committed, active: () => !!st.current.req });
    return () => registerLayer(null);
  });

  const g = show ? (run ? show.to : show.from) : null;
  const ease = "cubic-bezier(0.45, 0, 0.55, 1)";
  const move = run ? `${run.seconds}s ${ease}` : null;
  const inset = (view: Rect, r: Rect) => `inset(${r.t - view.t}px ${view.w - (r.l + r.w)}px ${view.h - (r.t + r.h)}px ${r.l - view.l}px)`;
  const at = (r: Rect): CSSProperties => ({ position: "absolute", left: r.l, top: r.t, width: r.w, height: r.h });
  const out = show?.dir === "out";
  const rootStyle: CSSProperties = show ? { opacity: run ? 1 : 0, transition: run ? `opacity ${show.fadeIn}s linear` : "none" } : { opacity: 0 };
  const windowStyle: CSSProperties =
    show && g ? { clipPath: inset(show.view, g.clip), transition: move ? `clip-path ${move}` : "none" } : { clipPath: "inset(0 100% 100% 0)" };
  const filmStyle = (k: string): CSSProperties =>
    show && g && k === clipKey(show.clip)
      ? {
          width: show.to.video.w,
          height: show.to.video.h,
          transform: `translate(${g.video.l}px, ${g.video.t}px) scale(${g.video.w / show.to.video.w})`,
          transition: move ? `transform ${move}` : "none",
        }
      : { width: 0, height: 0, visibility: "hidden" };
  // Los bordes fundidos del riad: el de abajo va pegado al borde inferior de la ventana todo el viaje; los laterales
  // viven en el marco y se apagan al salir de la home o se encienden al llegar a ella.
  const bottomEdge: CSSProperties = g ? { transform: `translateY(${g.clip.t + g.clip.h - 64}px)`, transition: move ? `transform ${move}` : "none" } : {};
  const sideEdges: CSSProperties = show
    ? {
        ...at(show.stage),
        opacity: run ? (out ? 0 : 1) : out ? 1 : 0,
        transition: run ? (out ? "opacity 0.6s linear" : `opacity 0.6s linear ${Math.max(0, run.seconds - 0.6)}s`) : "none",
      }
    : {};
  // Los velos del héroe de sección, en su caja: se encienden al final de la ida y se apagan al principio de la vuelta.
  const veils: CSSProperties = show
    ? {
        ...at(show.box),
        opacity: run ? (out ? 1 : 0) : out ? 0 : 1,
        transition: run ? (out ? `opacity 1s linear ${Math.max(0, run.seconds - 1)}s` : "opacity 1s linear") : "none",
      }
    : {};

  if (!mounted) return null;
  return createPortal(
    <div ref={root} data-travel-layer="" aria-hidden="true" className="pointer-events-none fixed inset-0 z-30 overflow-hidden" style={rootStyle}>
      <div className="absolute inset-0" style={windowStyle}>
        {Object.entries(clips).map(([k, src]) => (
          <video
            key={k}
            ref={(el) => {
              if (el) videos.current.set(k, el);
              else videos.current.delete(k);
            }}
            src={src}
            muted
            playsInline
            disablePictureInPicture
            preload={hot[k] ? "auto" : "metadata"}
            onPlaying={() => onPlaying(k)}
            onEnded={() => isActive(k) && ended()}
            onError={() => isActive(k) && bail()}
            className="absolute left-0 top-0 origin-top-left object-fill"
            style={filmStyle(k)}
          />
        ))}
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent to-void" style={bottomEdge} />
        <div style={sideEdges}>
          <div className="absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-void to-transparent" />
          <div className="absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-void to-transparent" />
        </div>
        <div className="isolate" style={veils}>
          <HeroVeils />
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * Llegada y salida del contenido (globals.css: main.depart, main.travel, main.landing, main.arrive). Va en el layout,
 * detrás de la página: al montarse una ruta nueva pregunta a la capa si es el destino del viaje en marcha y, si lo
 * es, la deja a oscuras hasta que el vídeo acabe. Detrás de la página y no delante, para que Next ya haya colocado
 * el scroll cuando la capa mide dónde ha quedado el héroe.
 */
export function Arrival() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const main = mainEl();
    if (!main) return;
    main.classList.remove("depart", "travel");
    if (layerRef.current?.committed(pathname)) main.classList.add("landing");
    else main.classList.remove("landing", "arrive");
  }, [pathname]);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * Enlace de un punto del riad que, antes de ir a su sección, lleva la cámara hasta ella: un vídeo de dos segundos
 * y medio renderizado desde la misma escena (riad2.py en modo `travel`, bocetos/animaciones/agenda-cabina) que
 * empieza en la vista de la home y acaba exactamente en el plano del héroe de esa sección, así que la página
 * aterriza donde el vídeo termina. Se arma (clip, ruta e imagen del héroe) al pasar el ratón, enfocar o tocar, y
 * solo a los tres segundos si la conexión no pide ahorrar datos. La ventana se desliza del marco del riad a la banda
 * del clip dentro de la caja del héroe de destino, con el clip colocado donde StillHero pondrá el fijo (misma
 * cobertura, mismo foco): el último fotograma y el héroe son el mismo plano a cualquier tamaño de ventana. Sin
 * vídeo, con «reducir movimiento», con teclas modificadoras o si no arranca en medio segundo, es un enlace normal.
 */
export function TravelLink({ href, travel, className, children, armDelay = 3000 }: { href: string; travel?: Travel; className?: string; children: ReactNode; armDelay?: number }) {
  const router = useRouter();
  const link = useRef<HTMLAnchorElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const armed = useRef(false);
  const mounted = useMounted();

  // Al pasar el ratón, enfocar o tocar: el clip pasa a `auto` y la ruta se precarga (la página se monta en mitad del
  // viaje de todos modos). El armado automático sólo baja el clip y la imagen del héroe.
  const warm = () => {
    if (!travel) return;
    warmClip(travel);
    router.prefetch(href);
  };
  const arm = (urgent = false) => {
    if (!travel) return;
    if (urgent) armClip(travel, true);
    if (armed.current) return;
    armed.current = true;
    armClip(travel);
    preloadImage(travel.image);
  };

  // Armar solo, para que el viaje también salga al primer toque en el móvil; cada punto a su turno (`armDelay`, medio
  // segundo entre puntos en el orden del riad): el primero llega entero antes y a los 4-5 s están todos.
  useEffect(() => {
    if (!travel || saveData()) return;
    const t = setTimeout(() => {
      if (link.current?.getClientRects().length) arm();
    }, armDelay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travel]);

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!travel || plainClick(e) || reducedMotion()) return;
    const layer = layerRef.current;
    if (layer?.active()) {
      e.preventDefault();
      return;
    }
    const s = link.current?.closest<HTMLElement>("[data-riad-stage]")?.getBoundingClientRect();
    const boxH = probe.current?.getBoundingClientRect().height;
    if (!s || !boxH || !layer) return;
    // Salida: la ventana es el marco del riad y el clip lo cubre centrado (en escritorio son la misma proporción).
    const stage = { l: s.left, t: s.top, w: s.width, h: s.height };
    const from: Geo = { clip: stage, video: cover(stage, travel.width / travel.height, 0.5, 0.5) };
    // Llegada: la caja del héroe con la página nueva (bajo la cabecera, a todo el ancho, con el alto medido con el CSS
    // de PageHero); el clip cae donde StillHero pondrá el fijo y la ventana es lo que de él queda dentro de la caja.
    const box = { l: 0, t: landingTop(), w: viewportWidth(), h: boxH };
    const film = band(box, travel);
    const to: Geo = { clip: within(film, box), video: film };
    arm(true);
    if (!layer.travel({ clip: travel, href, dir: "out", from, to, box, stage, fadeIn: 0.18, onFail: () => router.push(href) })) return;
    e.preventDefault();
    setStrips({ top: 0, bottom: 0 });
    mainEl()?.classList.add("depart");
  };

  return (
    <>
      <Link ref={link} href={href} className={className} onClick={onClick} onMouseEnter={() => (arm(), warm())} onFocus={() => (arm(), warm())} onTouchStart={() => (arm(), warm())}>
        {children}
      </Link>
      {travel && mounted && createPortal(<div ref={probe} className={cn("invisible fixed left-0 top-0 w-full", travel.box)} />, document.body)}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
/** La ruta canónica de la página actual, con la que está indexado RIAD_TRAVEL. */
const canonical = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

/**
 * El logo de la cabecera como viaje de vuelta: desde una sección con viaje (RIAD_TRAVEL), si su héroe sigue a la
 * vista, la cámara deshace el camino (el mismo clip al revés) desde el fijo del héroe hasta la vista del riad y la
 * home aterriza con el riad en su sitio. Con el héroe ya fuera de la pantalla, o sin viaje, es el enlace de siempre.
 */
export function HomeTravelLink({ className, label, children }: { className?: string; label: string; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const format = useFormat();
  const travel = RIAD_TRAVEL[canonical(pathname)]?.[format];
  const riad = HERO_RIAD[format];
  const probe = useRef<HTMLDivElement>(null);
  const armedFor = useRef<string>(undefined);
  const mounted = useMounted();

  const warm = () => {
    if (!travel) return;
    warmClip(travel.back);
    router.prefetch("/");
  };
  const arm = (urgent = false) => {
    if (!travel) return;
    if (urgent) armClip(travel.back, true);
    if (armedFor.current === clipKey(travel.back)) return;
    armedFor.current = clipKey(travel.back);
    armClip(travel.back);
    preloadImage({ avif: riad.img.avif, widths: riad.img.widths });
  };

  useEffect(() => {
    if (!travel || saveData()) return;
    const t = setTimeout(() => arm(), 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travel]);

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!travel || plainClick(e) || reducedMotion()) return;
    const layer = layerRef.current;
    if (layer?.active()) {
      e.preventDefault();
      return;
    }
    const hero = document.querySelector("main > section")?.getBoundingClientRect();
    const header = document.querySelector("header")?.getBoundingClientRect();
    const stageW = probe.current?.getBoundingClientRect().width;
    if (!hero || !stageW || !layer) return;
    // Con más de medio héroe ya fuera de la pantalla no hay plano del que salir: enlace normal.
    if (hero.bottom - (header?.bottom ?? 0) < hero.height * 0.5) return;
    // Salida: la banda del clip tal como StillHero coloca el fijo en la caja del héroe; la ventana, lo que de ella
    // queda dentro de la caja (el fondo del héroe se cierra hasta ahí a la vez que la capa entra).
    const box = { l: hero.left, t: hero.top, w: hero.width, h: hero.height };
    const film = band(box, travel);
    const from: Geo = { clip: within(film, box), video: film };
    // Llegada: el marco del riad con la home (centrado, bajo la cabecera, con el ancho que mide su CSS y el alto de
    // su proporción); el clip al revés acaba en la vista de la home, que lo cubre centrado.
    const stage = { l: (viewportWidth() - stageW) / 2, t: landingTop(), w: stageW, h: stageW / (riad.width / riad.height) };
    const to: Geo = { clip: stage, video: cover(stage, travel.width / travel.height, 0.5, 0.5) };
    arm(true);
    if (!layer.travel({ clip: travel.back, href: "/", dir: "back", from, to, box, stage, fadeIn: 0.45, onFail: () => router.push("/") })) return;
    e.preventDefault();
    setStrips(stripsOf(box, from.clip));
    mainEl()?.classList.add("depart");
  };

  return (
    <>
      <Link href="/" aria-label={label} className={className} onClick={onClick} onMouseEnter={() => (arm(), warm())} onFocus={() => (arm(), warm())} onTouchStart={() => (arm(), warm())}>
        {children}
      </Link>
      {travel &&
        mounted &&
        createPortal(
          <div
            ref={probe}
            className={cn("invisible fixed left-0 top-0", RIAD_STAGE_WIDTH)}
            style={{ "--ar-n": HERO_RIAD.narrow.width / HERO_RIAD.narrow.height, "--ar-w": HERO_RIAD.wide.width / HERO_RIAD.wide.height } as CSSProperties}
          />,
          document.body,
        )}
    </>
  );
}
