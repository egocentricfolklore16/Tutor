export const validateDisplayName = (name) => {
  if (!name || !name.trim()) return "Name is required.";
  const trimmed = name.trim();
  if (trimmed.length < 2) return "Name must be at least 2 characters.";
  if (trimmed.length > 60) return "Name must be 60 characters or less.";
  if (!/^[\p{L}\p{M}\p{N} '’-]+$/u.test(trimmed)) {
    return "Name can only contain letters, numbers, spaces, hyphens, and apostrophes.";
  }
  return null;
};

export const QUESTION_STEPS = [
  {
    id: "subjects",
    key: "subjects",
    question: "What do you want to learn?",
    helper: "Choose as many as you like. You can change these anytime.",
    type: "multi-subject",
    options: [
      "Math",
      "Science",
      "Computer Science",
      "Languages",
      "Humanities",
      "Business",
      "Exam Prep",
    ],
    required: true,
  },
  {
    id: "primary_goal",
    key: "primary_goal",
    question: "What's your goal?",
    helper: "Select your main focus so we can tailor recommendations.",
    type: "single",
    options: [
      "Prepare for an exam",
      "Improve my grades",
      "Learn a new skill",
      "Just curious",
    ],
    required: true,
  },
  {
    id: "education_level",
    key: "education_level",
    question: "What's your current level?",
    helper: "This helps adjust explanations to the right complexity.",
    type: "single",
    options: ["Beginner", "Intermediate", "Advanced"],
    required: true,
  },
  {
    id: "completion",
    key: "completion",
    question: "You're all set.",
    helper: "Setting up your personalized workspace...",
    type: "completion",
    required: false,
  },
];

export const INITIAL_FORM = {
  subjects: [],
  otherSubject: "",
  primary_goal: "",
  education_level: "",
};

export function validateStepAnswer(step, form) {
  if (!step || !step.required) return true;

  switch (step.id) {
    case "subjects": {
      const hasSelectedSubjects = Array.isArray(form.subjects) && form.subjects.length > 0;
      const hasOtherSubject = Boolean(form.otherSubject && form.otherSubject.trim());
      return hasSelectedSubjects || hasOtherSubject;
    }
    case "primary_goal":
      return Boolean(form.primary_goal && form.primary_goal.trim());
    case "education_level":
      return Boolean(form.education_level && form.education_level.trim());
    default:
      return true;
  }
}

/** Where to start: the first question without an answer, so a half-finished onboarding resumes in the right place. */
export function firstUnansweredStep(form) {
  const index = QUESTION_STEPS.findIndex((step) => step.required && !validateStepAnswer(step, form));
  return index === -1 ? QUESTION_STEPS.length - 2 : index;
}
