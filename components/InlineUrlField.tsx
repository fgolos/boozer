import { getProductUrlLink } from '@/lib/types'
import InlineField, { inlineFieldTrailingClass } from '@/components/InlineField'

type Props = { id?: string; value: string; onChange: (value: string) => void; placeholder?: string }

export default function InlineUrlField({ id, value, onChange, placeholder = 'https://example.com' }: Props) {
  const link = getProductUrlLink(value)
  return (
    <InlineField id={id} type="url" value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder} title={value || undefined}
      trailing={link ? (
        <a href={link.href} target="_blank" rel="noopener noreferrer" title={link.label}
          className={`ui-focus ${inlineFieldTrailingClass} text-brand-strong underline`}>{link.label}</a>
      ) : null}
    />
  )
}
