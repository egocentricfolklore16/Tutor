// Works out what a student knows from their own answers. No database calls, so it can be unit-tested.

/** Fewer answers than this say too little to judge a topic. */
export const MIN_CHECKS = 5;
const STRONG = 0.8;
const NEEDS_PRACTICE = 0.6;

const text = (value) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");
const keyOf = (value) => text(value).toLowerCase();

export const isOpenGap = (gap) => !/resolved|closed|done|mastered/i.test(String(gap?.status ?? ""));

function statusOf({ correct, checks, gaps }) {
  if (gaps.length) return "practice";
  if (checks < MIN_CHECKS) return "new";
  const score = correct / checks;
  if (score >= STRONG) return "strong";
  return score < NEEDS_PRACTICE ? "practice" : "growing";
}

const ORDER = { practice: 0, growing: 1, new: 2, strong: 3 };

/**
 * One entry per topic, those needing practice first.
 * - attempts: quiz attempts with `answers` and the quiz's `session_quizzes.Study` topic. Only the newest
 *   answer to each question counts, so retaking a quiz can't inflate a topic.
 * - added: learning events noting the topic each quiz and card was made for. Finishing a session deletes
 *   its row, and this is then the only record of the topic.
 * - schedules: flashcard schedules. A card counts once it was forgotten or remembered twice in a row.
 * - gaps: weak spots noticed by the tutor. ownGaps: those the student typed in Settings.
 */
export function buildSkillMap({ attempts = [], schedules = [], added = [], gaps = [], ownGaps = [] }) {
  const madeFor = new Map(added.map((event) => [event.item_id, { Subject: event.subject, Topic: event.topic }]));
  const skills = new Map();
  const skillFor = (topic, subject) => {
    const name = text(topic) || text(subject);
    if (!name) return null;
    const key = keyOf(name);
    if (!skills.has(key)) skills.set(key, { key, topic: name, subject: "", correct: 0, checks: 0, gaps: [], own: false });
    const skill = skills.get(key);
    if (!skill.subject && keyOf(subject) !== key) skill.subject = text(subject);
    return skill;
  };

  const seen = new Set();
  const newestFirst = [...attempts].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  for (const attempt of newestFirst) {
    const quiz = attempt.session_quizzes;
    const study = quiz?.Study || madeFor.get(attempt.quiz_id);
    const skill = skillFor(study?.Topic || study?.Subject || quiz?.title, study?.Subject);
    if (!skill || !Array.isArray(attempt.answers)) continue;
    for (const answer of attempt.answers) {
      if (!answer?.question_id || seen.has(answer.question_id)) continue;
      seen.add(answer.question_id);
      skill.checks += 1;
      if (answer.correct === true) skill.correct += 1;
    }
  }

  for (const schedule of schedules) {
    const study = schedule.session_flashcards?.Study || madeFor.get(schedule.flashcard_id);
    const remembered = schedule.repetitions >= 2;
    if (!study || (!remembered && !(schedule.repetitions === 0 && schedule.lapses > 0))) continue;
    const skill = skillFor(study.Topic, study.Subject);
    if (!skill) continue;
    skill.checks += 1;
    if (remembered) skill.correct += 1;
  }

  for (const gap of gaps.filter(isOpenGap)) {
    skillFor(gap.concept)?.gaps.push({ id: gap.id, evidence: text(gap.evidence) });
  }
  for (const concept of ownGaps) {
    const skill = skillFor(concept);
    if (skill && !skill.own) {
      skill.own = true;
      skill.gaps.push({ own: text(concept), evidence: "" });
    }
  }

  return [...skills.values()]
    .filter((skill) => skill.checks || skill.gaps.length)
    .map((skill) => ({ ...skill, status: statusOf(skill) }))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.topic.localeCompare(b.topic));
}

export const countToPractise = (skills) => skills.filter((skill) => skill.status === "practice").length;
