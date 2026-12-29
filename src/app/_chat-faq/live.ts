/**
 * What the chat box answers from the clinic's own rows, with nobody writing it.
 *
 * «چه خدماتی دارید؟», «چه پزشکانی دارید؟», «دکتر نادری چه خدماتی ارائه می‌دهد؟»
 * and «قیمت لیزر» are not questions for the desk to type an answer to: the
 * services, their prices and the doctors are rows the clinic already keeps, and
 * an answer typed once is wrong the day one of them changes. So `ask` reads those
 * rows on every question and this file turns them into the reply — a doctor
 * added, renamed or taken off a service is in the very next answer.
 *
 * It answers only what it is sure is one of those questions. A sentence that
 * names a service and something else («لیزر درد دارد؟») is not about the row, and
 * goes on to the clinic's stored questions.
 */

import { formatMoney, PERSIAN_LIST_SEPARATOR, renderMessage } from '@/core/localization'

import { live as words } from './catalog'
import { fold, general, things, treatment } from './search'

export interface ServiceFact {
  readonly name: string
  readonly minutes: number
  readonly sessions: number
  /** `null` when the clinic does not show this service's price on its site. */
  readonly price: bigint | null
  /** The ids of the doctors who offer it. */
  readonly doctorIds: readonly string[]
}

export interface DoctorFact {
  readonly id: string
  readonly firstName: string
  readonly lastName: string
}

export interface Facts {
  readonly clinic: string
  readonly services: readonly ServiceFact[]
  readonly doctors: readonly DoctorFact[]
}

/** The most rows one reply lists; the rest are counted. */
const LIST_MAX = 12
/** The most doctors or services one reply describes in full. */
const CARD_MAX = 3

const set = (line: string) => new Set(things(line))
const ABOUT = set(words.about)
const LIST_SERVICES = set(words.listServices)
const LIST_DOCTORS = set(words.listDoctors)
const DOCTOR = things(words.listDoctors)[0] ?? ''
const SKILL = set(words.skill)
const GREETING = new Set([...words.greeting.split(' ').map(fold), ...things(words.greeting)])
const THANKS = new Set(words.thanksWords.split(' ').map(fold))
const FILLER = new Set([...words.filler.split(' ').map(fold), ...things(words.filler)])

const within = (asked: readonly string[], allowed: ReadonlySet<string>) =>
  asked.every((thing) => allowed.has(thing))

const fullName = (doctor: DoctorFact) => `${doctor.firstName} ${doctor.lastName}`.trim()
const bullet = (line: string) => `• ${line}`

/**
 * The words of a service's name that tell it from another service.
 *
 * «تخصصی» in «فیشیال تخصصی» reads as «پزشک», and «مو» is in half the names a
 * skin clinic has; neither picks a service out. A treatment's own name does, and
 * so does any other word long enough to be one.
 */
function marks(name: string): string[] {
  return things(name).filter(
    (thing) => treatment.has(thing) || (thing.length >= 3 && !general.has(thing)),
  )
}

/** Whether a folded sentence holds a folded name, word for word and in order. */
function holds(sentence: readonly string[], name: string): boolean {
  const parts = name.split(' ').filter((part) => part !== '')
  if (parts.length === 0) return false
  return sentence.some((_, at) => parts.every((part, i) => sentence[at + i] === part))
}

