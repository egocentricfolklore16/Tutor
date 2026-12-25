// Answers to an unfinished quiz, kept on this device so a reload or a closed tab doesn't lose them.
const PREFIX = "hyper-tutor-quiz-draft";
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const keyFor = (userId, quizId) => `${PREFIX}:${userId || "me"}:${quizId}`;

const defaultStorage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Saved answers that still fit the quiz, as { [questionId]: optionIndex }. */
export function readQuizDraft(userId, quiz, storage = defaultStorage(), now = Date.now()) {
  if (!storage || !quiz?.id) return {};
  try {
    const saved = JSON.parse(storage.getItem(keyFor(userId, quiz.id)) || "null");
    if (!saved?.answers || now - saved.savedAt > MAX_AGE_MS) return {};
    return Object.fromEntries(
      (quiz.questions || [])
        .filter(({ id, options }) => Number.isInteger(saved.answers[id]) && saved.answers[id] >= 0 && saved.answers[id] < options.length)
        .map(({ id }) => [id, saved.answers[id]])
    );
  } catch {
    return {};
  }
}

export function saveQuizDraft(userId, quizId, answers, storage = defaultStorage(), now = Date.now()) {
  try {
    storage?.setItem(keyFor(userId, quizId), JSON.stringify({ answers, savedAt: now }));
  } catch {
    // Storage can be full or blocked. The quiz still works, it just isn't kept.
  }
}

export function clearQuizDraft(userId, quizId, storage = defaultStorage()) {
  try {
    storage?.removeItem(keyFor(userId, quizId));
  } catch {
    // Nothing to clear.
  }
}
