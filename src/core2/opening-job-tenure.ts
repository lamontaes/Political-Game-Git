/**
 * How long a worker has held the job they hold on day one, from the world's
 * own rules for leaving a job (CTO, Dec 8, 2026: "Job tenure: derive it from
 * the world's own hiring and quit history"). The jobs engine and the past's
 * working lives lose a worker by two pulls a quarter, layoffs
 * (`pastWorkLayoffsPerQuarter`) and quits (`pastWorkQuitsPerQuarter`), each
 * times the worker's age factor (`workAgeFactor`: the young move on sooner).
 * Walking back from day one, a job survives each quarter against those pulls
 * at the age the worker was then; it began where the pulls add up to the
 * worker's own share of them (`draw`, an exponential share: its median is
 * the natural log of two). No published tenure table is read.
 */
import { parameter as p } from "./parameters";
import { stopgap } from "./stopgaps";

/** Years before day one the job began, for a worker of `age` whose pulls add up to `draw`. */
export function openingTenureYears(age: number, draw: number): number {
  // stopgapId: SG-LABOR-opening-tenure-steady-economy
  stopgap("SG-LABOR-opening-tenure-steady-economy");
  const perQuarter =
    p("pastWorkLayoffsPerQuarter") + p("pastWorkQuitsPerQuarter");
  const quartersPerYear = p("daysPerMeanYear") / p("pastWorkDaysPerQuarter");
  const youngest = p("pastWorkYoungestAge");
  let years = 0;
  let left = Math.max(0, draw);
  // A worker's quarters run back to the youngest working age; past it the
  // pull stays at that age's (the caller caps the start at working age).
  for (;;) {
    const at = Math.max(age - years, youngest);
    const pull =
      perQuarter *
      Math.pow(
        at / p("pastWorkAgeReferenceYears"),
        -p("pastWorkAgeElasticity"),
      );
    if (pull >= left) return years + left / pull / quartersPerYear;
    left -= pull;
    years += 1 / quartersPerYear;
    if (age - years < youngest) return years + left / pull / quartersPerYear;
  }
}
