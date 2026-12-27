interface Said<Q, A> {
  get(question: Q): { is: A } | undefined;
  set(question: Q, answer: { is: A }): unknown;
}
/** What is worked out for a question only when somebody asks it, and then once. `said`: a WeakMap where the questions are rows, which are let go with their list. */
export function lazily<Q, A>(work: (question: Q) => A, said: Said<Q, A> = new Map<Q, { is: A }>()): (question: Q) => A {
  return (question) => {
    let it = said.get(question);
    if (!it) said.set(question, (it = { is: work(question) }));
    return it.is;
  };
}
