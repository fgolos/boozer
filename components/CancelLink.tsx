import { ButtonLink } from '@/components/ui/Button'

type Props = {
  href: string
  replace?: boolean
}

export default function CancelLink({ href, replace }: Props) {
  return (
    <ButtonLink href={href} replace={replace} variant="secondary">Cancel</ButtonLink>
  )
}
