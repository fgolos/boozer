import { ButtonLink } from '@/components/ui/Button'

type Props = {
  href: string
}

export default function CancelLink({ href }: Props) {
  return (
    <ButtonLink href={href} variant="secondary">Cancel</ButtonLink>
  )
}
