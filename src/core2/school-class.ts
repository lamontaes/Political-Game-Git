/**
 * Who is in this school year's classes (CTO, Dec 4, 2026, the school row's
 * one rule): the yearly outcome sorts people into a grade by their age on the
 * school year's first day, and the school engine and the opening's school
 * code use the same test. A leaf file: it imports only data, so any engine
 * can read it without joining an import ring.
 */
import data from "./data/school/outcomes.json" with { type: "json" };
import days from "./data/school-days.json" with { type: "json" };
import { ageInYears } from "./kernel/dates";

/** The year the school year began in (its first day is September 1). */
export function schoolStartYear(date: string, firstDay: string): number {
  const year = Number(date.slice(0, 4));
  return date.slice(5) >= firstDay ? year : year - 1;
}

/**
 * The school year whose class counts on `date`: the one in session, and over
 * the summer after the base year's last day, the one about to begin, so a
 * senior who graduated in June is past the class in August (the tuition
 * ranking each August is for the year about to start).
 */
export function classYearOn(date: string): number {
  const md = date.slice(5);
  if (md > days.schoolYear.lastDay && md < days.schoolYear.firstDay)
    return Number(date.slice(0, 4));
  return schoolStartYear(date, days.schoolYear.firstDay);
}

/**
 * A person's age on the first day of the school year that began in
 * `startYear`: the age the yearly outcome sorts them into a grade by.
 */
export function classAgeOn(birthDate: string, startYear: number): number {
  return ageInYears(birthDate, `${startYear}-09-01`);
}

/** The class age of the graduating class: the last grade's age on the first day of the year. */
export function lastClassAge(): number {
  return data.gradeAgeFirst + data.tested.graduation;
}

/**
 * Whether a person is a student on `date`: old enough for the first grade
 * (`firstAge`, today's age) and in a class the yearly outcome counts this
 * school year (`classYearOn`). A student who turns 18 before the year's
 * last day is in school until it ends and graduates with the class.
 */
export function inSchoolClassOn(
  birthDate: string,
  date: string,
  firstAge: number,
): boolean {
  return (
    ageInYears(birthDate, date) >= firstAge &&
    classAgeOn(birthDate, classYearOn(date)) <= lastClassAge()
  );
}

/** Whether a person is past the last class on `date`: the year's graduating class has gone, so they are an adult to the school engine. */
export function pastSchoolClassOn(birthDate: string, date: string): boolean {
  return classAgeOn(birthDate, classYearOn(date)) > lastClassAge();
}
