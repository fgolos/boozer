import { ListGroup, ListRow, SectionHeader } from '@/components/ui/Surfaces'
import { ButtonLink } from '@/components/ui/Button'
import { STATUS_LABEL, bottleFacts, compareBottles, isActive, type BarBottle } from '@/lib/bar'
import { route } from '@/lib/routes'
import { BottleFacts } from '@/app/bar/BottleLabels'

/** The Item's physical bottles, including finished and removed history. */
export default function ItemBar({ itemId, bottles, returnTo }: { itemId: string; bottles: BarBottle[]; returnTo: string }) {
  const active = bottles.filter((bottle) => isActive(bottle.status)).length
  return (
    <section className="space-y-2">
      <SectionHeader
        title="In My Bar"
        count={bottles.length ? active : undefined}
        action={<ButtonLink href={route.bottleNew({ itemId, returnTo })} variant="ghost" className="-mr-3">Add bottle</ButtonLink>}
      />
      {bottles.length > 0 && (
        <ListGroup>
          {[...bottles].sort(compareBottles).map((bottle) => (
            <ListRow
              key={bottle.id}
              href={route.bottle(bottle.id, returnTo)}
              title={STATUS_LABEL[bottle.status]}
              subtitle={bottleFacts(bottle).length ? <BottleFacts bottle={bottle} /> : 'No details'}
            />
          ))}
        </ListGroup>
      )}
    </section>
  )
}
