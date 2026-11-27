// Sustituto de next/link: un <a> que navega dentro de la app sin recargar.
import type { AnchorHTMLAttributes, MouseEvent } from "react"
import { navegar } from "@/router"

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string; prefetch?: boolean; replace?: boolean }

export default function Link({ href, onClick, prefetch: _p, replace, target, ...rest }: Props) {
  const clic = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navegar(href, { replace })
  }
  return <a href={"#" + href} target={target} onClick={clic} {...rest} />
}
