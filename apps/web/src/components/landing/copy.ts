/**
 * Landing copy in English (default, at /) and Spanish (at /es).
 * The Spanish is the Figma's text (page "03 · Landing Page"); the English
 * follows it, keeping claims to what the protocol actually does.
 */
export type Locale = "en" | "es";

export const LOCALES: Locale[] = ["en", "es"];

export function landingPath(locale: Locale): string {
  return locale === "en" ? "/" : "/es";
}

export interface LandingCopy {
  meta: { title: string; description: string; ogTitle: string };
  nav: {
    howItWorks: string;
    demo: string;
    protocol: string;
    verify: string;
    start: string;
    studio: string;
    menu: string;
    languageLabel: string;
  };
  hero: {
    line1: string;
    line2: string;
    lead: string;
    primary: string;
    secondary: string;
    trust: string[];
    trailLabel: string;
    trailSteps: [string, string, string];
    sealed: string;
  };
  problem: {
    title: string;
    problemTitle: string;
    problemBody: string;
    file: string;
    fileNote: string;
    processLabel: string;
    thesisTitle: string;
    thesisBody: string;
    liveNote: (network: string) => string;
    exampleNote: string;
    more: (n: number) => string;
  };
  how: {
    title: string;
    lead: string;
    steps: { title: string; body: string }[];
    newLedger: string;
    walkthrough: string;
    example: string;
    videoCaption: string;
  };
  preview: {
    title: string;
    lead: string;
    recorded: string;
    kicker: string;
    untitled: string;
    milestones: (n: number) => string;
    onStellar: string;
    ofProcess: string;
    ledgers: (n: number) => string;
    distinct: string;
    timeline: string;
    more: (n: number) => string;
    open: string;
    scan: string;
    scanNote: string;
    start: string;
    fileVerified: string;
    fileMismatch: string;
    recordedPill: string;
    finalExport: string;
    stampNote: string;
  };
  value: {
    title: string;
    artist: { kicker: string; title: string; lead: string; bullets: string[] };
    viewer: { kicker: string; title: string; lead: string; bullets: string[] };
  };
  protocol: {
    title: [string, string];
    lead: string;
    apps: string;
    appsNote: string;
    sdkNote: string;
    explore: string;
    stack: string;
    methods: string;
    comments: string[];
  };
  cta: {
    title: string;
    lead: string;
    button: string;
    haveLink: string;
  };
  verifyForm: { label: string; placeholder: string; submit: string; error: string };
  footer: { tagline: string; made: string; footage: string };
  units: { day: string; days: string; hour: string; hours: string; minute: string; minutes: string; second: string; seconds: string };
  sealedBy: string;
  sealed: string;
}

