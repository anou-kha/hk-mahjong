/**
 * Everything only Ridiculous Mode uses: its effects, the creatures and their
 * big sequences. Loaded on its own (see lazyRidiculous.ts), so players who
 * never turn the mode on never download it.
 */

export { cloudArrival, jadeImpact, jadeResonance, scoreStreams, sealStamp, turnTrail } from './ridiculous';
export { kongWrath, pungDragon, ridiculousFinale, springOfSeasons } from './sequences';
export { warmCreaturesSoon } from './creatures/warm';
