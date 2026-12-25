export const DEFAULT_TUTOR_MODE = "hints_then_answer";

export const TUTOR_MODES = [
  {
    value: "always_guide",
    label: "Always Guide First",
    shortLabel: "Guide first",
    description: "Lumo asks questions and gives you steps to try before it shares an answer.",
  },
  {
    value: "hints_then_answer",
    label: "Hints Then Answer",
    shortLabel: "Hints first",
    description: "You get a hint first, and the full answer if you're still stuck.",
  },
  {
    value: "direct_help",
    label: "Direct Help",
    shortLabel: "Direct help",
    description: "You get the answer and explanation right away.",
  },
];

export function getTutorMode(value) {
  return TUTOR_MODES.find((mode) => mode.value === value)
    || TUTOR_MODES.find((mode) => mode.value === DEFAULT_TUTOR_MODE);
}
