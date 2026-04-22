type Props = {
  text: string
  linkClassName?: string
}

export default function LinkifiedText({ text, linkClassName }: Props) {
  const urlRegex = /https?:\/\/[^\s]+/g
  const parts: { text: string; isUrl: boolean }[] = []
  let lastIndex = 0
  let match

  while ((match = urlRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), isUrl: false })
    }
    parts.push({ text: match[0], isUrl: true })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), isUrl: false })
  }

  return (
    <>
      {parts.map((part, index) =>
        part.isUrl ? (
          <a
            key={index}
            href={part.text}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClassName}
          >
            {part.text}
          </a>
        ) : (
          <span key={index}>{part.text}</span>
        )
      )}
    </>
  )
}