const en: LandingCopy = {
  meta: {
    title: "Hisseki — Proof of Human Process",
    description:
      "Hisseki records an ordered, timestamped creative process: codes derived from Stellar ledgers, written on the canvas and anchored hours or days apart. Anyone can check it from a link or QR code, without an account.",
    ogTitle: "The stroke can be imitated. The trail can't.",
  },
  nav: {
    howItWorks: "How it works",
    demo: "Demo",
    protocol: "Protocol / SDK",
    verify: "Verify a work",
    start: "Start with a passkey",
    studio: "My works",
    menu: "Menu",
    languageLabel: "Language",
  },
  hero: {
    line1: "The stroke can be imitated.",
    line2: "The trail can't.",
    lead: "Hisseki is a protocol and a seal that show your work came from a human process over time. No wallet, no fees for artists, and anyone can check it with a QR code.",
    primary: "Register my first work",
    secondary: "See a verified record",
    trust: ["No wallet", "No fees for artists", "Checkable with a QR"],
    trailLabel: "A trail, as anyone sees it",
    trailSteps: ["Sketch", "Progress", "Final work"],
    sealed: "Sealed",
  },
  problem: {
    title: "A final file doesn't tell how an artwork was made.",
    problemTitle: "Certifying the final file is not enough",
    problemBody: "An AI makes an image in five seconds, and anyone can anchor its hash afterwards.",
    file: "final_artwork.png",
    fileNote: "made in 5 s · hash anchored afterwards",
    processLabel: "Process",
    thesisTitle: "Hisseki certifies the process over time",
    thesisBody:
      "Challenge codes from Stellar ledgers, hours or days apart, visible on the canvas and lined up with your timelapse.",
    liveNote: (network) => `Live from the demo work, read from ${network}`,
    exampleNote: "Example trail",
    more: (n) => `${n} more`,
  },
  how: {
    title: "Three moments. One verifiable trail.",
    lead: "No change to how you work: you draw as always and Hisseki records the time.",
    steps: [
      {
        title: "A challenge on the canvas",
        body: "Hisseki issues a unique code anchored to a Stellar ledger. You keep it visible on a layer or a corner of your canvas.",
      },
      {
        title: "Progress over time",
        body: "Hours or days later you record progress with a new challenge. The distance between ledgers is the proof.",
      },
      {
        title: "A seal anyone can check",
        body: "You seal the final export and the timelapse. You get a link and a QR code anyone can open without an account.",
      },
    ],
    newLedger: "new ledger",
    walkthrough: "The full walkthrough, and what Hisseki does not prove",
    example: "Example",
    videoCaption: "Waranja’s own timelapse of “Calleroza”, from the first lines to the finished piece. Shown with permission.",
  },
  preview: {
    title: "Anyone can check it. No account, no wallet.",
    lead: "This is the link you share with clients, galleries and contests. Codes, ledgers and times are read live from Stellar; the image is re-hashed against its fingerprint on Stellar before it is shown.",
    recorded: "Recorded on Stellar",
    kicker: "Proof of human process, artwork record",
    untitled: "Untitled",
    milestones: (n) => `${n} ${n === 1 ? "milestone" : "milestones"}`,
    onStellar: "on Stellar",
    ofProcess: "of process",
    ledgers: (n) => `${n} ${n === 1 ? "ledger" : "ledgers"}`,
    distinct: "distinct",
    timeline: "Process timeline",
    more: (n) => `${n} more on the full verification page.`,
    open: "Open the verification page",
    scan: "Scan to verify",
    scanNote: "Opens on any phone, no account or wallet.",
    start: "start",
    fileVerified: "File verified",
    fileMismatch: "File mismatch",
    recordedPill: "Recorded",
    finalExport: "final export",
    stampNote: "Last challenge on Stellar. Shown by Hisseki from the chain record, not part of the image.",
  },
  value: {
    title: "A shield for those who create. Trust for those who look.",
    artist: {
      kicker: "For the artist",
      title: "A shield",
      lead: "An instant answer to “this is AI”: a dated, public record of how the work was made.",
      bullets: ["A passkey in one tap: no wallets, no seed phrases", "No fees for you", "Made for digital illustration, painting and design"],
    },
    viewer: {
      kicker: "For clients, galleries and contests",
      title: "Trust you can check",
      lead: "A link or QR code anyone opens on their phone, without an account or a wallet.",
      bullets: [
        "A timeline with dates and ledgers you can check",
        "Hashes of the final export and the timelapse",
        "Built for commissions, galleries and contest rules",
      ],
    },
  },
  protocol: {
    title: ["Not just an app.", "An open primitive on Stellar."],
    lead: "Any creative app can issue challenges, record milestones and seal works with @hisseki/sdk. Hisseki is the first one, not the only one.",
    apps: "Hisseki app, other apps",
    appsNote: "creative apps",
    sdkNote: "open source",
    explore: "Explore the protocol",
    stack: "Protocol stack",
    methods: "SDK methods",
    comments: [
      "// 1 · Open a work",
      "// 2 · A challenge to keep visible on the canvas",
      "// 3 · Anchor progress in a new ledger",
      "// 4 · Seal final export + timelapse",
      "// 5 · Anyone verifies, no wallet",
    ],
  },
  cta: {
    title: "Protect the trail of your process.",
    lead: "Start with a passkey in one tap. No wallet, no fees, and anyone can check it with a QR code.",
    button: "Start free with a passkey",
    haveLink: "Already have a link or QR code from an artist?",
  },
  verifyForm: {
    label: "Verify a work",
    placeholder: "Paste a Hisseki verification link",
    submit: "Verify",
    error: "Paste the verification link from the QR code, or an id like G…/my-work.",
  },
  footer: {
    tagline: "Hisseki, proof of human process on Stellar",
    made: "© 2026 Hisseki. Made in Chile for artists everywhere.",
    footage: "The ambient footage on this page is AI-generated. Every artwork and process we show is human-made.",
  },
  units: { day: "day", days: "days", hour: "hour", hours: "hours", minute: "minute", minutes: "minutes", second: "second", seconds: "seconds" },
  sealedBy: "Sealed by Hisseki",
  sealed: "Sealed",
};

