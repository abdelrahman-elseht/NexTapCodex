-- Changing the stamps needed no longer rewrites cards (owner decision 2026-12-15, job 7 item 12: 8 -> 6 -> 8 gave free
-- stamps). Each card keeps its count and the stamps needed it was last stamped under (stamps_target); its free items and
-- progress read against that number until its next real stamp, which moves it to the program's current number (free
-- items it had stay, its stamps toward the next one carry over). stamps_from / target_from hold the card's count and
-- number before that move, so undoing that one stamp puts the card back exactly. All three are written in the stamp's
-- own UPDATE: no extra rows.
ALTER TABLE loyalty_cards ADD COLUMN stamps_target INTEGER CHECK (stamps_target IS NULL OR stamps_target >= 2);
ALTER TABLE loyalty_cards ADD COLUMN stamps_from INTEGER;
ALTER TABLE loyalty_cards ADD COLUMN target_from INTEGER;
UPDATE loyalty_cards SET stamps_target=(SELECT stamps_needed FROM loyalty_programs p WHERE p.business_id=loyalty_cards.business_id);
