export function splitLinkifiedText(text: string) {
  const urlRegex = /https?:\/\/[^\s]+/gi
  const parts: { text: string; isUrl: boolean }[] = []
  let lastIndex = 0

  for (const match of text.matchAll(urlRegex)) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), isUrl: false })
    }
    parts.push({ text: match[0], isUrl: true })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), isUrl: false })
  }

  return parts
}
