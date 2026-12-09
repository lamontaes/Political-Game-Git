/**
 * The town's public school district as an employer (closes the core side of
 * SG-GOV-REACH-B-public-school-staff). Its teachers are what the generated
 * town's own pay keeps (its residents' day's pay at the strength by which
 * public school pay follows a place's earnings, over a teacher's day's pay),
 * taken from the workers the opening couldn't place (jobless adults of
 * working age, in seeded order; seeded generation of who exists). Each new job
 * copies a recorded teacher's job, timetable and pay calendar (occupation, OEWS
 * pay and school-day hours), and the district copies the town's police
 * department's record. It then joins the town government's pay group
 * (`withDistrictPayAuthority`), so the treasury pays its teachers.
 * Opening generation only.
 */
import { ageOnDate, makeIsoDate } from "./kernel/dates";
import { stableHash } from "./kernel/ids";
import data from "./data/opening-public-schools.json" with { type: "json" };
import { parameter as p } from "./parameters";
import { openingWorkCommitments } from "./modules/work";
import { withDistrictPayAuthority } from "./opening-department-pay";
import type {
  CoreInput,
  JobInput,
  OrganizationInput,
  WorkCommitmentInput,
} from "./types";
import type { WorkPayrollCalendarInput } from "./modules/business";
import { outsideLaborForce } from "./gov-rules/place-population";

export interface PublicSchoolDistrictReceipt {
  organizationId: string;
  schoolAgeChildren: number;
  teachers: number;
  unplacedWorkers: number;
  /** The town's residents' day's pay the district's teachers are paid from. */
  townEarningsDailyMinor: number;
  /** The teachers that pay keeps, before the workers the opening couldn't place and the town's children limit them. */
  teachersPaid: number;
}

const has = (row: { classification?: string }, prefix: string) =>
  (row.classification ?? "").startsWith(prefix);

