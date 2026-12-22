/* global console, process */
import { drawPlace } from "./place.ts";
const p = drawPlace(process.argv[2], "M0-14");
console.log(`export GOLDEN_PATH_SEED=${p.seed} GOLDEN_PATH_PLACE_KEY=${p.key}`);
