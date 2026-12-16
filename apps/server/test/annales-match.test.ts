import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMatches } from "../src/services/annales-match.js";

// A line of words at a height; `words` as [x, text], each word 6 px a letter wide.
const line = (y: number, ...words: [number, string][]) =>
  `<line xMin="${words[0]![0]}" yMin="${y}" xMax="${words.at(-1)![0] + 6 * words.at(-1)![1].length}" yMax="${y + 14}">${words
    .map(([x, w]) => `<word xMin="${x}" yMin="${y}" xMax="${x + 6 * w.length}" yMax="${y + 14}">${w}</word>`)
    .join("")}</line>`;
const page = (...lines: string[]) => `<page width="900" height="1300"><flow><block>${lines.join("")}</block></flow></page>`;

test("matching questions read from the two columns, top-aligned or centred answers", () => {
  const xml =
    `<doc>` +
    page(
      line(10, [20, "Module"], [80, "X"]),
      line(40, [20, "Question"], [80, "1"]),
      line(40, [700, "Question"], [760, "d&apos;association"]),
      line(70, [20, "Associer"], [80, "chaque"], [130, "mode."]),
      line(100, [40, "Élément"], [100, "à"], [110, "associer"]),
      line(100, [720, "Réponse"], [780, "attendue"]),
      // Row 1: the answer at the top, the element on two lines.
      line(130, [40, "version:"], [100, "3"]),
      line(146, [40, "services:"]),
      line(130, [730, "compose"]),
      // Row 2: the answer centred on a three-line element.
      line(190, [40, "Aucune"], [90, "politique"]),
      line(206, [40, "n&apos;est"], [90, "définie"]),
      line(205, [730, "Undefined"]),
      line(222, [40, "avant."]),
      line(260, [40, "Commentaire"], [120, "de"], [140, "correction"]),
      line(280, [40, "Voir"], [80, "la"], [100, "doc."]),
      line(1280, [800, "1/1"]),
    ) +
    `</doc>`;
  const [q] = parseMatches(xml);
  assert.equal(q!.question, "Associer chaque mode.");
  assert.deepEqual(
    q!.pairs.map(({ left, right }) => ({ left, right })),
    [
      { left: "version: 3\nservices:", right: "compose" },
      { left: "Aucune politique\nn'est définie\navant.", right: "Undefined" },
    ],
  );
  // Short lines like code: every cell gets its box, to be cut out of the page.
  assert.deepEqual(q!.pairs[1]!.box && { page: q!.pairs[1]!.box.page, top: q!.pairs[1]!.box.y < 190 }, { page: 0, top: true });
  assert.ok(q!.pairs[0]!.box);
  assert.equal(q!.explain, "Voir la doc.");
});
