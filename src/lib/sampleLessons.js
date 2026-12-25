// Short lessons anyone can try before signing up. They are written by hand, so they need no
// account, collect nothing and cost nothing to run. `subject` is the matching onboarding choice.
export const SAMPLE_LESSONS = [
  {
    id: "equations",
    label: "Maths",
    title: "Solving equations",
    subject: "Math",
    idea: "An equation is like a balanced scale. Whatever you do to one side, do to the other, until x is on its own.",
    takeaway: "Undo what was done to x, in reverse order, on both sides.",
    questions: [
      {
        prompt: "x + 5 = 12. What should you do to both sides first?",
        options: [
          { text: "Add 5", feedback: "That gives x + 10 = 17, so x still isn't on its own. Which step undoes “+ 5”?" },
          { text: "Subtract 5", correct: true },
          { text: "Divide by 5", feedback: "Dividing undoes multiplying. Here 5 was added, so what undoes adding?" },
        ],
        explanation: "Subtracting 5 undoes adding 5. That leaves x = 7.",
      },
      {
        prompt: "2x + 5 = 17. What is x?",
        options: [
          { text: "6", correct: true },
          { text: "12", feedback: "Good start: 12 is what 2x equals. You need one x, so there's one more step." },
          { text: "11", feedback: "It looks like 5 was added to 17. Take 5 away from both sides first, then divide by 2." },
        ],
        explanation: "Take 5 from both sides: 2x = 12. Divide both sides by 2: x = 6. Check: 2 × 6 + 5 = 17.",
      },
      {
        prompt: "A taxi charges 200 to start, plus 50 for each kilometre. A ride cost 500. How far was it?",
        options: [
          { text: "10 km", feedback: "That's 500 ÷ 50, which forgets the 200 starting charge. Take that off first." },
          { text: "14 km", feedback: "It looks like the 200 was added. It's already part of the 500, so take it away." },
          { text: "6 km", correct: true },
        ],
        explanation: "This is 50x + 200 = 500. Take away 200: 50x = 300. Divide by 50: x = 6.",
      },
    ],
  },
  {
    id: "osmosis",
    label: "Science",
    title: "Osmosis",
    subject: "Science",
    idea: "Water can pass through a cell's membrane. Overall, it moves towards the side with more dissolved in it, such as salt or sugar.",
    takeaway: "Water moves towards the saltier or more sugary side.",
    questions: [
      {
        prompt: "You leave a raisin in plain water overnight. What happens to it?",
        options: [
          { text: "It swells", correct: true },
          { text: "It shrinks", feedback: "It would shrink if water left it. Which side has more sugar: the raisin or the plain water?" },
          { text: "It stays the same", feedback: "It would if both sides were balanced. The raisin is full of sugar and the water isn't." },
        ],
        explanation: "The raisin has far more sugar inside than the water outside, so water moves in and it swells.",
      },
      {
        prompt: "Potato slices go soft in very salty water. Why?",
        options: [
          { text: "Salty water filled the cells", feedback: "Cells full of water are firm, not soft. Which way would the water move?" },
          { text: "Salt dissolved the cell walls", feedback: "The cell walls are still there. Think about what keeps a cell firm from the inside." },
          { text: "Water left the potato cells", correct: true },
        ],
        explanation: "The water outside is saltier than the cells, so water moves out. With less water inside, the cells go limp.",
      },
      {
        prompt: "Why does drinking sea water make you thirstier?",
        options: [
          { text: "Sea water has no real water in it", feedback: "It's mostly water. The trouble is what comes along with it." },
          { text: "The extra salt draws water out of your cells", correct: true },
          { text: "Salt stops water reaching your stomach", feedback: "The water gets there. Think about what happens once the salt is in your blood." },
        ],
        explanation: "The salt makes your blood saltier than your cells, so water moves out of them. Your body also uses water to get rid of the salt.",
      },
    ],
  },
  {
    id: "its",
    label: "English",
    title: "Its or it's?",
    subject: "Languages",
    idea: "“It's” is short for “it is” or “it has”. “Its” means something belongs to it.",
    takeaway: "If you can say “it is” or “it has”, write “it's”. If not, write “its”.",
    questions: [
      {
        prompt: "Which word fits? “____ raining again.”",
        options: [
          { text: "Its", feedback: "“Its” shows that something belongs to it. Try reading the sentence with “it is”." },
          { text: "Its'", feedback: "“Its'” isn't a word in English. Try reading the sentence with “it is”." },
          { text: "It's", correct: true },
        ],
        explanation: "“It is raining again” makes sense, so the short form “it's” is right.",
      },
      {
        prompt: "Which word fits? “The school changed ____ timetable.”",
        options: [
          { text: "its", correct: true },
          { text: "it's", feedback: "Test it: “The school changed it is timetable.” Does that work?" },
          { text: "it is", feedback: "Read it aloud: “changed it is timetable”. The timetable belongs to the school, so which word shows that?" },
        ],
        explanation: "The timetable belongs to the school, so it's “its”, with no apostrophe.",
      },
      {
        prompt: "Which sentence is correct?",
        options: [
          { text: "Its lost it's lid.", feedback: "These two are the wrong way round. Try “it has” in each place." },
          { text: "It's lost its lid.", correct: true },
          { text: "It's lost it's lid.", feedback: "The first one is right. Now test the second: “it has lid” doesn't work." },
        ],
        explanation: "“It has lost” becomes “it's lost”, and the lid belongs to it, so “its lid”.",
      },
    ],
  },
];

const SUBJECT_KEY = "hyper_tutor_sample_subject";

export function rememberSampleSubject(subject) {
  try {
    localStorage.setItem(SUBJECT_KEY, subject);
  } catch {
    // Storage can be blocked. Onboarding then simply starts with nothing selected.
  }
}

/** The subject tried before sign-up, read once so it can't carry over to another student on a shared device. */
export function takeSampleSubject() {
  try {
    const subject = localStorage.getItem(SUBJECT_KEY);
    localStorage.removeItem(SUBJECT_KEY);
    return SAMPLE_LESSONS.some((lesson) => lesson.subject === subject) ? subject : null;
  } catch {
    return null;
  }
}