/** The reply to a sentence the clinic's own rows answer, or `null` when they do not. */
export function live(question: string, facts: Facts): string | null {
  const sentence = fold(question).split(' ')
  // «لیست»، «مشخصات» and «چند نفر» ask for the rows and are not a subject of their own.
  const asked = things(question).filter((thing) => !FILLER.has(thing))

  const doctors = facts.doctors.filter((doctor) => holds(sentence, fold(doctor.lastName)))
  // «دکتر نادری» with two doctors of that name is the one whose first name is there too.
  const exact = doctors.filter((doctor) => holds(sentence, fold(fullName(doctor))))
  const named = exact.length > 0 ? exact : doctors
  const services = facts.services.filter((service) =>
    marks(service.name).some((mark) => asked.includes(mark)),
  )

  if (named.length > 0 || services.length > 0) {
    const names = new Set([
      ...named.flatMap((doctor) => things(fullName(doctor))),
      ...services.flatMap((service) => things(service.name)),
    ])
    const rest = asked.filter((thing) => !names.has(thing))
    // Something else is being asked about them, which no row answers.
    if (!within(rest, ABOUT)) return null
    if (named.length > 0) {
      return named
        .slice(0, CARD_MAX)
        .map((doctor) => doctorCard(doctor, facts))
        .join('\n\n')
    }
    return [
      ...services.slice(0, CARD_MAX).map((service) => serviceCard(service, facts)),
      words.book,
    ].join('\n\n')
  }

  // «سلام، خوبید؟» is a greeting with nothing asked after it.
  if (asked.every((thing) => GREETING.has(thing))) {
    if (sentence.some((word) => GREETING.has(word))) {
      return renderMessage(words.hello, { clinic: facts.clinic })
    }
    return asked.length === 0 && sentence.some((word) => THANKS.has(word)) ? words.thanks : null
  }
  if (within(asked, SKILL)) return words.skills
  if (asked.includes(DOCTOR) && within(asked, LIST_DOCTORS)) return doctorList(facts)
  if (within(asked, LIST_SERVICES)) return serviceList(facts)
  return null
}

function minutes(count: number): string {
  return renderMessage(words.minutes, { count })
}

function priceOf(service: ServiceFact): string | null {
  return service.price === null ? null : formatMoney(service.price)
}

function capped(lines: readonly string[]): string[] {
  if (lines.length <= LIST_MAX) return [...lines]
  return [
    ...lines.slice(0, LIST_MAX),
    renderMessage(words.more, { count: lines.length - LIST_MAX }),
  ]
}

function serviceList(facts: Facts): string {
  if (facts.services.length === 0) return words.noServices
  const lines = facts.services.map((service) =>
    bullet([service.name, minutes(service.minutes), priceOf(service)].filter(Boolean).join(' — ')),
  )
  return [
    renderMessage(words.services, { clinic: facts.clinic, count: facts.services.length }),
    ...capped(lines),
    words.book,
  ].join('\n')
}

function offered(doctor: DoctorFact, facts: Facts): string[] {
  return facts.services
    .filter((service) => service.doctorIds.includes(doctor.id))
    .map((service) => service.name)
}

function doctorList(facts: Facts): string {
  if (facts.doctors.length === 0) return words.noDoctors
  const lines = facts.doctors.map((doctor) => {
    const title = renderMessage(words.doctorTitle, { name: fullName(doctor) })
    const names = offered(doctor, facts)
    return bullet(names.length === 0 ? title : `${title} — ${names.join(PERSIAN_LIST_SEPARATOR)}`)
  })
  return [
    renderMessage(words.doctors, { clinic: facts.clinic, count: facts.doctors.length }),
    ...capped(lines),
    words.book,
  ].join('\n')
}

function doctorCard(doctor: DoctorFact, facts: Facts): string {
  const name = fullName(doctor)
  const names = offered(doctor, facts)
  if (names.length === 0) return renderMessage(words.doctorBare, { name })
  return [renderMessage(words.doctor, { name }), ...capped(names.map(bullet)), words.book].join(
    '\n',
  )
}

function serviceCard(service: ServiceFact, facts: Facts): string {
  const price = priceOf(service)
  const names = facts.doctors
    .filter((doctor) => service.doctorIds.includes(doctor.id))
    .map((doctor) => renderMessage(words.doctorTitle, { name: fullName(doctor) }))
  return [
    service.name,
    renderMessage(words.duration, { minutes: minutes(service.minutes) }),
    service.sessions > 1 ? renderMessage(words.sessions, { count: service.sessions }) : null,
    price === null ? words.priceHidden : renderMessage(words.price, { price }),
    names.length === 0
      ? null
      : renderMessage(words.by, { names: names.join(PERSIAN_LIST_SEPARATOR) }),
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
}
