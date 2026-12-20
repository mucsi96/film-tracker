-- Scores computed before the realistic language level rules counted
-- descriptions, speaker labels, fillers and wrongly ranked lemmas. Clear them
-- all, so a film is unscored until it is captured again under the new rules.
UPDATE films SET vocabulary_95 = NULL, vocabulary_98 = NULL;
