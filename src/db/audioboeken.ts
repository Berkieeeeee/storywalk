// De audioboeken en hun hoofdstukken, voor de database op de telefoon. Bij het opstarten zet de app
// deze lijst in de database; is hij veranderd sinds de vorige keer, dan vervangt hij de oude. Je kunt
// hier dus boeken toevoegen, teksten verbeteren en hoofdstukken weghalen zonder migratie.
//
// - `omslag` en `sticker` zijn sleutels uit src/data/images.ts.
// - `open_bij_stappen`: na hoeveel stapjes in totaal het boek opengaat; 0 is meteen open.
// - `volgorde`: de plek op het avonturenpad. Het eerste boek is het boek waarmee een nieuw kind begint.
// - `stappen` bij een hoofdstuk: hoeveel stapjes het kind eerst moet zetten. Bij het eerste hoofdstuk 0.
// - `opdracht` is 'balans' of 'snel', met een titel en uitleg. Geen opdracht: alle drie NULL.
// - Een ' in een tekst schrijf je als '' (twee keer).
// - Zet voor een nieuw boek ook `audiobooks.story_code` op dezelfde code in Supabase. Anders kan
//   de backend de lokale verhaalvoortgang niet aan de catalogus koppelen.
export const AUDIOBOEKEN = `
INSERT INTO audioboek (code, titel, omslag, sticker, open_bij_stappen, volgorde) VALUES
  ('grote-bos', 'Pip en het grote bos', 'bospad', 'pip', 0, 1),
  ('maanbos', 'Het maanbos', 'maanbos', 'stickerMaanbos', 500, 2),
  ('kleine-rivier', 'De kleine rivier', 'rivier', 'konijn', 750, 3);

INSERT INTO hoofdstuk (boek, nummer, titel, stappen, tekst, opdracht, opdracht_titel, opdracht_uitleg) VALUES
  ('grote-bos', 0, 'Het paadje', 0, 'Dit is Pip, een kleine vos met een groene sjaal. Vandaag gaat Pip het grote bos in. Het paadje kronkelt tussen de bomen. Loop je met Pip mee? Zet maar een paar stapjes, dan gaan we samen op pad.', NULL, NULL, NULL),
  ('grote-bos', 1, 'Het konijn', 100, 'Na een tijdje lopen hoort Pip geritsel in de struiken. Er springt een konijntje tevoorschijn. Ik ben Mo, zegt het konijn. Mag ik met je mee? Natuurlijk, zegt Pip. Samen lopen ze verder.', NULL, NULL, NULL),
  ('grote-bos', 2, 'De smalle boomstam', 150, 'Het pad stopt bij een beekje. Er ligt een smalle boomstam over het water. Pip en Mo moeten heel goed hun evenwicht houden. Kun jij dat ook? Sta even op één been, net als Pip op de boomstam.', 'balans', 'Op één been', 'Sta op één been en tel mee tot vijf.'),
  ('grote-bos', 3, 'De open plek', 150, 'Het is gelukt! Aan de overkant is een open plek vol bloemen. De zon schijnt warm. Pip en Mo gaan even zitten. Wat een mooie wandeling, zegt Mo. Morgen gaan we weer, zegt Pip. Goed gedaan, jij liep de hele weg mee!', NULL, NULL, NULL),
  ('maanbos', 0, 'De avond valt', 0, 'Het wordt al donker als Pip en Mo bij het maanbos komen. De maan schijnt zilver tussen de bomen. Kom, fluistert Pip. Laten we kijken wat er in het maanbos woont.', NULL, NULL, NULL),
  ('maanbos', 1, 'Sluipen', 120, 'Achter een grote steen slaapt een oude uil. Hij snurkt zachtjes. Pip en Mo willen hem niet wakker maken. Sluip jij heel zachtjes mee? Kleine, voorzichtige stapjes, en sta even stil op één been.', 'balans', 'Sssst… op één been', 'Sta stil op één been, net zo stil als Pip.'),
  ('maanbos', 2, 'De glimwormen', 150, 'Het is gelukt, de uil slaapt nog. Verderop dansen honderden glimwormen in de lucht. Het lijkt wel of de sterren naar beneden zijn gekomen. Mo lacht. Wat mooi, zegt hij.', NULL, NULL, NULL),
  ('maanbos', 3, 'Naar huis', 150, 'De glimwormen wijzen de weg terug naar huis. Pip en Mo lopen samen onder de maan. Thuis kruipen ze lekker onder een dekentje. Slaap lekker, Pip. Slaap lekker, Mo. En goed gedaan, jij!', NULL, NULL, NULL),
  ('kleine-rivier', 0, 'Een bootje', 0, 'Bij de kleine rivier ligt een houten bootje. Er zit een briefje aan vast. Breng mij naar de molen, staat erop. Pip en Mo kijken elkaar aan. Een nieuw avontuur!', NULL, NULL, NULL),
  ('kleine-rivier', 1, 'Snel, de regen!', 120, 'Ze lopen langs de oever. Opeens worden de wolken donker. Er komt een bui aan! Snel, roept Pip, naar die grote boom. Loop jij ook snel mee? Tien vlugge stapjes!', 'snel', 'Snel naar de boom', 'Zet tien snelle stapjes, maar pas goed op.'),
  ('kleine-rivier', 2, 'De regenboog', 150, 'Onder de boom blijven ze droog. Als de bui over is, staat er een regenboog boven de rivier. Kijk, zegt Mo, de molen! Hij staat precies onder de regenboog.', NULL, NULL, NULL),
  ('kleine-rivier', 3, 'Bij de molen', 150, 'De molenaar is blij met het bootje. Dat is van mijn kleindochter, zegt ze. Dank jullie wel! Pip en Mo krijgen allebei een warme pannenkoek. Wat een dag. Goed gelopen, jij!', NULL, NULL, NULL);
`;
