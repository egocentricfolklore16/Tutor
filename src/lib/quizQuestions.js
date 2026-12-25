// The database and the tutor both allow two to six options.
const MAX_OPTIONS = 6;

function cleanQuizString(value) {
  if (typeof value !== "string") return "";
  let cleaned = value.trim().replace(/,\s*$/, "");

  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    try {
      cleaned = JSON.parse(cleaned);
    } catch {
      cleaned = cleaned.slice(1, -1);
    }
  }

  return cleaned
    .replace(/^\s*["']?(?:question|option|explanation|correct_answer|correct_index|correctIndex)["']?\s*:\s*/i, "")
    .replace(/,\s*$/, "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
}

export function normalizeQuizQuestion(row, position) {
  if (!row || typeof row !== "object") {
    throw new Error(`Question ${position + 1} is not a valid object.`);
  }

  let options = row.options;
  if (typeof options === "string") {
    try {
      options = JSON.parse(options);
    } catch {
      throw new Error(`Question ${position + 1} has invalid options.`);
    }
  }
  if (!Array.isArray(options) || options.length < 2 || options.length > MAX_OPTIONS) {
    throw new Error(`Question ${position + 1} must have between two and six options.`);
  }

  options = options.map(cleanQuizString);
  if (options.some((option) => !option)) {
    throw new Error(`Question ${position + 1} has an empty option.`);
  }

  const question = cleanQuizString(row.question);
  if (!question) throw new Error(`Question ${position + 1} has no question text.`);

  const rawCorrectIndex = row.correct_index ?? row.correctIndex;
  const rawCorrectAnswer = row.correct_answer ?? row.correctAnswer;
  let correctIndex = -1;

  if (typeof rawCorrectIndex === "number" && Number.isInteger(rawCorrectIndex)) {
    correctIndex = rawCorrectIndex;
  } else {
    const correctValue = cleanQuizString(
      rawCorrectIndex === undefined || rawCorrectIndex === null
        ? rawCorrectAnswer
        : String(rawCorrectIndex)
    );
    if (/^[A-F]$/i.test(correctValue)) {
      correctIndex = correctValue.toUpperCase().charCodeAt(0) - 65;
    } else if (/^\d+$/.test(correctValue)) {
      correctIndex = Number(correctValue);
    } else {
      correctIndex = options.findIndex(
        (option) => option.toLocaleLowerCase() === correctValue.toLocaleLowerCase()
      );
    }
  }

  if (correctIndex < 0 || correctIndex >= options.length) {
    throw new Error(`Question ${position + 1} has an invalid correct answer.`);
  }

  const explanation = cleanQuizString(row.explanation);
  return {
    id: String(row.id ?? `question-${position + 1}`),
    question,
    options,
    correctIndex,
    ...(explanation ? { explanation } : {}),
  };
}

/** Quizzes ready to take. One that is damaged is counted and left out, so it can't hide the others. */
export function normalizeQuizzes(rows) {
  const quizzes = [];
  let skipped = 0;
  for (const quiz of rows || []) {
    try {
      const questions = [...(quiz.questions || [])].sort((a, b) => a.position - b.position).map(normalizeQuizQuestion);
      quizzes.push({ ...quiz, questions });
    } catch (error) {
      console.error(`Quiz ${quiz?.id} could not be opened:`, error);
      skipped += 1;
    }
  }
  return { quizzes, skipped };
}

/** The attempt to save for a set of answers, given as { [questionId]: optionIndex }. */
export function gradeQuiz(questions, answers) {
  const graded = questions.map((question) => {
    const selectedIndex = answers[question.id];
    return { question_id: question.id, selected_index: selectedIndex, correct: selectedIndex === question.correctIndex };
  });
  return { answers: graded, score: graded.filter((answer) => answer.correct).length, total: questions.length };
}