export function withPublicSchoolDistrict(input: CoreInput): {
  input: CoreInput;
  receipt?: PublicSchoolDistrictReceipt;
} {
  const start = makeIsoDate(input.startedAt);
  const organizations = new Map(input.organizations.map((o) => [o.id, o]));
  if (input.organizations.some((o) => has(o, data.classification)))
    return { input };
  const police = input.organizations.find((o) =>
    has(o, data.organizationTemplate),
  );
  if (!police) return { input };
  const town = police.placeId;
  const commitmentOf = (jobId?: string) =>
    (input.workCommitments ?? []).find((row) => row.jobId === jobId);
  const calendarOf = (commitmentId?: string) =>
    (input.workPayrollCalendars ?? []).find((row) =>
      row.workCommitmentIds.includes(commitmentId ?? ""),
    );
  let template = input.jobs.find(
    (job) =>
      job.occupationClassification === data.teacherOccupation &&
      has(organizations.get(job.organizationId) ?? {}, data.templateEmployer),
  );
  let commitment = commitmentOf(template?.id);
  let calendar = calendarOf(commitment?.id);
  if (!template || !commitment || !calendar) {
    // No recorded teacher to copy: a teacher's job at the national median
    // teacher pay on a school-day timetable, paid on the police
    // department's calendar (the town's other public payroll).
    const officer = input.jobs.find((job) => job.organizationId === police.id);
    const officerCalendar = calendarOf(commitmentOf(officer?.id)?.id);
    if (!officer || !officerCalendar) return { input };
    const hourly = Math.round(
      (p("openingTeacherAnnualWageUsd") * p("minorPerDollar")) /
        p("annualWorkHours"),
    );
    const hours = p("openingTeacherHoursDaily");
    template = {
      ...officer,
      id: `job:public-schools:template:${town}`,
      title: data.teacherTitle,
      occupationClassification: data.teacherOccupation,
      hourlyMinor: hourly,
      hoursDaily: hours,
      wageDailyMinor: Math.round(hourly * hours),
      source: {
        tag: "ESTIMATED",
        asOf: start,
        citation: data.fallbackCitation,
        estimatedFrom: `No recorded teacher job in town to copy; national median teacher pay $${p("openingTeacherAnnualWageUsd")} a year over ${p("annualWorkHours")} hours, ${hours} hours a day.`,
      },
    };
    commitment = openingWorkCommitments(
      [template],
      [{ ...police, classification: data.classification }],
      start,
    )[0];
    calendar = officerCalendar;
    if (!commitment) return { input };
  }
  const homes = new Map<string, string>();
  // Residents of institutions and military quarters are outside the civilian
  // labor force: none of them teaches.
  const outside = new Set<string>();
  for (const home of input.households)
    for (const id of home.memberIds) {
      homes.set(id, home.placeId);
      if (outsideLaborForce(home.quarters)) outside.add(id);
    }
  const age = (birthDate: string) => ageOnDate(makeIsoDate(birthDate), start);
  const townPeople = input.people.filter(
    (person) => (homes.get(person.id) ?? person.placeId) === town,
  );
  const children = townPeople.filter((person) => {
    const years = age(person.birthDate);
    return (
      years >= p("openingSchoolAgeFirst") && years <= p("openingSchoolAgeLast")
    );
  }).length;
  const receiptText = input.placeMetadata?.openingEmploymentReceipt;
  const target = receiptText
    ? Number(
        (JSON.parse(receiptText) as { employmentTarget?: number })
          .employmentTarget,
      )
    : NaN;
  const employed = new Set(input.jobs.map((job) => job.personId)).size;
  const unplaced = Number.isFinite(target) ? Math.max(0, target - employed) : 0;
  // The teachers the district can pay: its people's own pay (each job's day's
  // pay, the town's residents' jobs) at the strength by which a place's
  // public school pay follows its earnings, over a teacher's day's pay. The
  // pupils each teacher has are then the world's: its children less those
  // their families send to private school.
  // The town's earnings: its residents' jobs at their day's pay, as many as
  // the opening's employment holds (the workers it couldn't place yet earn
  // what the placed ones do).
  const townIds = new Set(townPeople.map((person) => person.id));
  const townJobs = input.jobs.filter((job) => townIds.has(job.personId));
  const meanDay = townJobs.length
    ? townJobs.reduce((sum, job) => sum + job.wageDailyMinor, 0) /
      townJobs.length
    : 0;
  const earnings =
    meanDay * Math.max(townJobs.length, Number.isFinite(target) ? target : 0);
  const wanted = Math.round(
    (earnings * p("publicTeacherPayPerEarningsDollar")) /
      Math.max(1, template.wageDailyMinor),
  );
  const working = new Set(input.jobs.map((job) => job.personId));
  const candidates = townPeople
    .filter((person) => {
      const years = age(person.birthDate);
      return (
        !working.has(person.id) &&
        !person.jobId &&
        !outside.has(person.id) &&
        years >= p("openingTeacherMinimumAge") &&
        years <= p("openingWorkingAgeLast")
      );
    })
    .sort((a, b) =>
      stableHash(`${data.version}:${input.seed}:${a.id}`).localeCompare(
        stableHash(`${data.version}:${input.seed}:${b.id}`),
      ),
    );
  // A district hires no more teachers than it has children to teach, so a
  // town the records show with no school-age children hires none.
  const teachers = candidates.slice(0, Math.min(wanted, unplaced, children));
  const townName = (input.placeMetadata?.placeName ?? "").split(",")[0]!.trim();
  const organizationId = `organization:public-schools:${town}`;
  const {
    publicPayAuthority: _policeAuthority,
    governmentFacts: _policeGovernment,
    outsideFlow: _policeOutside,
    ...policeRecord
  } = police;
  const { publicPayAuthorityId: _commitmentAuthority, ...commitmentRecord } =
    commitment;
  void _policeAuthority;
  void _policeGovernment;
  void _policeOutside;
  void _commitmentAuthority;
  const bareDistrict: OrganizationInput = {
    ...policeRecord,
    id: organizationId,
    name: `${townName} ${data.nameSuffix}`,
    classification: data.classification,
    liquidMinor: 0,
    source: {
      tag: "ESTIMATED",
      asOf: start,
      citation: data.citation,
      estimatedFrom: `The town's residents' day's pay $${Math.round(earnings / p("minorPerDollar"))} × ${p("publicTeacherPayPerEarningsDollar")} public school pay per dollar earned / a teacher's day's pay $${Math.round(template.wageDailyMinor / p("minorPerDollar"))} = ${wanted} teachers, limited to ${Math.round(unplaced)} workers the opening couldn't place and to its ${children} children aged ${p("openingSchoolAgeFirst")}–${p("openingSchoolAgeLast")}. Record shape copied from ${police.id}.`,
    },
  };
  const jobs: JobInput[] = [];
  const bareCommitments: WorkCommitmentInput[] = [];
  for (const person of teachers) {
    const jobId = `job:public-schools:${person.id}`;
    jobs.push({
      ...template,
      id: jobId,
      personId: person.id,
      organizationId,
    });
    bareCommitments.push({
      ...commitmentRecord,
      id: `work-commitment:${jobId}`,
      jobId,
      personId: person.id,
      organizationId,
      payrollCalendarId: `opening-payroll-calendar:${organizationId}`,
    });
  }
  const { district, commitments } = bareCommitments.length
    ? withDistrictPayAuthority(input, bareDistrict, bareCommitments)
    : { district: bareDistrict, commitments: bareCommitments };
  const payroll: WorkPayrollCalendarInput = {
    ...calendar,
    id: `opening-payroll-calendar:${organizationId}`,
    organizationId,
    workCommitmentIds: commitments.map((row) => row.id),
    basisRecordIds: [organizationId],
  };
  const jobByPerson = new Map(jobs.map((job) => [job.personId, job.id]));
  return {
    input: {
      ...input,
      organizations: [...input.organizations, district],
      people: input.people.map((person) =>
        jobByPerson.has(person.id)
          ? { ...person, jobId: jobByPerson.get(person.id)! }
          : person,
      ),
      jobs: [...input.jobs, ...jobs],
      workCommitments: [...(input.workCommitments ?? []), ...commitments],
      workPayrollCalendars: [
        ...(input.workPayrollCalendars ?? []),
        ...(commitments.length ? [payroll] : []),
      ],
    },
    receipt: {
      organizationId,
      schoolAgeChildren: children,
      teachers: teachers.length,
      unplacedWorkers: Math.round(unplaced),
      townEarningsDailyMinor: Math.round(earnings),
      teachersPaid: wanted,
    },
  };
}
