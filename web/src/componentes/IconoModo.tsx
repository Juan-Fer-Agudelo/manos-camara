type Props = { nombre: string; className?: string }

const trazos: Record<string, React.ReactNode> = {
  lineas: (
    <>
      <path d="M5 17c5-9 9 7 14-3" />
      <circle cx="5" cy="17" r="2" />
      <circle cx="19" cy="14" r="2" />
    </>
  ),
  puntos: (
    <>
      <path d="M8 20V9m3 11V5m3 15V7m3 13v-9M8 12 5 9" />
      <circle cx="11" cy="5" r="1" />
      <circle cx="14" cy="7" r="1" />
    </>
  ),
  figuras: (
    <>
      <circle cx="8" cy="8" r="3" />
      <path d="m16 5 3 6h-6zM6 15h6v6H6z" />
    </>
  ),
  gestos: (
    <>
      <path d="M7 21V10m3 11V4m4 17V7m4 14V10M7 13 4 10" />
      <path d="M4 10c-2 4 0 11 7 11h3" />
    </>
  ),
  caras: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 10h2m4 0h2m-7 5c2 2 4 2 6 0" />
    </>
  ),
  fondo: (
    <>
      <path d="M4 19 9 9l4 6 3-4 4 8z" />
      <circle cx="17" cy="6" r="2" />
    </>
  ),
  recortar: (
    <>
      <path d="M8 3v13a3 3 0 0 0 3 3h10M3 8h13a3 3 0 0 1 3 3v10" />
    </>
  ),
  pintar: (
    <>
      <path d="m5 19 2-6L17 3l4 4-10 10z" />
      <path d="m14 6 4 4M5 19l5-2" />
    </>
  ),
  piano: (
    <>
      <path d="M3 6h18v12H3zM7 6v7m5-7v7m5-7v7M5 18V6m5 12V6m5 12V6m4 12V6" />
    </>
  ),
  burbujas: (
    <>
      <circle cx="9" cy="14" r="5" />
      <circle cx="16" cy="7" r="3" />
      <circle cx="18" cy="17" r="2" />
    </>
  ),
  ppt: (
    <>
      <path d="M8 20V9m3 11V5m3 15V7m3 13v-9M8 12 5 9c-2 4 0 11 7 11" />
    </>
  ),
  efectos: (
    <>
      <path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  instrumentos: (
    <>
      <path d="M4 18h16M6 18V8h4v10m4 0V4h4v14" />
      <path d="M5 6h6m2-4h6" />
    </>
  ),
  documento: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v5h5M9 12h6m-6 4h6" />
    </>
  ),
  triki: (
    <>
      <path d="M9 3 7 21m10-18-2 18M3 9h18M3 16h18" />
      <path d="m4 4 4 4m0-4L4 8" />
      <circle cx="17" cy="13" r="2" />
    </>
  ),
}

export function IconoModo({ nombre, className }: Props) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {trazos[nombre]}
    </svg>
  )
}
