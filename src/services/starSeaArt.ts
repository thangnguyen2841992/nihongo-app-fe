import type { BeastKind } from '@/api/game'
import type { GuardKind } from '@/api/starSea'
import type { RegionId } from '@/services/seaCourse'
import bell from '@/assets/star-sea/treasure-bell.svg'
import cauldron from '@/assets/star-sea/treasure-cauldron.svg'
import dragon from '@/assets/star-sea/beast-dragon.svg'
import eel from '@/assets/star-sea/beast-eel.svg'
import gourd from '@/assets/star-sea/treasure-gourd.svg'
import island1 from '@/assets/star-sea/island-1.svg'
import island2 from '@/assets/star-sea/island-2.svg'
import island3 from '@/assets/star-sea/island-3.svg'
import lamp from '@/assets/star-sea/treasure-lamp.svg'
import mirror from '@/assets/star-sea/treasure-mirror.svg'
import octopus from '@/assets/star-sea/beast-octopus.svg'
import pearl from '@/assets/star-sea/treasure-pearl.svg'
import shield from '@/assets/star-sea/treasure-shield.svg'
import sword from '@/assets/star-sea/treasure-sword.svg'
import turtle from '@/assets/star-sea/beast-turtle.svg'
import boat from '@/assets/star-sea/boat.svg'
import city from '@/assets/star-sea/city.svg'
import palace from '@/assets/star-sea/palace.svg'
import ape from '@/assets/thien-nam/beast-ape.svg'
import array from '@/assets/thien-nam/array.svg'
import eagle from '@/assets/thien-nam/beast-eagle.svg'
import serpent from '@/assets/thien-nam/beast-serpent.svg'
import stop1 from '@/assets/thien-nam/stop-1.svg'
import stop2 from '@/assets/thien-nam/stop-2.svg'
import stop3 from '@/assets/thien-nam/stop-3.svg'
import swordRider from '@/assets/thien-nam/sword.svg'
import village from '@/assets/thien-nam/village.svg'
import wolf from '@/assets/thien-nam/beast-wolf.svg'

/** Pictures of the two maps. To use your own, replace the files in `assets/star-sea` or `assets/thien-nam` under the same names. */
export const beastArt: Record<BeastKind, string> = { turtle, dragon, octopus, eel }
/** The beasts that guard the places of both maps. */
export const guardArt: Record<GuardKind, string> = { ...beastArt, wolf, ape, serpent, eagle }
/** Where the way begins and ends, its places in turn, and what carries the learner. */
export const mapArt: Record<RegionId, { start: string; stops: string[]; end: string; traveller: string }> = {
  THIEN_NAM: { start: village, stops: [stop1, stop2, stop3], end: array, traveller: swordRider },
  LOAN_TINH_HAI: { start: city, stops: [island1, island2, island3], end: palace, traveller: boat },
}
const treasures: Record<string, string> = { PEARL: pearl, MIRROR: mirror, SWORD: sword, GOURD: gourd, BELL: bell, SHIELD: shield, LAMP: lamp, CAULDRON: cauldron }
export const treasureArt = (code: string) => treasures[code] ?? pearl
