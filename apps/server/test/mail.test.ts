import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { createExam, listExams } from "../src/routes/exams.js";
import { PLANNED } from "../src/services/exam-dates.js";
import type { LibraryIndex } from "../src/services/library.js";
import { mask, processMail, stripHeaders, type RawMail } from "../src/services/mail.js";

const NOW = new Date(2026, 11, 14, 9, 0);
const unit = (group: number, number: number, status: string | null, hasReturn = false) => ({
  id: `b${group}-u${number}`,
  group,
  number,
  label: `Prosit ${number}`,
  title: "",
  status,
  hasReturn,
});
const index = (() => ({
  units: new Map([unit(2, 6, "terminé"), unit(2, 7, null, true), unit(2, 8, "en cours"), unit(1, 3, "terminé")].map((u) => [u.id, u])),
})) as unknown as () => LibraryIndex;

let n = 0;
const mail = (subject: string, text: string, date = new Date(2026, 11, 10, 10, 0)): RawMail => ({
  messageId: `<m${++n}@test>`,
  uid: n,
  date,
  from: "scolarite@example.org",
  subject,
  text,
  pdfs: [],
});

test("forwarded headers are dropped before reading the date", () => {
  const t = stripHeaders(
    "---------- Forwarded message ---------\nDe : Scolarité\nEnvoyé : lundi 8 décembre 2026 10:12\nÀ : moi\nObjet : Convocation\n\nVous êtes convoqué le jeudi 18 décembre 2026 à 9h.",
  );
  assert.doesNotMatch(t, /lundi 8 décembre/);
  assert.match(t, /18 décembre/);
});

test("complete notice: exam + revision boss on the finished units of the block", () => {
  const db = openDatabase(":memory:");
  const first = mail(
    "TR: Convocation CCTL Réseaux - Bloc 2",
    "Envoyé : lundi 8 décembre 2026 10:12\nObjet : Convocation CCTL Réseaux - Bloc 2\n\nBonjour,\nVous êtes convoqué le jeudi 18 décembre 2026 de 9h00 à 12h00, salle B204.",
  );
  const item = processMail(db, { index, now: () => NOW }, first)!;
  assert.equal(item.status, "created");
  const [e] = listExams(db);
  assert.equal(e!.title, "CCTL Réseaux - Bloc 2");
  assert.equal(new Date(e!.startsAt).getDate(), 18);
  assert.equal(e!.room, "B204");
  assert.deepEqual(e!.unitIds, ["b2-u6", "b2-u7"]); // done or returned, not the one in progress
  assert.equal(e!.boss?.maxHp, 4 * 30); // 2 units + past paper + summary sheet

  // Same mail again (same Message-ID): ignored. Same exam from another mail: linked, not duplicated.
  assert.equal(processMail(db, { index, now: () => NOW }, { ...mail("x", "y"), messageId: first.messageId }), null);
  const again = processMail(
    db,
    { index, now: () => NOW },
    mail("Rappel : convocation CCTL Réseaux - Bloc 2", "Le jeudi 18 décembre 2026 de 9h00 à 12h00, salle B204."),
  )!;
  assert.equal(again.status, "duplicate");
  assert.equal(listExams(db).length, 1);
});

test("cancellations, past and incomplete notices wait for a confirmation", () => {
  const db = openDatabase(":memory:");
  const deps = { index, now: () => NOW };
  assert.equal(processMail(db, deps, mail("Report de l'épreuve de probabilités", "L'épreuve du 15 janvier 2027 à 14h est reportée."))!.reason, "change");
  assert.equal(processMail(db, deps, mail("Convocation partiel", "Le 2 décembre 2026 à 10h, salle A1."))!.status, "past");
  const inc = processMail(db, deps, mail("Convocation soutenance", "Votre soutenance aura lieu le 5 février 2027, horaire à venir."))!;
  assert.equal(inc.status, "pending");
  assert.equal(inc.reason, "incomplete");
  assert.equal(listExams(db).length, 0);
});

test("account is masked in the status", () => {
  assert.equal(mask("jean.dupont@example.com"), "je•••••••••@example.com");
  assert.equal(mask(""), null);
});

test("generic subject: title comes from the attached notice", () => {
  const db = openDatabase(":memory:");
  const item = processMail(
    db,
    { index, now: () => NOW },
    mail("Convocation examen - voir pièce jointe", "Bonjour, veuillez trouver ci-joint votre convocation."),
    "CONVOCATION\nEpreuve ecrite : Probabilites et statistiques - Bloc 1\nDate : 14/01/2027 a 14h00\nDuree : 2h\nSalle : Amphi A",
  )!;
  assert.equal(item.status, "created");
  const [e] = listExams(db);
  assert.equal(e!.title, "Probabilites et statistiques - Bloc 1");
  assert.equal(e!.room, "Amphi A");
  assert.equal(e!.durationMin, 120);
  assert.deepEqual(e!.unitIds, ["b1-u3"]);
});

