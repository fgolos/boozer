import type { ReactNode } from 'react'
import { splitLinkifiedText } from '@/lib/linkified-text'

type Props = {
  text: string
  linkClassName?: string
  linkText?: (url: string) => ReactNode
}
export default function LinkifiedText({ text, linkClassName, linkText }: Props) {
  return (
    <>
      {splitLinkifiedText(text).map((part, index) =>
        part.isUrl ? (
          <a
            key={index}
            href={part.text}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClassName}
            aria-label={linkText ? part.text : undefined}
            title={linkText ? part.text : undefined}
          >
            {linkText ? linkText(part.text) : part.text}
          </a>
        ) : (
          <span key={index}>{part.text}</span>
        )
      )}
    </>
  )
}
