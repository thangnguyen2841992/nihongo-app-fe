/** Clock times around the world. The browser's time zone data takes care of summer time. */
export interface Place { country: string; city: string; zone: string }

export const PLACES: readonly Place[] = [
  { country: 'Nhật Bản', city: 'Tokyo', zone: 'Asia/Tokyo' },
  { country: 'Việt Nam', city: 'Hà Nội', zone: 'Asia/Ho_Chi_Minh' },
  { country: 'Hàn Quốc', city: 'Seoul', zone: 'Asia/Seoul' },
  { country: 'Trung Quốc', city: 'Bắc Kinh', zone: 'Asia/Shanghai' },
  { country: 'Đài Loan', city: 'Đài Bắc', zone: 'Asia/Taipei' },
  { country: 'Singapore', city: 'Singapore', zone: 'Asia/Singapore' },
  { country: 'Thái Lan', city: 'Bangkok', zone: 'Asia/Bangkok' },
  { country: 'Malaysia', city: 'Kuala Lumpur', zone: 'Asia/Kuala_Lumpur' },
  { country: 'Indonesia', city: 'Jakarta', zone: 'Asia/Jakarta' },
  { country: 'Philippines', city: 'Manila', zone: 'Asia/Manila' },
  { country: 'Ấn Độ', city: 'New Delhi', zone: 'Asia/Kolkata' },
  { country: 'UAE', city: 'Dubai', zone: 'Asia/Dubai' },
  { country: 'Úc', city: 'Sydney', zone: 'Australia/Sydney' },
  { country: 'New Zealand', city: 'Auckland', zone: 'Pacific/Auckland' },
  { country: 'Nga', city: 'Moskva', zone: 'Europe/Moscow' },
  { country: 'Anh', city: 'London', zone: 'Europe/London' },
  { country: 'Pháp', city: 'Paris', zone: 'Europe/Paris' },
  { country: 'Đức', city: 'Berlin', zone: 'Europe/Berlin' },
  { country: 'Ý', city: 'Rome', zone: 'Europe/Rome' },
  { country: 'Tây Ban Nha', city: 'Madrid', zone: 'Europe/Madrid' },
  { country: 'Séc', city: 'Praha', zone: 'Europe/Prague' },
  { country: 'Ba Lan', city: 'Warszawa', zone: 'Europe/Warsaw' },
  { country: 'Mỹ (miền Đông)', city: 'New York', zone: 'America/New_York' },
  { country: 'Mỹ (miền Tây)', city: 'Los Angeles', zone: 'America/Los_Angeles' },
  { country: 'Canada', city: 'Toronto', zone: 'America/Toronto' },
  { country: 'Brazil', city: 'São Paulo', zone: 'America/Sao_Paulo' },
]

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']
const SHORT_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const MINUTE = 60_000
const DAY = 1440 * MINUTE
const formats = new Map<string, Intl.DateTimeFormat>()

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The wall clock of `zone`, as if it were UTC. */
function wallClock(at: number, zone: string): number {
  let format = formats.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    formats.set(zone, format)
  }
  const part = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]))
  return Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!, part.second!)
}

/** What a clock and a calendar show in `zone`. */
export function clockIn(at: number, zone: string) {
  const wall = new Date(wallClock(at, zone))
  const two = (value: number) => String(value).padStart(2, '0')
  const day = `${two(wall.getUTCDate())}/${two(wall.getUTCMonth() + 1)}`
  return {
    time: `${two(wall.getUTCHours())}:${two(wall.getUTCMinutes())}`,
    seconds: two(wall.getUTCSeconds()),
    weekday: WEEKDAYS[wall.getUTCDay()]!,
    shortWeekday: SHORT_WEEKDAYS[wall.getUTCDay()]!,
    day,
    date: `${day}/${wall.getUTCFullYear()}`,
  }
}

/** "Hôm nay · nhanh hơn 2 giờ": how `zone` differs from `home`. */
export function difference(at: number, zone: string, home: string): string {
  const there = wallClock(at, zone), here = wallClock(at, home)
  const days = Math.floor(there / DAY) - Math.floor(here / DAY)
  const minutes = Math.round((there - here) / MINUTE)
  const hours = Math.floor(Math.abs(minutes) / 60), rest = Math.abs(minutes) % 60
  const amount = [hours && `${hours} giờ`, rest && `${rest} phút`].filter(Boolean).join(' ')
  return `${days > 0 ? 'Ngày mai' : days < 0 ? 'Hôm qua' : 'Hôm nay'} · ${minutes ? `${minutes > 0 ? 'nhanh' : 'chậm'} hơn ${amount}` : 'cùng giờ'}`
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
/** By country or city, with or without Vietnamese accents. */
export function findPlaces(query: string): Place[] {
  const wanted = plain(query.trim())
  return PLACES.filter(place => plain(`${place.country} ${place.city}`).includes(wanted))
}
