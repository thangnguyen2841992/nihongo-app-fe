import type { BeastKind } from '@/api/game'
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

/** Pictures of "Loạn Tinh Hải". To use your own, replace the files in `assets/star-sea` under the same names. */
export const beastArt: Record<BeastKind, string> = { turtle, dragon, octopus, eel }
export const islandArt = [island1, island2, island3]
const treasures: Record<string, string> = { PEARL: pearl, MIRROR: mirror, SWORD: sword, GOURD: gourd, BELL: bell, SHIELD: shield, LAMP: lamp, CAULDRON: cauldron }
export const treasureArt = (code: string) => treasures[code] ?? pearl
