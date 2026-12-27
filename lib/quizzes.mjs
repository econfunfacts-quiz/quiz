import quiz001 from './quiz-001.mjs';
import quiz002 from './quiz-002.mjs';
import quiz003 from './quiz-003.mjs';
import quiz004 from './quiz-004.mjs';
import quiz005 from './quiz-005.mjs';

// Add each week's quiz here and change CURRENT to publish it.
export const QUIZZES = { [quiz001.id]: quiz001, [quiz002.id]: quiz002, [quiz003.id]: quiz003, [quiz004.id]: quiz004, [quiz005.id]: quiz005 };
export const CURRENT = quiz005.id;

export const currentQuiz = () => QUIZZES[CURRENT];

// The browser gets everything except the answer key and the explanations.
export const publicQuiz = (z) => ({
  id: z.id, number: z.number, title: z.title, dataNote: z.dataNote,
  questions: z.questions.map(({ t, q, hint, d, o, f, p }) => ({ t, q, hint, d, o, f, p })),
});