const es: LandingCopy = {
  meta: {
    title: "Hisseki — Prueba de proceso humano",
    description:
      "Hisseki registra el proceso creativo de una obra en el tiempo: códigos de ledgers de Stellar, visibles en el lienzo y anclados con horas o días de distancia. Cualquiera lo comprueba con un enlace o un QR, sin cuenta.",
    ogTitle: "El trazo se puede imitar. El rastro, no.",
  },
  nav: {
    howItWorks: "Cómo funciona",
    demo: "Demo",
    protocol: "Protocolo / SDK",
    verify: "Verificar obra",
    start: "Empezar con Passkey",
    studio: "Mis obras",
    menu: "Menú",
    languageLabel: "Idioma",
  },
  hero: {
    line1: "El trazo se puede imitar.",
    line2: "El rastro, no.",
    lead: "El protocolo y sello que demuestra que tu obra nació de un proceso humano en el tiempo: sin wallets, sin comisiones y verificable con un QR.",
    primary: "Registrar mi primera obra",
    secondary: "Ver demo verificada",
    trust: ["Sin wallet", "Sin comisiones visibles", "Verificable con un QR"],
    trailLabel: "Un rastro, tal como lo ve cualquiera",
    trailSteps: ["Boceto", "Avance", "Obra final"],
    sealed: "Sellada",
  },
  problem: {
    title: "Un archivo final no cuenta cómo nació una obra.",
    problemTitle: "Certificar el archivo final no alcanza",
    problemBody: "Una IA genera una imagen en 5 segundos y cualquiera puede anclar su hash después.",
    file: "obra_final.png",
    fileNote: "generada en 5 s · hash anclado después",
    processLabel: "Proceso",
    thesisTitle: "Hisseki certifica el proceso en el tiempo",
    thesisBody:
      "Desafíos en ledgers de Stellar separados por horas o días, visibles en el lienzo y alineados con tu timelapse.",
    liveNote: (network) => `En vivo desde la obra demo, leído de ${network}`,
    exampleNote: "Rastro de ejemplo",
    more: (n) => `${n} más`,
  },
  how: {
    title: "Tres momentos. Un rastro verificable.",
    lead: "Sin cambiar tu forma de trabajar: dibujas como siempre y Hisseki registra el tiempo.",
    steps: [
      {
        title: "Desafío en el lienzo",
        body: "Hisseki emite un código único anclado en un ledger de Stellar. Lo dejas visible en una capa o esquina de tu lienzo.",
      },
      {
        title: "Avance en el tiempo",
        body: "Horas o días después registras un avance con un nuevo desafío. La distancia entre ledgers es la prueba.",
      },
      {
        title: "Sello verificable con QR",
        body: "Sellas la exportación final y el timelapse. Obtienes un enlace y un QR que cualquiera abre sin cuenta.",
      },
    ],
    newLedger: "nuevo ledger",
    walkthrough: "El recorrido completo, y lo que Hisseki no prueba (en inglés)",
    example: "Ejemplo",
    videoCaption: "El timelapse real de Waranja para «Calleroza», del primer trazo a la obra terminada. Publicado con su permiso.",
  },
  preview: {
    title: "Cualquiera puede comprobarlo. Sin cuenta, sin wallet.",
    lead: "Así se ve el enlace que compartes con clientes, galerías y concursos. Códigos, ledgers y horas se leen en vivo de Stellar; la imagen se vuelve a hashear contra su huella en Stellar antes de mostrarse.",
    recorded: "Registrado en Stellar",
    kicker: "Prueba de proceso humano, ficha de la obra",
    untitled: "Sin título",
    milestones: (n) => `${n} ${n === 1 ? "hito" : "hitos"}`,
    onStellar: "en Stellar",
    ofProcess: "de proceso",
    ledgers: (n) => `${n} ${n === 1 ? "ledger" : "ledgers"}`,
    distinct: "distintos",
    timeline: "Línea de tiempo del proceso",
    more: (n) => `${n} más en la página de verificación completa.`,
    open: "Abrir página de verificación",
    scan: "Escanea para verificar",
    scanNote: "Abre en el teléfono, sin cuenta ni wallet.",
    start: "inicio",
    fileVerified: "Archivo verificado",
    fileMismatch: "Archivo no coincide",
    recordedPill: "Registrado",
    finalExport: "exportación final",
    stampNote: "Último desafío en Stellar. Hisseki lo muestra desde el registro en la cadena; no es parte de la imagen.",
  },
  value: {
    title: "Un escudo para quien crea. Confianza para quien mira.",
    artist: {
      kicker: "Para el artista",
      title: "Un escudo",
      lead: "Defensa instantánea frente a «esto es IA».",
      bullets: ["Passkey en un toque: sin wallets ni frases semilla", "Sin fees visibles para ti", "Pensado para ilustración digital, pintura y diseño"],
    },
    viewer: {
      kicker: "Para clientes, galerías y concursos",
      title: "Confianza comprobable",
      lead: "Un enlace o QR que cualquiera abre en el teléfono sin crear cuenta ni instalar wallet.",
      bullets: [
        "Línea de tiempo con fechas y ledgers verificables",
        "Hash de la exportación final y del timelapse",
        "Ideal para encargos, galerías y bases de concurso",
      ],
    },
  },
  protocol: {
    title: ["No solo una app.", "Una primitiva abierta sobre Stellar."],
    lead: "Cualquier app creativa puede emitir desafíos, registrar hitos y sellar obras con @hisseki/sdk. Hisseki es la primera; no la única.",
    apps: "App Hisseki, otras apps",
    appsNote: "apps creativas",
    sdkNote: "open source",
    explore: "Explorar el protocolo",
    stack: "Capas del protocolo",
    methods: "Métodos del SDK",
    comments: [
      "// 1 · Registra la intención de crear",
      "// 2 · Desafío visible en el lienzo",
      "// 3 · Ancla el avance en un nuevo ledger",
      "// 4 · Sella exportación final + timelapse",
      "// 5 · Cualquiera verifica, sin wallet",
    ],
  },
  cta: {
    title: "Protege el rastro de tu proceso.",
    lead: "Empieza con Passkey en un toque. Sin wallet, sin comisiones visibles, verificable con un QR.",
    button: "Empezar gratis con Passkey",
    haveLink: "¿Ya tienes un enlace o QR de un artista?",
  },
  verifyForm: {
    label: "Verificar obra",
    placeholder: "Pega un enlace de verificación de Hisseki",
    submit: "Verificar",
    error: "Pega el enlace de verificación del QR, o un id como G…/mi-obra.",
  },
  footer: {
    tagline: "Hisseki, prueba de proceso humano sobre Stellar",
    made: "© 2026 Hisseki. Hecho en Chile para artistas en todas partes.",
    footage: "Las imágenes ambientales de esta página son generadas con IA. Toda obra y proceso que mostramos es humano.",
  },
  units: { day: "día", days: "días", hour: "hora", hours: "horas", minute: "minuto", minutes: "minutos", second: "segundo", seconds: "segundos" },
  sealedBy: "Sealed by Hisseki",
  sealed: "Sellada",
};

export const COPY: Record<Locale, LandingCopy> = { en, es };

/** "+3 days" → "+3 días": formatGap speaks English; the units are the only words in it. */
export function localizeGap(gap: string, locale: Locale): string {
  if (locale === "en") return gap;
  return gap.replace(/\bdays\b/, "días").replace(/\bday\b/, "día");
}

export function localizeUnit(unit: string, copy: LandingCopy): string {
  return (copy.units as Record<string, string>)[unit] ?? unit;
}
