/*
 * The NI Care price table, shared by /membership and /ni-care.
 *
 * It exists as one component for the same reason the figures come from one
 * typed catalogue: two copies of a price table drift, and the first anyone knows
 * is a client quoting the cheaper page. The descriptions are the approved
 * handover wording, which is identical on both screens.
 *
 * On a phone the table reflows to stacked rows — the header row is hidden and
 * each cell carries its own label — so it stays readable at 320px without a
 * horizontal scroll.
 */
import {
  CARE_PRICES,
  standardLabel,
  memberLabel,
  type ServicePrice,
} from '@natural-intelligence/db/pricing'

interface CareService {
  name: string
  detail: string
  price: ServicePrice
}

export const CARE_SERVICES: readonly CareService[] = [
  {
    name: 'Initial NI Care Review',
    detail:
      'A standalone episode of care: organised intake, your Health Story, ' +
      'practitioner preparation and review, a consultation, a Protocol signed ' +
      'by your practitioner, defined coordination and one defined follow-up.',
    price: CARE_PRICES.initial_care_review,
  },
  {
    name: 'Follow-up Review',
    detail: 'A further review of your progress.',
    price: CARE_PRICES.follow_up_review,
  },
  {
    name: 'Focused Check-in',
    detail: 'One defined matter.',
    price: CARE_PRICES.focused_check_in,
  },
  {
    name: 'Specialist Contribution',
    detail: 'Input from another NI specialist, scoped and agreed with you first.',
    price: CARE_PRICES.specialist_contribution,
  },
]

/** The approved footnote. Identical on both screens, so it lives here too. */
export const WORKING_PRICES_NOTE =
  'Working prices. More complex requirements are scoped and agreed individually ' +
  'before anything begins. Final prices are confirmed before NI Care opens. ' +
  'NI Care is not a subscription: choose only what helps.'

export function CarePriceTable() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border-default bg-surface-raised">
      <table className="w-full text-left">
        <caption className="sr-only">
          NI Care working prices, standard and member
        </caption>
        <thead className="hidden border-b border-border-muted sm:table-header-group">
          <tr>
            <th scope="col" className="px-6 py-4 text-sm font-semibold text-text-primary">
              Service
            </th>
            <th scope="col" className="px-6 py-4 text-right text-sm font-semibold text-text-primary">
              Standard
            </th>
            <th scope="col" className="px-6 py-4 text-right text-sm font-semibold text-text-primary">
              Member price
            </th>
          </tr>
        </thead>
        <tbody>
          {CARE_SERVICES.map((s) => (
            <tr
              key={s.name}
              className="block border-b border-border-muted last:border-0 sm:table-row"
            >
              <th
                scope="row"
                className="block px-6 pt-5 text-left align-top sm:table-cell sm:py-5"
              >
                <span className="font-semibold text-text-primary">{s.name}</span>
                {/*
                  font-REGULAR, not font-normal. This design system's weight scale
                  is light/regular/medium/semibold/bold, so Tailwind never emits
                  .font-normal — the class does nothing, and silently left this
                  text inheriting the browser's bold <th>. See
                  lib/deadClasses.test.ts.
                */}
                <span className="mt-1 block max-w-prose text-sm font-regular text-text-secondary">
                  {s.detail}
                </span>
              </th>
              <td className="block px-6 pt-3 sm:table-cell sm:py-5 sm:text-right sm:align-top">
                <span className="text-xs uppercase tracking-wide text-text-muted sm:hidden">
                  Standard{' '}
                </span>
                <span className="font-semibold text-text-primary">
                  {standardLabel(s.price)}
                </span>
              </td>
              <td className="block px-6 pb-5 pt-1 sm:table-cell sm:py-5 sm:text-right sm:align-top">
                <span className="text-xs uppercase tracking-wide text-text-muted sm:hidden">
                  Member{' '}
                </span>
                <span className="font-semibold text-text-brand">
                  {memberLabel(s.price).replace(/^Members\s+/, '')}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
