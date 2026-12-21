export function normalizeTypedInput(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  return raw
    .slice(0, maxLen)
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ')
    .replace(/ +/g, ' ')
    .replace(/^ +/, '');
}

export function scoreTyping(paragraph, rawTypedText, elapsedMs) {
  const maxLen = paragraph.length + 32;
  const typedText = normalizeTypedInput(rawTypedText, maxLen);

  const targetWords = paragraph.split(' ');
  const typedWords = typedText.length === 0 ? [] : typedText.split(' ');
  const wordCount = Math.min(typedWords.length, targetWords.length);
  const isComplete = typedText === paragraph;

  let correctChars = 0;
  let totalTyped = 0;
  let wordsTyped = 0;

  for (let i = 0; i < wordCount; i++) {
    const target = targetWords[i];
    const typed = typedWords[i];
    const isFinishedWord = i < typedWords.length - 1 || isComplete;

    for (let j = 0; j < typed.length; j++) {
      totalTyped++;
      if (j < target.length && typed[j] === target[j]) {
        correctChars++;
      }
    }

    if (isFinishedWord) {
      const exactMatch = typed === target;
      if (exactMatch) wordsTyped++;
      // Count trailing space as a char when player moved past this word
      if (i < typedWords.length - 1) {
        totalTyped++;
        if (exactMatch) correctChars++;
      }
    }
  }

  // Extra words beyond paragraph length count purely as errors
  for (let i = targetWords.length; i < typedWords.length; i++) {
    totalTyped += typedWords[i].length + (i < typedWords.length - 1 ? 1 : 0);
  }

  const errors = Math.max(0, totalTyped - correctChars);
  const accuracy = totalTyped === 0 ? 100 : Math.round((correctChars / totalTyped) * 100);
  // Floor elapsed time at 3s so live WPM does not spike to absurd values in second 1
  const elapsedMinutes = Math.max(elapsedMs / 60000, 3 / 60);
  const wpm = totalTyped === 0 ? 0 : Math.round(correctChars / 5 / elapsedMinutes);
  const progressPct = Math.min(
    100,
    Math.round((Math.min(correctChars, paragraph.length) / paragraph.length) * 100),
  );

  return { correctChars, totalTyped, errors, wordsTyped, accuracy, wpm, progressPct, isComplete };
}

export function determineWinner(idA, statsA, idB, statsB) {
  if (statsA.wpm > statsB.wpm) return { winnerId: idA, isTie: false };
  if (statsB.wpm > statsA.wpm) return { winnerId: idB, isTie: false };
  if (statsA.accuracy > statsB.accuracy) return { winnerId: idA, isTie: false };
  if (statsB.accuracy > statsA.accuracy) return { winnerId: idB, isTie: false };
  return { winnerId: null, isTie: true };
}