test("a normal notice mentioning room changes is not a cancellation; spoofed mails wait", () => {
  const db = openDatabase(":memory:");
  const deps = { index, now: () => NOW };
  const ok = processMail(
    db,
    deps,
    mail("Convocation oral anglais", "Le 20 janvier 2027 à 10h, salle C3. En cas de changement de salle, un mail vous sera envoyé."),
  )!;
  assert.equal(ok.status, "created");
  const spoof = processMail(db, deps, { ...mail("Convocation partiel réseau", "Le 21 janvier 2027 à 10h, salle C3."), unverified: true })!;
  assert.equal(spoof.reason, "unverified");
  // Two groups at the same time in different rooms are two exams.
  const other = processMail(db, deps, mail("Convocation oral anglais groupe B", "Le 20 janvier 2027 à 10h, salle C4."))!;
  assert.equal(other.status, "created");
  assert.equal(listExams(db).length, 2);
});

test("the same pending notice twice gives one card", () => {
  const db = openDatabase(":memory:");
  const deps = { index, now: () => NOW };
  processMail(db, deps, mail("Report de la soutenance", "La soutenance du 5 février 2027 à 10h est reportée."));
  const again = processMail(db, deps, mail("TR: Report de la soutenance", "La soutenance du 5 février 2027 à 10h est reportée."))!;
  assert.equal(again.status, "duplicate");
});

test("school notice format: papers listed, time after the list, block found by its name", () => {
  const db = openDatabase(":memory:");
  const idx = (() => ({
    units: new Map([unit(2, 7, null, true)].map((u) => [u.id, u])),
    overview: {
      groups: [
        { number: 1, label: "Bloc 1", title: "Sciences Fondamentales" },
        { number: 2, label: "Bloc 2", title: "SI et Sécurité (Systèmes et Réseaux)" },
      ],
    },
  })) as unknown as () => LibraryIndex;
  const item = processMail(
    db,
    { index: idx, now: () => NOW },
    mail(
      "Convocations CCTL bloc SI",
      "________________________________\nBonjour à tous,\nVous êtes convoqués aux examens suivants le jeudi 17 décembre 2026 :\n\nAdministration du S.I. - Sécurité du S.I. (CCTL)\nAdministration du S.I. - Administration du S.I. et interactions systèmes (CCTL)\n\nMerci de vous présenter en salle A205 à 08H30 avec votre ordinateur et une calculatrice.\nAucun document n’est autorisé.\nBonne journée",
    ),
  )!;
  assert.equal(item.status, "created");
  const [e] = listExams(db);
  assert.equal(e!.title, "CCTL bloc SI");
  assert.equal(e!.kind, "cctl");
  const d = new Date(e!.startsAt);
  assert.deepEqual([d.getDate(), d.getHours(), d.getMinutes()], [17, 8, 30]);
  assert.equal(e!.room, "A205");
  assert.equal(e!.group, 2);
  assert.deepEqual(e!.unitIds, ["b2-u7"]);
  assert.match(e!.notes!, /Sécurité du S\.I\. \(CCTL\)/);
  assert.match(e!.notes!, /interactions systèmes \(CCTL\)/);
});

test("adverts and newsletters are not stored", () => {
  const db = openDatabase(":memory:");
  const deps = { index, now: () => NOW };
  assert.equal(
    processMail(
      db,
      deps,
      mail("Il est encore temps de trouver le cadeau idéal", "Offre soumise à l’examen et à l’approbation, jusqu’au 21 décembre 2026 à 11h."),
    ),
    null,
  );
  assert.equal(processMail(db, deps, { ...mail("Préparez vos examens avec nos offres", "Le 3 janvier 2027 à 10h, salle virtuelle."), bulk: true }), null);
  assert.equal(processMail(db, deps, mail("Mise à disposition des anciens sujets de CCTL", "Les anciens sujets sont disponibles sur Moodle.")), null);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM mail_items").get() as { n: number }).n, 0);
  assert.equal(listExams(db).length, 0);
});

test("a notice completes the exam planned from the dates table (same block, same day)", () => {
  const db = openDatabase(":memory:");
  const planned = createExam(db, {
    title: "CCTL Réseaux",
    kind: "cctl",
    startsAt: "2026-12-18T07:30:00.000Z",
    group: 2,
    notes: `Épreuves : 2 CCTL\nRattrapage : jeudi 4 février 2027\n${PLANNED}`,
    bossSteps: ["Réviser Prosit 6"],
  });
  const item = processMail(db, { index, now: () => NOW }, mail("Convocation CCTL Réseaux - Bloc 2", "Le jeudi 18 décembre 2026 de 9h00 à 12h00, salle B204."))!;
  assert.equal(item.status, "created");
  assert.equal(item.examId, planned.id);
  const [e] = listExams(db);
  assert.equal(listExams(db).length, 1);
  assert.equal(new Date(e!.startsAt).getHours(), 9);
  assert.equal(e!.room, "B204");
  assert.doesNotMatch(e!.notes!, new RegExp(PLANNED));
  assert.match(e!.notes!, /Rattrapage : jeudi 4 février 2027/);
});
