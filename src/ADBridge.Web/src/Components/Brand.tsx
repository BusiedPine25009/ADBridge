// Единый логотип ADBridge со ссылкой и SVG-знаком.
import { useLocale } from '../Localization/LanguageSettings'
import { Link } from 'react-router-dom'
import type { LinkProps } from 'react-router-dom'

export default function Brand({ className = '', ...link }: LinkProps) {
  useLocale()
  return <Link {...link} className={'brand ' + className}>
    <img className="brand-mark" src={import.meta.env.BASE_URL + 'adbridge-symbol.svg'} width={36} height={36} alt="" />
    <span>ADBridge</span>
  </Link>
}
